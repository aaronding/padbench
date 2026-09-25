use std::sync::Mutex;

use tauri::{Manager, RunEvent};
use tauri_plugin_shell::ShellExt;
use tauri_plugin_shell::process::{CommandChild, CommandEvent};

/// The engine running beside the window. Dropping it closes the engine's stdin, which is how the
/// engine knows to exit.
struct Engine(Mutex<Option<CommandChild>>);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            start_engine(app)?;
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("error while building the padbench app");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            stop_engine(app);
        }
    });
}

/// Starts the engine and logs every line it writes. For now that is one hello.
fn start_engine(app: &tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let (mut events, child) = app.shell().sidecar("padengine")?.spawn()?;
    app.manage(Engine(Mutex::new(Some(child))));

    tauri::async_runtime::spawn(async move {
        while let Some(event) = events.recv().await {
            match event {
                CommandEvent::Stdout(line) => {
                    log::info!("engine: {}", String::from_utf8_lossy(&line).trim_end());
                }
                CommandEvent::Stderr(line) => {
                    log::warn!(
                        "engine stderr: {}",
                        String::from_utf8_lossy(&line).trim_end()
                    );
                }
                CommandEvent::Terminated(status) => {
                    log::info!("engine exited with code {:?}", status.code);
                    break;
                }
                _ => {}
            }
        }
    });

    Ok(())
}

/// Lets the engine go: dropping it closes its stdin, and it exits on its own.
fn stop_engine(app: &tauri::AppHandle) {
    if let Some(engine) = app.try_state::<Engine>() {
        let child = engine.0.lock().ok().and_then(|mut guard| guard.take());
        drop(child);
    }
}
