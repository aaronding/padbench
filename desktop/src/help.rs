//! Help's window. In the app, Help opens beside the tester in a window of its own, never in the
//! tester's, which keeps reading the pads: one window only, which `help_open` opens at the page a
//! link names, and afterwards takes to the page asked for and brings to the front. The host marks
//! the window's pages before any of their scripts runs, so they start no source, and lets the
//! window load Help's pages and nothing else. Its capability (capabilities/help.json) gives it its
//! own title bar's two commands and `tester_show`, and none of the engine's.

use std::sync::{Mutex, PoisonError};

use tauri::{AppHandle, Manager, Url, Webview, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::MAIN;

/// The Help window's label, which its capability names.
pub const HELP: &str = "help";

/// Runs before any script of every page the Help window loads, its reloads and language switches
/// included, so the page knows it is in Help's window: `inHelpWindow()` in
/// web/src/lib/ui/screen/window.ts reads it.
const MARK: &str = "window.__PADBENCH_HELP__ = true;";

/// One of Help's own pages, as a link into Help names it: Help's home, an article or the
/// questions, at a language's address or not, and at one of its parts or not, as in `/help`,
/// `/help/sticks#drift` or `/ja/help/faq`. Nothing else parses, so the Help window shows Help
/// alone.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct HelpPath(String);

impl HelpPath {
    pub fn parse(path: &str) -> Result<Self, String> {
        let refused = || format!("not one of Help's pages: {path:?}");
        let (page, part) = match path.split_once('#') {
            Some((page, part)) => (page, Some(part)),
            None => (path, None),
        };
        let mut segments = page.strip_prefix('/').ok_or_else(refused)?.split('/');
        let mut first = segments.next();
        if first.is_some_and(is_locale) {
            first = segments.next();
        }
        let article = segments.next();
        let shaped = first == Some("help")
            && article.is_none_or(is_name)
            && segments.next().is_none()
            && part.is_none_or(is_name);
        if shaped {
            Ok(HelpPath(path.to_owned()))
        } else {
            Err(refused())
        }
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }
}

/// A language's address, as Paraglide writes it: `ja`, or one with a region or a script, such as
/// `pt-BR` or `zh-Hans`.
fn is_locale(segment: &str) -> bool {
    let mut parts = segment.split('-');
    let language = parts.next().unwrap_or_default();
    (2..=3).contains(&language.len())
        && language.bytes().all(|b| b.is_ascii_lowercase())
        && parts.all(|part| {
            (2..=8).contains(&part.len()) && part.bytes().all(|b| b.is_ascii_alphanumeric())
        })
}

/// An article's id, or the id of a part of a page: words of lowercase letters and digits joined
/// by single hyphens, as Help's tree names them.
fn is_name(name: &str) -> bool {
    name.split('-').all(|word| {
        !word.is_empty()
            && word
                .bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
    })
}

/// Whether the Help window may load `url`: one of Help's pages, at the app's own address, where
/// the window first opened, `first`.
fn stays_in_help(url: &Url, first: &Url) -> bool {
    let page = match url.fragment() {
        Some(part) => format!("{}#{part}", url.path()),
        None => url.path().to_owned(),
    };
    url.origin() == first.origin() && url.query().is_none() && HelpPath::parse(&page).is_ok()
}

/// What opening Help needs of the app's windows, so the rule that there is only ever one Help
/// window is tested without a real one.
pub trait Windows {
    type Help: HelpWindow;
    /// Help's window, when one is open.
    fn help(&self) -> Option<Self::Help>;
    /// Opens Help's window at `url`, in front.
    fn open_help(&self, url: &Url) -> Result<(), String>;
}

pub trait HelpWindow {
    /// Loads `url` in the window.
    fn go_to(&self, url: &Url) -> Result<(), String>;
    /// Unminimises the window, shows it and focuses it.
    fn bring_forward(&self) -> Result<(), String>;
}

/// Opens Help at `path`, at the address of the tester's page, `tester`: in Help's window, which
/// is opened if none is, and otherwise taken to the page and brought to the front, restored if it
/// was minimised.
pub fn open(windows: &impl Windows, tester: &Url, path: &str) -> Result<(), String> {
    let path = HelpPath::parse(path)?;
    let url = tester.join(path.as_str()).map_err(|e| e.to_string())?;
    match windows.help() {
        Some(help) => {
            help.go_to(&url)?;
            help.bring_forward()
        }
        None => windows.open_help(&url),
    }
}

/// The app's own windows.
struct AppWindows<'a>(&'a AppHandle);

impl Windows for AppWindows<'_> {
    type Help = WebviewWindow;

    fn help(&self) -> Option<WebviewWindow> {
        self.0.get_webview_window(HELP)
    }

    fn open_help(&self, url: &Url) -> Result<(), String> {
        let first = url.clone();
        WebviewWindowBuilder::new(self.0, HELP, WebviewUrl::External(url.clone()))
            // Titled as its page is, in the page's language, since each of Help's pages has a
            // title of its own from its messages; the app's name until the first page has come.
            .title(&self.0.package_info().name)
            .on_document_title_changed(|window, title| {
                if let Err(e) = window.set_title(&title) {
                    log::warn!("could not title Help's window: {e}");
                }
            })
            .inner_size(960.0, 800.0)
            .min_inner_size(400.0, 320.0)
            .decorations(false)
            .initialization_script(MARK)
            .on_navigation(move |to| stays_in_help(to, &first))
            .build()
            .map(|help| crate::window::no_browser_shortcuts(&help))
            .map_err(|e| e.to_string())
    }
}

impl HelpWindow for WebviewWindow {
    fn go_to(&self, url: &Url) -> Result<(), String> {
        self.navigate(url.clone()).map_err(|e| e.to_string())
    }

