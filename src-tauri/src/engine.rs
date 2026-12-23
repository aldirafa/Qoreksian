//! Runs `llama-server` (llama.cpp) as a child process bound to 127.0.0.1 with a random
//! API key, so only this app can talk to it. One model is loaded at a time.

use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::{Deserialize, Serialize};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::{Child, Command};

use crate::catalog::ModelSpec;
use crate::error::{AppError, Result};

const LOG_LINES: usize = 400;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(300);
const LIST_DEVICES_TIMEOUT: Duration = Duration::from_secs(30);
/// Generous: on a slow GPU the check's ~150-token prompt plus short answer can take a while.
const GPU_CHECK_TIMEOUT: Duration = Duration::from_secs(180);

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

/// Where the teacher wants the model to run.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AcceleratorMode {
    /// Use the GPU if it gives correct answers, otherwise fall back to the CPU.
    #[default]
    Auto,
    /// Always use the GPU, even if its answers looked wrong.
    Gpu,
    Cpu,
}

/// Outcome of checking that the GPU computes correctly with this model. Some old GPU
/// drivers (e.g. legacy AMD Radeon on Windows) run llama.cpp's Vulkan shaders but return
/// garbage, so the model writes nonsense.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GpuCheck {
    /// Answers were correct (now or on an earlier start with this GPU and model).
    Passed,
    /// Answers were wrong; running on the GPU anyway because the teacher chose GPU.
    Failed,
    /// Answers were wrong just now, so the model was restarted on the CPU.
    FellBack,
    /// Answers were wrong on an earlier start, so the CPU was used straight away.
    KnownBroken,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineStatus {
    pub state: EngineState,
    pub model_id: Option<String>,
    /// How long loading the model took, in milliseconds.
    pub load_ms: Option<u64>,
    /// Estimated memory the loaded model takes, in bytes: the memory the process holds
    /// (see `process_memory`), but at least the size of the model files, because weights
    /// that are memory-mapped or held by the GPU are not counted there.
    pub memory_bytes: Option<u64>,
    /// The GPU found on this computer, whether or not it is used.
    pub accelerator: Accelerator,
    pub mode: AcceleratorMode,
    /// Whether the model actually runs on the GPU.
    pub on_gpu: bool,
    pub gpu_check: Option<GpuCheck>,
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
    mode: AcceleratorMode,
    model_bytes: u64,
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
    mode: AcceleratorMode,
    on_gpu: bool,
    gpu_check: Option<GpuCheck>,
}

pub struct Engine {
    inner: tokio::sync::Mutex<Inner>,
    logs: Arc<Mutex<VecDeque<String>>>,
    bin_dirs: Vec<PathBuf>,
    /// Records the running server's PID, so a server orphaned by a crash or a force-quit
    /// can be stopped the next time the app starts.
    pid_file: PathBuf,
    /// Remembers which GPU + model combinations computed correctly (JSON map).
    gpu_checks_file: PathBuf,
    http: reqwest::Client,
    /// Tests only: pretend there is a GPU whose check gives this result.
    #[cfg(test)]
    fake_gpu: Mutex<Option<bool>>,
}

