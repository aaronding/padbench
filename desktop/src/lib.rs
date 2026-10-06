mod engine;
mod help;
#[cfg(windows)]
mod job;
mod lines;
mod protocol;
mod relay;
mod window;

use std::str::FromStr;

use serde_json::Value;
use tauri::ipc::{Channel, InvokeBody, JavaScriptChannelId, Request};
use tauri::webview::PageLoadEvent;
use tauri::{AppHandle, Manager, RunEvent, State, Webview, WindowEvent};

use engine::Engine;
use protocol::{HostError, HostEvent, parse_attach_args, parse_send_args};
use relay::Page;

/// The tester's window, whose page reads the engine. It is the only one the capabilities let
/// invoke the engine commands, and `help_open`.
const MAIN: &str = "main";

/// The attached page's two Channels: engine lines on one, the host's own events on the other.
#[derive(Clone)]
struct PageChannels {
    lines: Channel<String>,
    events: Channel<HostEvent>,
}

impl Page for PageChannels {
    fn send_line(&self, line: String) -> bool {
        self.lines.send(line).is_ok()
    }

    fn send_event(&self, event: HostEvent) {
        if let Err(e) = self.events.send(event) {
            log::warn!("could not tell the page the engine ended: {e}");
        }
    }
}

type Host = Engine<PageChannels>;

// Both commands are async so that Tauri runs them on its async runtime rather than on the main
// thread, which owns the window. Each writes one short line and flushes it; the engine reads
// stdin continuously, so the write returns at once, and if the engine has died it fails at once.
// Handing it to a blocking pool would cost more than the write.
//
// Both take the invoke's whole body and read their arguments themselves (see `AttachArgs`), so
// that a missing or mistyped argument is refused with a `HostError`, as the contract says, and
// never with Tauri's own text.

/// Makes the calling page the engine's, and writes `attach`. See ENGINE_ATTACH in the contract.
#[tauri::command]
async fn engine_attach(
    host: State<'_, Host>,
    webview: Webview,
    request: Request<'_>,
) -> Result<(), HostError> {
    let args = parse_attach_args(json_body(&request))?;
    let page = PageChannels {
        lines: channel_on(&args.channel, &webview)?,
        events: channel_on(&args.events, &webview)?,
    };
    host.relay.attach(page, args.req)
}

/// Writes one page command, after parsing it into the closed `PageCommand`. See ENGINE_SEND.
#[tauri::command]
async fn engine_send(host: State<'_, Host>, request: Request<'_>) -> Result<(), HostError> {
    let command = parse_send_args(json_body(&request))?;
    host.relay.send(&command)
}

/// The invoke's arguments, when the page sent them as JSON rather than as bytes.
fn json_body<'a>(request: &'a Request<'_>) -> Option<&'a Value> {
    match request.body() {
        InvokeBody::Json(body) => Some(body),
        InvokeBody::Raw(_) => None,
    }
}

/// The Channel a page passed, from the id string it arrives as. This is what Tauri does for a
/// `Channel` argument, done here so that a bad id is a `HostError` too.
fn channel_on<T>(id: &str, webview: &Webview) -> Result<Channel<T>, HostError> {
    let id = JavaScriptChannelId::from_str(id).map_err(|_| HostError::InvalidCommand)?;
    Ok(id.channel_on(webview.clone()))
}

/// Stops the engine sending to the main window's page. This runs where Tauri reports the event,
/// on the main thread, and it writes there rather than elsewhere: the detach must reach the
/// engine before the next page's attach can.
fn detach(app: &AppHandle) {
    if let Some(host) = app.try_state::<Host>() {
        host.relay.detach();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            app.manage::<Host>(engine::start());
            if let Some(tester) = app.get_webview_window(MAIN) {
                window::no_browser_shortcuts(&tester);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            engine_attach,
            engine_send,
            window::window_control,
            window::window_maximized,
            help::help_open,
            help::tester_show
        ])
        // A page that starts loading (a dev reload, a language switch) is a new page, which
        // knows nothing and attaches again; the old one must stop receiving first.
        .on_page_load(|webview, payload| {
            if webview.label() == MAIN && matches!(payload.event(), PageLoadEvent::Started) {
                detach(webview.app_handle());
            }
        })
        // Help's window goes with the tester's, so the app exits and the engine stops.
        .on_window_event(|window, event| {
            if window.label() == MAIN && matches!(event, WindowEvent::Destroyed) {
                detach(window.app_handle());
                help::close(window.app_handle());
            }
        })
        .build(tauri::generate_context!())
        .expect("error while building the padbench app");

    app.run(|app, event| {
        // Closing stdin tells the engine to exit; the job object ends it if it has not by the
        // time the host is gone.
        if let RunEvent::Exit = event {
            if let Some(host) = app.try_state::<Host>() {
                host.relay.close_stdin();
            }
        }
    });
}
