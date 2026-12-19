//! Runs `llama-server` (llama.cpp) as a child process bound to 127.0.0.1 with a random
//! API key, so only this app can talk to it. One model is loaded at a time.

use std::collections::VecDeque;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

use crate::catalog::ModelSpec;
use crate::error::{AppError, Result};

const LOG_LINES: usize = 400;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(300);
const LIST_DEVICES_TIMEOUT: Duration = Duration::from_secs(30);

#[cfg(windows)]
pub const SERVER_EXE: &str = "llama-server.exe";
#[cfg(not(windows))]
pub const SERVER_EXE: &str = "llama-server";

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum EngineState {
    Stopped,
    Starting,
    Ready,
    Failed,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub state: EngineState,
    pub model_id: Option<String>,
    /// How long loading the model took, in milliseconds.
    pub load_ms: Option<u64>,
    /// Resident memory of the llama-server process, in bytes.
    pub memory_bytes: Option<u64>,
    pub accelerator: Accelerator,
    pub error: Option<String>,
}

/// The GPU llama.cpp can use, from `llama-server --list-devices`.
/// With the default `--gpu-layers auto`, the model is offloaded to it as far as it fits.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Accelerator {
    /// e.g. "Vulkan", "Metal"; None means CPU only.
    pub backend: Option<String>,
    pub device: Option<String>,
    /// Memory the device reports, in MiB (shared system memory on integrated GPUs).
    pub memory_mib: Option<u64>,
}

pub struct Connection {
    pub base_url: String,
    pub api_key: String,
}

struct Running {
    child: Child,
    pid: Option<u32>,
    port: u16,
    api_key: String,
    model_id: String,
    started: Instant,
    load_ms: Option<u64>,
}

#[derive(Default)]
struct Inner {
    running: Option<Running>,
    state: Option<EngineState>,
    error: Option<String>,
    model_id: Option<String>,
    accelerator: Option<Accelerator>,
}

pub struct Engine {
    inner: tokio::sync::Mutex<Inner>,
    logs: Arc<Mutex<VecDeque<String>>>,
    bin_dirs: Vec<PathBuf>,
    /// Records the running server's PID, so a server orphaned by a crash or a force-quit
    /// can be stopped the next time the app starts.
    pid_file: PathBuf,
    http: reqwest::Client,
}

impl Engine {
    /// `bin_dirs` are searched in order for the llama-server executable.
    pub fn new(bin_dirs: Vec<PathBuf>, pid_file: PathBuf) -> Self {
        kill_orphan(&pid_file);
        let http = reqwest::Client::builder()
            .no_proxy()
            .timeout(Duration::from_secs(5))
            .build()
            .expect("HTTP client");
        Self {
            inner: Default::default(),
            logs: Default::default(),
            bin_dirs,
            pid_file,
            http,
        }
    }

    pub fn server_path(&self) -> Option<PathBuf> {
        self.bin_dirs
            .iter()
            .map(|d| d.join(SERVER_EXE))
            .find(|p| p.is_file())
    }

    pub fn log_tail(&self, n: usize) -> Vec<String> {
        let logs = self.logs.lock().unwrap();
        logs.iter()
            .skip(logs.len().saturating_sub(n))
            .cloned()
            .collect()
    }

    pub async fn status(&self) -> EngineStatus {
        let mut inner = self.inner.lock().await;
        // Notice a crash since the last check.
        if let Some(r) = inner.running.as_mut()
            && let Ok(Some(code)) = r.child.try_wait()
        {
            inner.running = None;
            inner.state = Some(EngineState::Failed);
            inner.error = Some(format!("llama-server exited ({code})"));
            let _ = std::fs::remove_file(&self.pid_file);
        }
        let memory_bytes = inner
            .running
            .as_ref()
            .and_then(|r| r.pid)
            .and_then(process_memory);
        EngineStatus {
            state: inner.state.unwrap_or(EngineState::Stopped),
            model_id: inner.model_id.clone(),
            load_ms: inner.running.as_ref().and_then(|r| r.load_ms),
            memory_bytes,
            accelerator: inner.accelerator.clone().unwrap_or_default(),
            error: inner.error.clone(),
        }
    }