impl Engine {
    /// `bin_dirs` are searched in order for the llama-server executable.
    pub fn new(bin_dirs: Vec<PathBuf>, pid_file: PathBuf, gpu_checks_file: PathBuf) -> Self {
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
            gpu_checks_file,
            http,
            #[cfg(test)]
            fake_gpu: Mutex::new(None),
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
        let memory_bytes = inner.running.as_ref().map(|r| {
            r.pid
                .and_then(process_memory)
                .unwrap_or(0)
                .max(r.model_bytes)
        });
        EngineStatus {
            state: inner.state.unwrap_or(EngineState::Stopped),
            model_id: inner.model_id.clone(),
            load_ms: inner.running.as_ref().and_then(|r| r.load_ms),
            memory_bytes,
            accelerator: inner.accelerator.clone().unwrap_or_default(),
            mode: inner.mode,
            on_gpu: inner.on_gpu,
            gpu_check: inner.gpu_check,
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

    /// Loads `spec` and waits until it answers. On a GPU that has not computed correctly
    /// with this model before, asks a question with a known answer first; in Auto mode a
    /// wrong answer restarts the model on the CPU, and that is remembered.
    pub async fn start(
        &self,
        spec: &ModelSpec,
        model: &Path,
        mmproj: Option<&Path>,
        mode: AcceleratorMode,
    ) -> Result<EngineStatus> {
        {
            let inner = self.inner.lock().await;
            if let Some(r) = &inner.running
                && r.model_id == spec.id
                && r.mode == mode
                && inner.state == Some(EngineState::Ready)
            {
                drop(inner);
                return Ok(self.status().await);
            }
        }
        let exe = self.server_path().ok_or_else(|| {
            AppError::Engine(format!("{SERVER_EXE} not found in {:?}", self.bin_dirs))
        })?;
        let accelerator = {
            let mut inner = self.inner.lock().await;
            if inner.accelerator.is_none() {
                inner.accelerator = Some(self.detect_accelerator(&exe).await);
            }
            inner.accelerator.clone().unwrap_or_default()
        };

        let key = gpu_check_key(&accelerator, spec.id);
        let known = key
            .as_ref()
            .and_then(|k| self.load_gpu_checks().get(k).copied());
        let (use_gpu, mut check) = plan_device(mode, accelerator.backend.is_some(), known);

        if !self
            .launch(&exe, spec, model, mmproj, mode, use_gpu)
            .await?
        {
            // A GPU driver can also crash outright while loading; Auto mode then tries the
            // CPU (without remembering it: the cause may have been something else).
            if !(use_gpu && mode == AcceleratorMode::Auto)
                || !self.launch(&exe, spec, model, mmproj, mode, false).await?
            {
                return Ok(self.status().await);
            }
            check = Some(GpuCheck::FellBack);
        }
        if use_gpu && check.is_none() {
            let passed = self.gpu_check().await;
            if let Some(key) = &key {
                self.save_gpu_check(key, passed);
            }
            check = Some(match (passed, mode) {
                (true, _) => GpuCheck::Passed,
                (false, AcceleratorMode::Gpu) => GpuCheck::Failed,
                (false, _) => GpuCheck::FellBack,
            });
            if check == Some(GpuCheck::FellBack)
                && !self.launch(&exe, spec, model, mmproj, mode, false).await?
            {
                self.inner.lock().await.gpu_check = check;
                return Ok(self.status().await);
            }
        }

        let mut inner = self.inner.lock().await;
        if inner.running.is_some() {
            inner.state = Some(EngineState::Ready);
            inner.gpu_check = check;
        }
        drop(inner);
        Ok(self.status().await)
    }

    /// Starts llama-server and waits until it has loaded the model. Returns false if it
    /// failed (the reason is in the status). Leaves the state at Starting.
    async fn launch(
        &self,
        exe: &Path,
        spec: &ModelSpec,
        model: &Path,
        mmproj: Option<&Path>,
        mode: AcceleratorMode,
        use_gpu: bool,
    ) -> Result<bool> {
        let mut inner = self.inner.lock().await;
        if let Some(mut r) = inner.running.take() {
            let _ = r.child.kill().await;
        }
        let port = free_port()?;
        let api_key = random_key();
        self.logs.lock().unwrap().clear();

        let mut cmd = self.command(exe);
        cmd.args(server_args(spec, model, mmproj, port, use_gpu))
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

        let mut child = match cmd.spawn() {
            Ok(child) => child,
            Err(e) => {
                inner.state = Some(EngineState::Failed);
                inner.error = Some(e.to_string());
                return Err(e.into());
            }
        };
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
            mode,
            model_bytes: spec.total_size(),
            started: Instant::now(),
            load_ms: None,
        });
        inner.state = Some(EngineState::Starting);
        inner.model_id = Some(spec.id.into());
        inner.mode = mode;
        inner.on_gpu = use_gpu;
        inner.gpu_check = None;
        inner.error = None;
        drop(inner);

        Ok(self.wait_loaded(port, &api_key).await)
    }

