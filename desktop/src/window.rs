//! A window's title bar. The app draws its own, in the page's top bar, so its windows have no
//! system one (`decorations` is off): the page's minimise, maximise and close buttons, and
//! dragging the window by the bar's empty space, reach the window the page is in through these
//! two commands, which both windows' capabilities allow, the tester's and Help's.

use serde::Deserialize;
use tauri::Window;

/// What the page's title bar may ask of its window. The set is closed, so a page can do nothing
/// else to it: not resize it or move it by an amount. Nor can a page open a window: only the
/// host opens one, Help's, through `help_open`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum WindowAction {
    Minimize,
    /// Maximises the window, or restores it when it is maximised.
    ToggleMaximize,
    /// Asks the window to close, as the system's close button does.
    Close,
    /// Moves the window with the pointer, from a press on the bar's empty space. The system
    /// then does the rest, snapping included.
    StartDragging,
}

// Both are synchronous, so Tauri runs them on the main thread, which owns the window; each is
// one quick call to it.

/// Does what the page's title bar asks of the window it is in.
#[tauri::command]
pub fn window_control(window: Window, action: WindowAction) -> Result<(), String> {
    let done = match action {
        WindowAction::Minimize => window.minimize(),
        WindowAction::ToggleMaximize => match window.is_maximized() {
            Ok(true) => window.unmaximize(),
            Ok(false) => window.maximize(),
            Err(e) => Err(e),
        },
        WindowAction::Close => window.close(),
        WindowAction::StartDragging => window.start_dragging(),
    };
    done.map_err(|e| e.to_string())
}

/// Whether the window is maximised, so the bar shows Restore rather than Maximise.
#[tauri::command]
pub fn window_maximized(window: Window) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_each_action_the_page_sends() {
        for (sent, action) in [
            ("minimize", WindowAction::Minimize),
            ("toggle_maximize", WindowAction::ToggleMaximize),
            ("close", WindowAction::Close),
            ("start_dragging", WindowAction::StartDragging),
        ] {
            let read: WindowAction = serde_json::from_value(serde_json::json!(sent)).unwrap();
            assert_eq!(read, action);
        }
    }

    #[test]
    fn refuses_anything_else() {
        for sent in [
            serde_json::json!("maximize"),
            serde_json::json!("set_size"),
            serde_json::json!({ "start_dragging": true }),
            serde_json::json!(1),
        ] {
            assert!(serde_json::from_value::<WindowAction>(sent).is_err());
        }
    }
}