    fn bring_forward(&self) -> Result<(), String> {
        bring_forward(self)
    }
}

fn bring_forward(window: &WebviewWindow) -> Result<(), String> {
    window
        .unminimize()
        .and_then(|()| window.show())
        .and_then(|()| window.set_focus())
        .map_err(|e| e.to_string())
}

/// One opening at a time, so two links pressed together never open two windows.
static OPENING: Mutex<()> = Mutex::new(());

/// Opens Help at one of its pages, `path`, in its own window. Only the tester's window may invoke
/// it. Async, so that Tauri runs it off the main thread: on Windows, building a window from a
/// synchronous command deadlocks (tauri-apps/wry#583).
#[tauri::command]
pub async fn help_open(app: AppHandle, webview: Webview, path: String) -> Result<(), String> {
    let tester = webview.url().map_err(|e| e.to_string())?;
    let _one = OPENING.lock().unwrap_or_else(PoisonError::into_inner);
    open(&AppWindows(&app), &tester, &path)
}

/// Brings the tester's window to the front, restored if it was minimised: Help's way back to it,
/// since loading the tester in Help's window would start no source there and show no pad.
#[tauri::command]
pub fn tester_show(app: AppHandle) -> Result<(), String> {
    let tester = app
        .get_webview_window(MAIN)
        .ok_or("the tester's window is closed")?;
    bring_forward(&tester)
}

/// Closes Help's window, as the tester's closes, so the app exits with it.
pub fn close(app: &AppHandle) {
    if let Some(help) = app.get_webview_window(HELP) {
        if let Err(e) = help.destroy() {
            log::warn!("could not close Help's window: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::rc::Rc;

    #[test]
    fn takes_helps_own_pages() {
        for path in [
            "/help",
            "/help/faq",
            "/help/sticks#drift",
            "/ja/help/games#racing",
            "/pt-BR/help/faq",
            "/help#help-asked",
        ] {
            assert_eq!(HelpPath::parse(path).map(|p| p.0), Ok(path.to_owned()));
        }
    }

    #[test]
    fn refuses_anything_else() {
        for path in [
            "",
            "/",
            "/about",
            "/privacy",
            "/help/../about",
            "/help/",
            "/help/sticks/drift",
            "/help/controllers/dualsense",
            "/help?q=drift",
            "/help/Sticks",
            "/help/sticks#",
            "/help/sticks#drift#rest",
            "/help/sticks drift",
            "/help /sticks",
            "/ja/ja/help",
            "/japanese/help",
            "help",
            "//example.com/help",
            "https://example.com/help",
            "\\help",
        ] {
            assert!(HelpPath::parse(path).is_err(), "{path:?}");
        }
    }

    #[test]
    fn loads_only_helps_pages_at_the_apps_address() {
        let first = Url::parse("http://tauri.localhost/help").unwrap();
        for (url, stays) in [
            ("http://tauri.localhost/help/sticks#drift", true),
            ("http://tauri.localhost/ja/help", true),
            ("http://tauri.localhost/", false),
            ("http://tauri.localhost/privacy", false),
            ("http://tauri.localhost/help?q=drift", false),
            ("https://tauri.localhost/help", false),
            ("http://localhost:5173/help", false),
            ("https://padbench.com/help", false),
        ] {
            assert_eq!(
                stays_in_help(&Url::parse(url).unwrap(), &first),
                stays,
                "{url}"
            );
        }
    }

    /// Stands in for the app's windows, recording what is done to them.
    #[derive(Default)]
    struct Screen {
        /// Each Help window opened, by the address it opened at.
        opened: RefCell<Vec<String>>,
        /// What was done to the open Help window since.
        done: Rc<RefCell<Vec<String>>>,
    }

    struct FakeHelp(Rc<RefCell<Vec<String>>>);

    impl Windows for Screen {
        type Help = FakeHelp;
        fn help(&self) -> Option<FakeHelp> {
            (!self.opened.borrow().is_empty()).then(|| FakeHelp(self.done.clone()))
        }
        fn open_help(&self, url: &Url) -> Result<(), String> {
            self.opened.borrow_mut().push(url.to_string());
            Ok(())
        }
    }

    impl HelpWindow for FakeHelp {
        fn go_to(&self, url: &Url) -> Result<(), String> {
            self.0.borrow_mut().push(format!("go to {url}"));
            Ok(())
        }
        fn bring_forward(&self) -> Result<(), String> {
            self.0.borrow_mut().push("bring forward".into());
            Ok(())
        }
    }

    #[test]
    fn opens_one_window_and_takes_it_to_each_page_after() {
        let screen = Screen::default();
        let tester = Url::parse("http://tauri.localhost/ja").unwrap();
        open(&screen, &tester, "/ja/help").unwrap();
        open(&screen, &tester, "/ja/help/compatibility#features").unwrap();
        assert_eq!(*screen.opened.borrow(), ["http://tauri.localhost/ja/help"]);
        assert_eq!(
            *screen.done.borrow(),
            [
                "go to http://tauri.localhost/ja/help/compatibility#features",
                "bring forward"
            ]
        );
    }

    #[test]
    fn opens_nothing_for_a_page_not_helps() {
        let screen = Screen::default();
        let tester = Url::parse("http://tauri.localhost/").unwrap();
        assert!(open(&screen, &tester, "/").is_err());
        open(&screen, &tester, "/help").unwrap();
        assert!(open(&screen, &tester, "https://example.com/help").is_err());
        assert_eq!(*screen.opened.borrow(), ["http://tauri.localhost/help"]);
        assert!(screen.done.borrow().is_empty());
    }
}