    async fn wait_loaded(&self, port: u16, api_key: &str) -> bool {
        let url = format!("http://127.0.0.1:{port}/health");
        let deadline = Instant::now() + STARTUP_TIMEOUT;
        loop {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let mut inner = self.inner.lock().await;
            let Some(r) = inner.running.as_mut() else {
                return false;
            };
            if let Ok(Some(code)) = r.child.try_wait() {
                inner.running = None;
                inner.state = Some(EngineState::Failed);
                inner.error = Some(format!("llama-server exited during startup ({code})"));
                let _ = std::fs::remove_file(&self.pid_file);
                return false;
            }
            if Instant::now() > deadline {
                let _ = r.child.kill().await;
                inner.running = None;
                inner.state = Some(EngineState::Failed);
                inner.error = Some("timed out while loading the model".into());
                let _ = std::fs::remove_file(&self.pid_file);
                return false;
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
                return match inner.running.as_mut() {
                    Some(r) => {
                        r.load_ms = Some(r.started.elapsed().as_millis() as u64);
                        true
                    }
                    None => false,
                };
            }
        }
    }

    /// Asks the loaded model to continue a number sequence. The prompt is long enough to
    /// go through the batched (prompt) kernels as well as the one-token (generation) ones.
    pub async fn gpu_check(&self) -> bool {
        #[cfg(test)]
        if let Some(passes) = *self.fake_gpu.lock().unwrap() {
            return passes;
        }
        let (port, api_key) = {
            let inner = self.inner.lock().await;
            match &inner.running {
                Some(r) => (r.port, r.api_key.clone()),
                None => return false,
            }
        };
        let body = serde_json::json!({
            "messages": [{"role": "user", "content": gpu_check_prompt()}],
            "max_tokens": 40,
            "temperature": 0,
            "seed": 42,
            "cache_prompt": false,
        });
        let response = self
            .http
            .post(format!("http://127.0.0.1:{port}/v1/chat/completions"))
            .bearer_auth(api_key)
            .timeout(GPU_CHECK_TIMEOUT)
            .json(&body)
            .send()
            .await;
        let Ok(response) = response else { return false };
        let Ok(value) = response.json::<serde_json::Value>().await else {
            return false;
        };
        let answer = value["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or_default();
        let passed = gpu_check_passes(answer);
        self.logs.lock().unwrap().push_back(format!(
            "qoreksian: GPU check {}: {answer:?}",
            if passed { "passed" } else { "FAILED" }
        ));
        passed
    }

    /// Records that the GPU gave wrong answers with the loaded model, e.g. garbled text
    /// during grading that the startup check did not catch. Returns the mode the engine
    /// runs in, or None if it was not on the GPU.
    pub async fn mark_gpu_broken(&self) -> Option<AcceleratorMode> {
        let mut inner = self.inner.lock().await;
        if !inner.on_gpu || inner.state != Some(EngineState::Ready) {
            return None;
        }
        let key = gpu_check_key(inner.accelerator.as_ref()?, inner.model_id.as_deref()?)?;
        inner.gpu_check = Some(GpuCheck::Failed);
        let mode = inner.mode;
        drop(inner);
        self.save_gpu_check(&key, false);
        self.logs
            .lock()
            .unwrap()
            .push_back("qoreksian: garbled output on the GPU; marked as faulty".into());
        Some(mode)
    }

    /// Tests only: pretend this computer has a GPU whose answers are right or wrong.
    #[cfg(test)]
    pub async fn fake_gpu(&self, check_passes: bool) {
        *self.fake_gpu.lock().unwrap() = Some(check_passes);
        self.inner.lock().await.accelerator = Some(Accelerator {
            backend: Some("Vulkan".into()),
            device: Some("Fake GPU".into()),
            memory_mib: Some(4096),
        });
    }

    fn load_gpu_checks(&self) -> HashMap<String, GpuCheck> {
        std::fs::read(&self.gpu_checks_file)
            .ok()
            .and_then(|b| serde_json::from_slice(&b).ok())
            .unwrap_or_default()
    }

    fn save_gpu_check(&self, key: &str, passed: bool) {
        let mut checks = self.load_gpu_checks();
        let verdict = if passed {
            GpuCheck::Passed
        } else {
            GpuCheck::Failed
        };
        checks.insert(key.to_string(), verdict);
        if let Ok(json) = serde_json::to_vec_pretty(&checks) {
            let _ = std::fs::write(&self.gpu_checks_file, json);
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
    use_gpu: bool,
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
        // The host-memory prompt cache defaults to 8 GiB, which alone can fill an 8 GB
        // laptop (and got the 12B model killed in a benchmark). With one slot it adds
        // little: the slot keeps its own cached prefix anyway.
        "--cache-ram".into(),
        "0".into(),
        // Never reach out to the network (e.g. to fetch models).
        "--offline".into(),
    ];
    if let Some(mmproj) = mmproj {
        args.push("--mmproj".into());
        args.push(mmproj.display().to_string());
    }
    if !use_gpu {
        // Keep both the language model and the image encoder off the GPU.
        args.extend([
            "--device".into(),
            "none".into(),
            "--no-mmproj-offload".into(),
        ]);
    }
    args
}

/// Decides whether to try the GPU, and the check result already known if any.
/// `known` is the remembered check for this GPU and model (Passed or Failed).
pub fn plan_device(
    mode: AcceleratorMode,
    has_gpu: bool,
    known: Option<GpuCheck>,
) -> (bool, Option<GpuCheck>) {
    match (mode, has_gpu, known) {
        (AcceleratorMode::Cpu, _, _) | (_, false, _) => (false, None),
        (_, true, Some(GpuCheck::Passed)) => (true, Some(GpuCheck::Passed)),
        (AcceleratorMode::Auto, true, Some(_)) => (false, Some(GpuCheck::KnownBroken)),
        // GPU mode, or never checked: run (again) and check.
        (_, true, _) => (true, None),
    }
}

/// Bump when the check changes, so verdicts from an older (weaker) check are ignored.
const GPU_CHECK_VERSION: u32 = 3;

fn gpu_check_key(acc: &Accelerator, model_id: &str) -> Option<String> {
    let backend = acc.backend.as_deref()?;
    Some(format!(
        "v{GPU_CHECK_VERSION}|{backend}|{}|{model_id}",
        acc.device.as_deref().unwrap_or("?")
    ))
}

/// The benchmark's sample essay, so the check computes on the same kind of text as grading.
const CHECK_ESSAY: &str = include_str!("../../src/features/benchmark/sample-essay.txt");

/// Asks the model to copy one sentence from an essay. A faulty GPU seen in testing
/// continued a 900-token number sequence correctly yet garbled every essay grading, so
/// the check uses real essay text rather than an artificial prompt.
pub fn gpu_check_prompt() -> String {
    format!(
        "Berikut jawaban esai seorang siswa.\n\"\"\"\n{}\n\"\"\"\n\n\
         Salin persis kalimat pertama dari paragraf kedua. Jawab hanya dengan kalimat itu.",
        CHECK_ESSAY.trim()
    )
}

/// True if the answer is the requested sentence; garbage output (e.g. "GGGG…") never is.
pub fn gpu_check_passes(answer: &str) -> bool {
    let answer = answer.to_lowercase();
    answer.contains("banyak hewan kehilangan tempat tinggalnya")
        && !crate::llm::looks_garbled(&answer)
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

/// Memory the process holds that the system cannot simply drop: anonymous memory on
/// Linux, private bytes on Windows. Plain resident memory also counts the model file's
/// pages in the file cache, which on the CPU (where llama.cpp repacks the weights into
/// its own memory) roughly doubles the figure.
#[cfg(target_os = "linux")]
fn process_memory(pid: u32) -> Option<u64> {
    let status = std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
    rss_anon_bytes(&status)
}

#[cfg(any(target_os = "linux", test))]
fn rss_anon_bytes(status: &str) -> Option<u64> {
    let line = status.lines().find(|l| l.starts_with("RssAnon:"))?;
    let kib: u64 = line.split_whitespace().nth(1)?.parse().ok()?;
    Some(kib * 1024)
}

#[cfg(windows)]
fn process_memory(pid: u32) -> Option<u64> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::ProcessStatus::{
        GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS, PROCESS_MEMORY_COUNTERS_EX,
    };
    use windows_sys::Win32::System::Threading::{OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    // SAFETY: the handle is checked for null, used once and closed; the counters struct
    // is sized as the call is told.
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return None;
        }
        let mut counters: PROCESS_MEMORY_COUNTERS_EX = std::mem::zeroed();
        let ok = GetProcessMemoryInfo(
            handle,
            (&raw mut counters).cast::<PROCESS_MEMORY_COUNTERS>(),
            size_of::<PROCESS_MEMORY_COUNTERS_EX>() as u32,
        );
        CloseHandle(handle);
        (ok != 0).then_some(counters.PrivateUsage as u64)
    }
}

/// macOS: resident memory. Model weights live in unified memory the GPU maps from the
/// file, so they are not counted; the caller adds the model size as a floor.
#[cfg(not(any(target_os = "linux", windows)))]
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

