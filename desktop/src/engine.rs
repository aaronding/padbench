//! Starting the engine beside the host, and reading what it writes.

use std::io;
use std::path::PathBuf;
use std::process::{Child, ChildStderr, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::Arc;
use std::thread;

#[cfg(windows)]
use crate::job::Job;
use crate::lines::{MAX_LINE_BYTES, Piece, split_lines};
use crate::relay::{Page, Relay};

/// The running engine, as the host keeps it for its whole life.
pub struct Engine<P> {
    pub relay: Arc<Relay<P, ChildStdin>>,
    /// Held, never used: while the host holds it the engine may run, and when the host ends,
    /// however it ends, Windows closes it and the engine ends too.
    #[cfg(windows)]
    _job: Option<Job>,
}

/// Starts the engine and the two threads that read it. When it cannot start, the host runs on
/// without it: the page is told `engine_unavailable` when it attaches, and says so.
pub fn start<P: Page + Send + 'static>() -> Engine<P> {
    spawn().unwrap_or_else(|e| {
        log::error!("could not start the engine: {e}");
        Engine {
            relay: Arc::new(Relay::new(None)),
            #[cfg(windows)]
            _job: None,
        }
    })
}

/// Where the engine is. Tauri copies each `externalBin` beside the app's exe, with the target
/// triple taken out of its name: tauri-build does it into `target/<profile>` for development,
/// and the installer puts it beside `padbench.exe`.
fn engine_path() -> io::Result<PathBuf> {
    let exe = std::env::current_exe()?;
    Ok(exe.with_file_name(format!("padengine{}", std::env::consts::EXE_SUFFIX)))
}

fn spawn<P: Page + Send + 'static>() -> io::Result<Engine<P>> {
    let path = engine_path()?;

    // The job exists before the engine does, so the engine is in it from its first moments.
    // Without one the engine still runs, and still exits when stdin closes; only a host crash
    // could then leave it behind.
    #[cfg(windows)]
    let job = Job::kill_on_close()
        .inspect_err(|e| log::warn!("could not create the engine's job object: {e}"))
        .ok();

    let mut command = Command::new(&path);
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // The engine is a console program; without this, a release build would flash a console
        // window at every launch.
        command.creation_flags(windows_sys::Win32::System::Threading::CREATE_NO_WINDOW);
    }
    let mut child = command
        .spawn()
        .map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;

    #[cfg(windows)]
    if let Some(job) = &job {
        if let Err(e) = job.assign(&child) {
            log::warn!("could not put the engine in its job object: {e}");
        }
    }

    let stdin = child.stdin.take();
    let stdout = child.stdout.take().expect("stdout is piped");
    let stderr = child.stderr.take().expect("stderr is piped");
    let relay = Arc::new(Relay::new(stdin));

    // stdout gets a thread of its own, so a page that is slow to take lines never stalls
    // anything else in the host, and the engine's pipe keeps draining.
    let reader = Arc::clone(&relay);
    thread::Builder::new()
        .name("engine stdout".into())
        .spawn(move || read_stdout(&reader, stdout, child))?;
    thread::Builder::new()
        .name("engine stderr".into())
        .spawn(move || read_stderr(stderr))?;

    log::info!("started the engine: {}", path.display());
    Ok(Engine {
        relay,
        #[cfg(windows)]
        _job: job,
    })
}

/// Relays every line the engine writes until its stdout closes, then waits for it to exit and
/// tells the page.
fn read_stdout<P: Page>(relay: &Relay<P, ChildStdin>, stdout: ChildStdout, mut child: Child) {
    let read = split_lines(stdout, MAX_LINE_BYTES, |piece| match piece {
        Piece::Line(line) => relay.forward(line),
        Piece::Empty => log::warn!("dropped an empty line from the engine"),
        Piece::TooLong(len) => log::warn!(
            "dropped a line of {len} bytes from the engine, over the {MAX_LINE_BYTES}-byte cap"
        ),
        Piece::NotUtf8(len) => {
            log::warn!("dropped a line of {len} bytes from the engine that is not UTF-8")
        }
        Piece::Unterminated(len) => {
            log::warn!("dropped the engine's last {len} bytes, which no LF ended")
        }
    });
    if let Err(e) = read {
        log::warn!("stopped reading the engine's output: {e}");
    }

    // An engine that closed stdout without exiting still exits once its stdin closes, so the
    // wait below ends.
    relay.close_stdin();
    let code = match child.wait() {
        Ok(status) => status.code(),
        Err(e) => {
            log::warn!("could not read the engine's exit code: {e}");
            None
        }
    };
    log::info!("the engine exited with code {code:?}");
    relay.engine_ended(code);
}

/// Logs what the engine writes on stderr. The engine keeps stdout for the protocol, so anything
/// here is a diagnostic.
fn read_stderr(stderr: ChildStderr) {
    let read = split_lines(stderr, MAX_LINE_BYTES, |piece| match piece {
        Piece::Line(line) => log::warn!("engine stderr: {line}"),
        Piece::Empty => {}
        other => log::warn!("engine stderr, unreadable: {other:?}"),
    });
    if let Err(e) = read {
        log::warn!("stopped reading the engine's stderr: {e}");
    }
}
