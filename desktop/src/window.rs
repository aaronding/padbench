//! A window's title bar. The app draws its own, in the page's top bar, so its windows have no
//! system one (`decorations` is off): the page's minimise, maximise and close buttons, dragging
//! the window by the bar's empty space, and the window's menu, which a right click there opens,
//! reach the window the page is in through these two commands, which both windows' capabilities
//! allow, the tester's and Help's. And, as the app is no browser, its windows' browser shortcuts
//! are off once it is released.

use serde::Deserialize;
use tauri::{WebviewWindow, Window};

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
    /// Opens the window's own menu at the pointer, from a right click on the bar's empty space,
    /// as a system title bar does: Restore, Move, Size, Minimise, Maximise and Close.
    ShowMenu,
}

// Both are synchronous, so Tauri runs them on the main thread, which owns the window; each is
// one quick call to it. The menu is the exception: it is posted to the main thread's loop, so
// its own loop never runs inside the page's request.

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
        WindowAction::ShowMenu => show_menu(&window),
    };
    done.map_err(|e| e.to_string())
}

/// Whether the window is maximised, so the bar shows Restore rather than Maximise.
#[tauri::command]
pub fn window_maximized(window: Window) -> Result<bool, String> {
    window.is_maximized().map_err(|e| e.to_string())
}

/// Turns off the web view's browser shortcuts in a window of the released app: reload (Ctrl+R
/// and F5), print, find, the back and forward keys and the like. The app is not a browser, and in
/// the tester a reload would throw away everything measured. A development build keeps them, so
/// a page can be reloaded while it is worked on; text editing keys and Alt+F4 stay either way.
pub fn no_browser_shortcuts(window: &WebviewWindow) {
    if cfg!(debug_assertions) {
        return;
    }
    #[cfg(windows)]
    if let Err(e) = window.with_webview(|webview| {
        if let Err(e) = browser_shortcuts_off(&webview.controller()) {
            log::warn!("could not turn the browser shortcuts off: {e}");
        }
    }) {
        log::warn!("could not reach the web view to turn its shortcuts off: {e}");
    }
    // WebView2 alone has the setting, so elsewhere there is nothing to turn off.
    #[cfg(not(windows))]
    let _ = window;
}

/// WebView2's own setting, which Tauri leaves out.
#[cfg(windows)]
fn browser_shortcuts_off(
    controller: &webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Controller,
) -> windows_core::Result<()> {
    use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
    use windows_core::Interface;

    // SAFETY: the controller is the window's live one, on the thread that owns it, where
    // with_webview runs this.
    unsafe {
        let settings = controller
            .CoreWebView2()?
            .Settings()?
            .cast::<ICoreWebView2Settings3>()?;
        settings.SetAreBrowserAcceleratorKeysEnabled(false)
    }
}

#[cfg(windows)]
fn show_menu(window: &Window) -> tauri::Result<()> {
    // A window handle is a plain number between threads.
    let hwnd = window.hwnd()?.0 as isize;
    window.run_on_main_thread(move || system_menu::show(hwnd as _))
}

/// Only Windows has a window menu like this; elsewhere a right click on the bar does nothing.
#[cfg(not(windows))]
fn show_menu(_: &Window) -> tauri::Result<()> {
    Ok(())
}

#[cfg(windows)]
mod system_menu {
    use windows_sys::Win32::Foundation::{HWND, POINT};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        EnableMenuItem, GetCursorPos, GetSystemMenu, IsZoomed, MF_BYCOMMAND, MF_ENABLED, MF_GRAYED,
        PostMessageW, SC_CLOSE, SC_MAXIMIZE, SC_MINIMIZE, SC_MOVE, SC_RESTORE, SC_SIZE,
        SetMenuDefaultItem, TPM_RETURNCMD, TPM_RIGHTBUTTON, TrackPopupMenu, WM_SYSCOMMAND,
    };

    /// Shows the system's menu for the window at the pointer, its items enabled as Windows
    /// enables them for a window in that state, and the item a double click would choose, Close
    /// or, when maximised, Restore, in bold, as Windows shows it. What is chosen goes to the
    /// window as Windows' own menu sends it, so Windows moves, sizes, minimises, maximises,
    /// restores or closes the window itself.
    pub fn show(hwnd: HWND) {
        // SAFETY: the handle is the live window the page asked from, on its own thread, and each
        // call is given what it documents.
        unsafe {
            let menu = GetSystemMenu(hwnd, 0);
            if menu.is_null() {
                return;
            }
            let maximized = IsZoomed(hwnd) != 0;
            for (item, enabled) in [
                (SC_RESTORE, maximized),
                (SC_MOVE, !maximized),
                (SC_SIZE, !maximized),
                (SC_MINIMIZE, true),
                (SC_MAXIMIZE, !maximized),
                (SC_CLOSE, true),
            ] {
                let state = if enabled { MF_ENABLED } else { MF_GRAYED };
                EnableMenuItem(menu, item, MF_BYCOMMAND | state);
            }
            SetMenuDefaultItem(menu, if maximized { SC_RESTORE } else { SC_CLOSE }, 0);
            let mut at = POINT { x: 0, y: 0 };
            if GetCursorPos(&mut at) == 0 {
                return;
            }
            let flags = TPM_RETURNCMD | TPM_RIGHTBUTTON;
            let chosen = TrackPopupMenu(menu, flags, at.x, at.y, 0, hwnd, std::ptr::null());
            if chosen != 0 {
                PostMessageW(hwnd, WM_SYSCOMMAND, chosen as usize, 0);
            }
        }
    }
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
            ("show_menu", WindowAction::ShowMenu),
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
            serde_json::json!("show_menu_at"),
            serde_json::json!({ "start_dragging": true }),
            serde_json::json!(1),
        ] {
            assert!(serde_json::from_value::<WindowAction>(sent).is_err());
        }
    }
}