    pub async fn connection(&self) -> Result<Connection> {
        let inner = self.inner.lock().await;
        match (&inner.running, inner.state) {
            (Some(r), Some(EngineState::Ready)) => Ok(Connection {
                base_url: format!("http://127.0.0.1:{}", r.port),
                api_key: r.api_key.clone(),
            }),
            _ => Err(AppError::Engine("the AI engine is not running".into())),
        }
    }

    fn command(&self, exe: &Path) -> Command {
        let mut cmd = Command::new(exe);
        cmd.stdin(Stdio::null()).kill_on_drop(true);
        if let Some(dir) = exe.parent() {
            cmd.current_dir(dir);
            // Shared libraries ship next to the executable; make sure the loader finds them
            // there rather than via an rpath baked in at build time. (Windows already
            // searches the executable's folder first.)
            #[cfg(target_os = "linux")]
            cmd.env("LD_LIBRARY_PATH", prepend_path(dir, "LD_LIBRARY_PATH"));
            #[cfg(target_os = "macos")]
            cmd.env("DYLD_LIBRARY_PATH", prepend_path(dir, "DYLD_LIBRARY_PATH"));
        }
        #[cfg(windows)]
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
        cmd
    }

    async fn detect_accelerator(&self, exe: &Path) -> Accelerator {
        let mut cmd = self.command(exe);
        cmd.arg("--list-devices")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        match tokio::time::timeout(LIST_DEVICES_TIMEOUT, cmd.output()).await {
            Ok(Ok(out)) => {
                let mut text = String::from_utf8_lossy(&out.stdout).into_owned();
                text.push('\n');
                text.push_str(&String::from_utf8_lossy(&out.stderr));
                parse_devices(&text)
            }
            _ => Accelerator::default(),
        }
    }

    pub async fn start(
        &self,
        spec: &ModelSpec,
        model: &Path,
        mmproj: Option<&Path>,
    ) -> Result<EngineStatus> {
        let mut inner = self.inner.lock().await;
        if let Some(r) = &inner.running
            && r.model_id == spec.id
            && inner.state == Some(EngineState::Ready)
        {
            drop(inner);
            return Ok(self.status().await);
        }
        if let Some(mut r) = inner.running.take() {
            let _ = r.child.kill().await;
        }

        let exe = self.server_path().ok_or_else(|| {
            AppError::Engine(format!("{SERVER_EXE} not found in {:?}", self.bin_dirs))
        })?;
        if inner.accelerator.is_none() {
            inner.accelerator = Some(self.detect_accelerator(&exe).await);
        }
        let port = free_port()?;
        let api_key = random_key();
        self.logs.lock().unwrap().clear();

        let mut cmd = self.command(&exe);
        cmd.args(server_args(spec, model, mmproj, port))
            .env("LLAMA_API_KEY", &api_key)
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        #[cfg(target_os = "linux")]
        // SAFETY: prctl is async-signal-safe; this only asks the kernel to kill the
        // server if the app dies, so it never outlives us.
        unsafe {
            cmd.pre_exec(|| {
                libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL);
                Ok(())
            });
        }

        let mut child = cmd.spawn()?;
        let pid = child.id();
        if let Some(pid) = pid {
            let _ = std::fs::write(&self.pid_file, pid.to_string());
        }
        for pipe in [
            child
                .stdout
                .take()
                .map(|p| Box::new(p) as Box<dyn tokio::io::AsyncRead + Send + Unpin>),
            child
                .stderr
                .take()
                .map(|p| Box::new(p) as Box<dyn tokio::io::AsyncRead + Send + Unpin>),
        ]
        .into_iter()
        .flatten()
        {
            let logs = self.logs.clone();
            tauri::async_runtime::spawn(async move {
                let mut lines = BufReader::new(pipe).lines();
                while let Ok(Some(line)) = lines.next_line().await {
                    let mut logs = logs.lock().unwrap();
                    if logs.len() == LOG_LINES {
                        logs.pop_front();
                    }
                    logs.push_back(line);
                }
            });
        }

        inner.running = Some(Running {
            pid,
            child,
            port,
            api_key: api_key.clone(),
            model_id: spec.id.into(),
            started: Instant::now(),
            load_ms: None,
        });
        inner.state = Some(EngineState::Starting);
        inner.model_id = Some(spec.id.into());
        inner.error = None;
        drop(inner);