    #[test]
    fn reads_anonymous_memory() {
        let status = "Name:\tllama-server\nVmRSS:\t 6922340 kB\nRssAnon:\t 3952184 kB\nRssFile:\t 2970156 kB\n";
        assert_eq!(rss_anon_bytes(status), Some(3_952_184 * 1024));
        assert_eq!(rss_anon_bytes("VmRSS: 1 kB"), None);
    }
    use crate::catalog::CATALOG;

    #[test]
    fn args_are_local_only_and_include_mmproj() {
        let spec = &CATALOG[0];
        let args = server_args(
            spec,
            Path::new("/m/model.gguf"),
            Some(Path::new("/m/mm.gguf")),
            4242,
            true,
        );
        let joined = args.join(" ");
        assert!(joined.contains("--host 127.0.0.1"));
        assert!(joined.contains("--port 4242"));
        assert!(joined.contains("--mmproj /m/mm.gguf"));
        assert!(joined.contains("--offline"));
        assert!(joined.contains("--cache-ram 0"));
        assert!(!joined.contains("--api-key"), "key goes via env, not argv");
        assert!(!joined.contains("--device"));

        let cpu = server_args(spec, Path::new("/m/model.gguf"), None, 4242, false).join(" ");
        assert!(cpu.contains("--device none --no-mmproj-offload"));
    }

