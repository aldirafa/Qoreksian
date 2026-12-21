//! Keeps the laptop from going to sleep while a class is being graded, which takes up to
//! an hour. The screen may still turn off. Windows: `SetThreadExecutionState` from a
//! thread that lives as long as the hold. macOS: `caffeinate -i`. Linux: `systemd-inhibit`
//! where it exists. The helper processes also end when the app does, even after a crash.

use std::sync::Mutex;

#[derive(Default)]
pub struct KeepAwake(Mutex<Option<Hold>>);

impl KeepAwake {
    /// Starts or ends the hold. Returns whether the laptop is now kept awake.
    pub fn set(&self, on: bool) -> bool {
        let mut hold = self.0.lock().unwrap_or_else(|e| e.into_inner());
        if !on {
            *hold = None;
            return false;
        }
        if hold.is_none() {
            *hold = Hold::start();
        }
        hold.is_some()
    }
}

pub enum Hold {
    #[cfg(not(windows))]
    Process(std::process::Child),
    #[cfg(windows)]
    Thread(std::sync::mpsc::Sender<()>),
}

impl Hold {
    #[cfg(target_os = "macos")]
    fn start() -> Option<Self> {
        let pid = std::process::id().to_string();
        spawn("caffeinate", &["-i", "-w", &pid])
    }

    #[cfg(all(unix, not(target_os = "macos")))]
    fn start() -> Option<Self> {
        let pid = std::process::id().to_string();
        spawn(
            "systemd-inhibit",
            &[
                "--what=idle:sleep",
                "--who=Qoreksian",
                "--why=Menilai jawaban siswa",
                "--mode=block",
                "tail",
                &format!("--pid={pid}"),
                "-f",
                "/dev/null",
            ],
        )
    }

    #[cfg(windows)]
    fn start() -> Option<Self> {
        use windows_sys::Win32::System::Power::{
            ES_CONTINUOUS, ES_SYSTEM_REQUIRED, SetThreadExecutionState,
        };
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        std::thread::Builder::new()
            .name("keep-awake".into())
            .spawn(move || {
                // SAFETY: plain Win32 call with valid flags; it affects this thread only.
                unsafe { SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED) };
                // Waits until the Sender is dropped.
                let _ = rx.recv();
                // SAFETY: as above; clears the requirement.
                unsafe { SetThreadExecutionState(ES_CONTINUOUS) };
            })
            .ok()?;
        Some(Hold::Thread(tx))
    }
}

#[cfg(not(windows))]
fn spawn(program: &str, args: &[&str]) -> Option<Hold> {
    use std::process::{Command, Stdio};
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    // A helper that exits at once (e.g. no systemd session) is not holding anything.
    std::thread::sleep(std::time::Duration::from_millis(150));
    match child.try_wait() {
        Ok(None) => Some(Hold::Process(child)),
        _ => None,
    }
}

impl Drop for Hold {
    fn drop(&mut self) {
        #[cfg(not(windows))]
        {
            let Hold::Process(child) = self;
            let _ = child.kill();
            let _ = child.wait();
        }
    }
}