        self.wait_ready(port, &api_key).await;
        Ok(self.status().await)
    }

    async fn wait_ready(&self, port: u16, api_key: &str) {
        let url = format!("http://127.0.0.1:{port}/health");
        let deadline = Instant::now() + STARTUP_TIMEOUT;
        loop {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let mut inner = self.inner.lock().await;
            let Some(r) = inner.running.as_mut() else {
                return;
            };
            if let Ok(Some(code)) = r.child.try_wait() {
                inner.running = None;
                inner.state = Some(EngineState::Failed);
                inner.error = Some(format!("llama-server exited during startup ({code})"));
                let _ = std::fs::remove_file(&self.pid_file);
                return;
            }
            if Instant::now() > deadline {
                let _ = r.child.kill().await;
                inner.running = None;
                inner.state = Some(EngineState::Failed);
                inner.error = Some("timed out while loading the model".into());
                let _ = std::fs::remove_file(&self.pid_file);
                return;
            }
            drop(inner);

            let ok = self
                .http
                .get(&url)
                .bearer_auth(api_key)
                .send()
                .await
                .is_ok_and(|r| r.status().is_success());
            if ok {
                let mut inner = self.inner.lock().await;
                if let Some(r) = inner.running.as_mut() {
                    r.load_ms = Some(r.started.elapsed().as_millis() as u64);
                    inner.state = Some(EngineState::Ready);
                }
                return;
            }
        }
    }

    pub async fn stop(&self) {
        let mut inner = self.inner.lock().await;
        if let Some(mut r) = inner.running.take() {
            let _ = r.child.kill().await;
        }
        inner.state = Some(EngineState::Stopped);
        inner.error = None;
        let _ = std::fs::remove_file(&self.pid_file);
    }

    /// Best effort, for app exit where we can't await.
    pub fn kill_now(&self) {
        if let Ok(mut inner) = self.inner.try_lock()
            && let Some(r) = inner.running.as_mut()
        {
            let _ = r.child.start_kill();
        }
        let _ = std::fs::remove_file(&self.pid_file);
    }
}

pub fn server_args(
    spec: &ModelSpec,
    model: &Path,
    mmproj: Option<&Path>,
    port: u16,
) -> Vec<String> {
    let mut args: Vec<String> = vec![
        "--model".into(),
        model.display().to_string(),
        "--host".into(),
        "127.0.0.1".into(),
        "--port".into(),
        port.to_string(),
        "--ctx-size".into(),
        spec.context_size.to_string(),
        // One essay at a time keeps memory use predictable on 8 GB laptops.
        "--parallel".into(),
        "1".into(),
        // Grading needs a direct answer, not a long hidden "thinking" phase.
        "--reasoning".into(),
        "off".into(),
        "--no-webui".into(),
        // Never reach out to the network (e.g. to fetch models).
        "--offline".into(),
    ];
    if let Some(mmproj) = mmproj {
        args.push("--mmproj".into());
        args.push(mmproj.display().to_string());
    }
    args
}

/// Parses `llama-server --list-devices`, e.g.
/// ```text
/// Available devices:
///   Vulkan0: Intel(R) Iris(R) Xe Graphics (7987 MiB, 7987 MiB free)
/// ```
pub fn parse_devices(output: &str) -> Accelerator {
    for line in output.lines() {
        let line = line.trim();
        let Some((id, rest)) = line.split_once(": ") else {
            continue;
        };
        let backend = match id.trim_end_matches(|c: char| c.is_ascii_digit()) {
            "Vulkan" => "Vulkan",
            "MTL" | "Metal" => "Metal",
            "CUDA" => "CUDA",
            "ROCm" => "ROCm",
            "SYCL" => "SYCL",
            _ => continue,
        };
        let (device, memory_mib) = match rest.rsplit_once(" (") {
            Some((name, mem)) => (
                name.trim().to_string(),
                mem.split_whitespace().next().and_then(|n| n.parse().ok()),
            ),
            None => (rest.trim().to_string(), None),
        };
        return Accelerator {
            backend: Some(backend.into()),
            device: Some(device),
            memory_mib,
        };
    }
    Accelerator::default()
}

