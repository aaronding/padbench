// Declaring the app's own commands gives each an allow permission, and makes Tauri check every
// app command against the capabilities: without a manifest, app commands are open to any local
// page. capabilities/default.json then grants exactly these to the main window: the engine's two,
// and the two its title bar uses.
fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "engine_attach",
            "engine_send",
            "window_control",
            "window_maximized",
        ]),
    ))
    .expect("failed to run tauri-build");
}