    #[test]
    fn device_plan() {
        use AcceleratorMode::*;
        use GpuCheck::*;
        assert_eq!(plan_device(Auto, false, None), (false, None));
        assert_eq!(plan_device(Cpu, true, Some(Passed)), (false, None));
        assert_eq!(plan_device(Auto, true, None), (true, None));
        assert_eq!(plan_device(Auto, true, Some(Passed)), (true, Some(Passed)));
        assert_eq!(
            plan_device(Auto, true, Some(Failed)),
            (false, Some(KnownBroken))
        );
        // Forcing the GPU checks it again, so a driver update can clear the verdict.
        assert_eq!(plan_device(Gpu, true, Some(Failed)), (true, None));
    }

    #[test]
    fn gpu_check_answers() {
        assert!(gpu_check_passes(
            "Kedua, banyak hewan kehilangan tempat tinggalnya."
        ));
        assert!(gpu_check_passes(
            "\"Kedua, banyak hewan kehilangan tempat tinggalnya.\""
        ));
        assert!(!gpu_check_passes("GGGGGGGGGGGGGGGGGGGGGGGG"));
        assert!(!gpu_check_passes(
            "Kedua, banyak hewan kehilanganGGGGGGGGGGGGGG"
        ));
        assert!(!gpu_check_passes(
            "Pertama, penebangan hutan menyebabkan banjir."
        ));
        assert!(!gpu_check_passes(""));
        let prompt = gpu_check_prompt();
        assert!(prompt.contains("Kedua, banyak hewan kehilangan tempat tinggalnya."));
    }

    #[test]
    fn gpu_check_key_needs_a_gpu() {
        assert_eq!(gpu_check_key(&Accelerator::default(), "m"), None);
        let acc = Accelerator {
            backend: Some("Vulkan".into()),
            device: Some("AMD Radeon R7 M460".into()),
            memory_mib: Some(4096),
        };
        assert_eq!(
            gpu_check_key(&acc, "m").as_deref(),
            Some("v3|Vulkan|AMD Radeon R7 M460|m")
        );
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