/// Stops a llama-server left running by a previous session that crashed or was killed.
fn kill_orphan(pid_file: &Path) {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let Some(pid) = std::fs::read_to_string(pid_file)
        .ok()
        .and_then(|s| s.trim().parse::<u32>().ok())
    else {
        return;
    };
    let _ = std::fs::remove_file(pid_file);
    let Ok(mut sys) = System::new() else { return };
    let pid = Pid::from_u32(pid);
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing(),
    );
    // Only kill it if the PID still belongs to a llama-server, not a reused PID.
    if let Some(p) = sys.process(pid)
        && p.name().to_string_lossy().starts_with("llama-server")
    {
        p.kill();
    }
}

#[cfg(unix)]
fn prepend_path(dir: &Path, var: &str) -> std::ffi::OsString {
    let mut paths = vec![dir.to_path_buf()];
    if let Some(existing) = std::env::var_os(var) {
        paths.extend(std::env::split_paths(&existing));
    }
    std::env::join_paths(paths).unwrap_or_else(|_| dir.as_os_str().to_owned())
}

fn free_port() -> Result<u16> {
    let listener = std::net::TcpListener::bind("127.0.0.1:0")?;
    Ok(listener.local_addr()?.port())
}

fn random_key() -> String {
    let bytes: [u8; 24] = rand::random();
    hex::encode(bytes)
}

fn process_memory(pid: u32) -> Option<u64> {
    use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, System};
    let mut sys = System::new().ok()?;
    let pid = Pid::from_u32(pid);
    sys.refresh_processes_specifics(
        ProcessesToUpdate::Some(&[pid]),
        true,
        ProcessRefreshKind::nothing().with_memory(),
    );
    sys.process(pid).map(|p| p.memory())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::catalog::CATALOG;

    #[test]
    fn args_are_local_only_and_include_mmproj() {
        let spec = &CATALOG[0];
        let args = server_args(
            spec,
            Path::new("/m/model.gguf"),
            Some(Path::new("/m/mm.gguf")),
            4242,
        );
        let joined = args.join(" ");
        assert!(joined.contains("--host 127.0.0.1"));
        assert!(joined.contains("--port 4242"));
        assert!(joined.contains("--mmproj /m/mm.gguf"));
        assert!(joined.contains("--offline"));
        assert!(!joined.contains("--api-key"), "key goes via env, not argv");
    }

    #[test]
    fn detects_vulkan_igpu() {
        let acc = parse_devices(
            "ggml_vulkan: Found 1 Vulkan devices:\n\
             Available devices:\n  Vulkan0: Intel(R) Iris(R) Xe Graphics (7987 MiB, 7000 MiB free)\n",
        );
        assert_eq!(acc.backend.as_deref(), Some("Vulkan"));
        assert_eq!(acc.device.as_deref(), Some("Intel(R) Iris(R) Xe Graphics"));
        assert_eq!(acc.memory_mib, Some(7987));
    }

    #[test]
    fn detects_metal() {
        let acc = parse_devices("Available devices:\n  MTL0: Apple M1 (5461 MiB, 5461 MiB free)\n");
        assert_eq!(acc.backend.as_deref(), Some("Metal"));
        assert_eq!(acc.device.as_deref(), Some("Apple M1"));
    }

    #[test]
    fn no_devices_means_cpu() {
        assert_eq!(
            parse_devices("Available devices:\n  (none)\n"),
            Accelerator::default()
        );
        // Log lines with colons must not be mistaken for devices.
        assert_eq!(
            parse_devices("load_backend: loaded CPU backend from libggml-cpu.so\n"),
            Accelerator::default()
        );
    }

    #[test]
    fn keys_are_random_and_long() {
        let (a, b) = (random_key(), random_key());
        assert_ne!(a, b);
        assert_eq!(a.len(), 48);
    }

    #[test]
    fn orphan_cleanup_ignores_unrelated_processes() {
        let dir = tempfile::tempdir().unwrap();
        let pid_file = dir.path().join("llama-server.pid");
        // Our own PID belongs to the test binary, not llama-server: it must survive.
        std::fs::write(&pid_file, std::process::id().to_string()).unwrap();
        kill_orphan(&pid_file);
        assert!(!pid_file.exists());
    }
}
