// Declaring the app's own commands gives each an allow permission, and makes Tauri check every
// app command against the capabilities: without a manifest, app commands are open to any local
// page. capabilities/ then grants exactly these, by window: to the tester's, the engine's two, the
// two its title bar uses, and help_open; to Help's, its title bar's two and tester_show.
fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "engine_attach",
            "engine_send",
            "window_control",
            "window_maximized",
            "help_open",
            "tester_show",
        ]),
    ))
    .expect("failed to run tauri-build");
}
