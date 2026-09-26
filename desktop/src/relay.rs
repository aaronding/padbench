//! The relay between the engine and the page: which page receives the engine's lines, and every
//! line the host writes to the engine's stdin. It knows nothing of Tauri, so its rules are tested
//! with a stand-in page and a byte buffer for stdin.
//!
//! Two locks, always taken in the same order when both are needed: `stdin`, then `page`.
//! Anything that changes the page and writes to the engine holds `stdin` throughout, so the
//! engine reads `attach` and `detach` in the order the pages changed. Delivering a line takes
//! only `page`, and only long enough to copy the page out, so writing to stdin never waits on
//! delivering to a page. The stdout thread takes `stdin` too, but only after a page stopped
//! taking lines and when the engine ends; so nothing may hold `stdin` for longer than one short
//! pipe write, or the engine's output would back up behind it.

use std::io::Write;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use crate::protocol::{HostCommand, HostError, HostEvent, PageCommand, command_line};

/// Where the engine's lines and the host's events go: the attached page's two Channels.
pub trait Page: Clone {
    /// Delivers one engine line, without its LF. False when the page can no longer take it.
    fn send_line(&self, line: String) -> bool;
    /// Delivers one host event.
    fn send_event(&self, event: HostEvent);
}

pub struct Relay<P, W> {
    /// The engine's stdin while it runs; `None` once it has ended, or never started.
    stdin: Mutex<Option<W>>,
    /// The attached page, with a number that tells it apart from the pages before it.
    page: Mutex<Option<(u64, P)>>,
    /// How many pages have attached, which numbers the next.
    attached: AtomicU64,
}

/// A lock whose holder panicked still guards consistent data here: every change under these
/// locks is a single assignment. So a panic elsewhere never takes the relay down with it.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

impl<P: Page, W: Write> Relay<P, W> {
    /// A relay for a running engine, or for none when `stdin` is `None`, which then refuses
    /// every attach and command.
    pub fn new(stdin: Option<W>) -> Self {
        Relay {
            stdin: Mutex::new(stdin),
            page: Mutex::new(None),
            attached: AtomicU64::new(0),
        }
    }

    /// Makes `page` the one the engine's lines go to, replacing any earlier page, then writes
    /// `attach`. The page is installed first so that no line of its snapshot can go elsewhere.
    pub fn attach(&self, page: P, req: u32) -> Result<(), HostError> {
        let mut stdin = lock(&self.stdin);
        if stdin.is_none() {
            return Err(HostError::EngineUnavailable);
        }
        let number = self.attached.fetch_add(1, Ordering::Relaxed) + 1;
        // The earlier page's Channels are dropped only after the lock is released.
        let earlier = lock(&self.page).replace((number, page));
        drop(earlier);
        let written = write(&mut stdin, &HostCommand::Attach { req });
        if written.is_err() {
            self.forget_page(number);
        }
        written
    }

    /// Writes a page's command.
    pub fn send(&self, command: &PageCommand) -> Result<(), HostError> {
        write(&mut lock(&self.stdin), command)
    }

    /// Stops sending to the attached page, because it is navigating or gone. Nothing is written
    /// when no page is attached: the engine is detached already.
    pub fn detach(&self) {
        let mut stdin = lock(&self.stdin);
        let page = lock(&self.page).take();
        if page.is_some() {
            let _ = write(&mut stdin, &HostCommand::Detach { req: None });
        }
    }

    /// Hands one engine line to the attached page. When the page cannot take it, the page is
    /// gone, so the relay detaches it, unless another page has attached in the meantime.
    pub fn forward(&self, line: String) {
        let page = lock(&self.page).clone();
        match page {
            Some((number, page)) => {
                if !page.send_line(line) {
                    log::warn!("the page stopped taking engine lines, so it is detached");
                    let mut stdin = lock(&self.stdin);
                    if self.forget_page(number) {
                        let _ = write(&mut stdin, &HostCommand::Detach { req: None });
                    }
                }
            }
            None => log::info!("engine, with no page attached: {line}"),
        }
    }

    /// The engine has ended: later attaches and commands are refused, and the attached page is
    /// told, and let go. Nothing starts the engine again yet: restarting it with a backoff is
    /// milestone 5's host lifecycle, which also needs a host event that tells the page to attach
    /// again, and the contract does not have one.
    pub fn engine_ended(&self, code: Option<i32>) {
        let stdin = lock(&self.stdin).take();
        drop(stdin);
        let page = lock(&self.page).take();
        if let Some((_, page)) = page {
            page.send_event(HostEvent::EngineExited { code });
        }
    }

    /// Closes the engine's stdin, which is how the engine knows to exit.
    pub fn close_stdin(&self) {
        let stdin = lock(&self.stdin).take();
        drop(stdin);
    }

    /// Lets the page numbered `number` go, if it is still the attached one.
    fn forget_page(&self, number: u64) -> bool {
        let mut page = lock(&self.page);
        if page.as_ref().is_some_and(|(n, _)| *n == number) {
            let gone = page.take();
            drop(page);
            drop(gone);
            true
        } else {
            false
        }
    }
}

/// Writes one command line and flushes it, so it reaches the engine at once. A failed write
/// means the engine's end of the pipe is closed, so stdin is let go and later writes are refused
/// straight away; the stdout thread sees the engine end and tells the page.
fn write<W: Write>(
    stdin: &mut Option<W>,
    command: &impl serde::Serialize,
) -> Result<(), HostError> {
    let Some(pipe) = stdin.as_mut() else {
        return Err(HostError::EngineUnavailable);
    };
    let line = command_line(command);
    match pipe.write_all(line.as_bytes()).and_then(|()| pipe.flush()) {
        Ok(()) => Ok(()),
        Err(e) => {
            log::warn!("could not write to the engine: {e}");
            *stdin = None;
            Err(HostError::EngineUnavailable)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io;
    use std::sync::Arc;

    /// Stands in for the engine's stdin, and can be made to fail like a closed pipe.
    #[derive(Clone, Default)]
    struct Pipe {
        written: Arc<Mutex<Vec<u8>>>,
        closed: Arc<Mutex<bool>>,
    }

    impl Pipe {
        fn text(&self) -> String {
            String::from_utf8(lock(&self.written).clone()).unwrap()
        }
    }

    impl Write for Pipe {
        fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
            if *lock(&self.closed) {
                return Err(io::ErrorKind::BrokenPipe.into());
            }
            lock(&self.written).extend_from_slice(bytes);
            Ok(bytes.len())
        }
        fn flush(&mut self) -> io::Result<()> {
            Ok(())
        }
    }

    /// Stands in for a page's two Channels.
    #[derive(Clone, Default)]
    struct TestPage {
        lines: Arc<Mutex<Vec<String>>>,
        events: Arc<Mutex<Vec<HostEvent>>>,
        gone: Arc<Mutex<bool>>,
    }

    impl Page for TestPage {
        fn send_line(&self, line: String) -> bool {
            if *lock(&self.gone) {
                return false;
            }
            lock(&self.lines).push(line);
            true
        }
        fn send_event(&self, event: HostEvent) {
            lock(&self.events).push(event);
        }
    }

    fn relay() -> (Relay<TestPage, Pipe>, Pipe) {
        let pipe = Pipe::default();
        (Relay::new(Some(pipe.clone())), pipe)
    }

    #[test]
    fn attaches_a_page_and_relays_to_it() {
        let (relay, pipe) = relay();
        let page = TestPage::default();
        relay.attach(page.clone(), 7).unwrap();
        relay.forward("{\"seq\":0}".into());
        relay.send(&PageCommand::Clock { req: 8 }).unwrap();
        assert_eq!(
            pipe.text(),
            "{\"type\":\"attach\",\"req\":7}\n{\"type\":\"clock\",\"req\":8}\n"
        );
        assert_eq!(*lock(&page.lines), ["{\"seq\":0}"]);
    }

    #[test]
    fn a_new_page_takes_the_lines_from_the_old_one() {
        let (relay, _) = relay();
        let (old, new) = (TestPage::default(), TestPage::default());
        relay.attach(old.clone(), 1).unwrap();
        relay.attach(new.clone(), 2).unwrap();
        relay.forward("x".into());
        assert!(lock(&old.lines).is_empty());
        assert_eq!(*lock(&new.lines), ["x"]);
    }

    #[test]
    fn detaches_only_an_attached_page() {
        let (relay, pipe) = relay();
        relay.detach();
        assert_eq!(pipe.text(), "");
        let page = TestPage::default();
        relay.attach(page.clone(), 1).unwrap();
        relay.detach();
        relay.detach();
        relay.forward("x".into());
        assert_eq!(
            pipe.text(),
            "{\"type\":\"attach\",\"req\":1}\n{\"type\":\"detach\"}\n"
        );
        assert!(lock(&page.lines).is_empty());
    }

    #[test]
    fn detaches_a_page_that_stops_taking_lines() {
        let (relay, pipe) = relay();
        let page = TestPage::default();
        relay.attach(page.clone(), 1).unwrap();
        *lock(&page.gone) = true;
        relay.forward("x".into());
        relay.forward("y".into());
        assert_eq!(
            pipe.text(),
            "{\"type\":\"attach\",\"req\":1}\n{\"type\":\"detach\"}\n"
        );
    }

    #[test]
    fn tells_the_page_when_the_engine_ends_and_refuses_what_follows() {
        let (relay, _) = relay();
        let page = TestPage::default();
        relay.attach(page.clone(), 1).unwrap();
        relay.engine_ended(Some(3));
        assert_eq!(
            *lock(&page.events),
            [HostEvent::EngineExited { code: Some(3) }]
        );
        let again = TestPage::default();
        assert_eq!(relay.attach(again, 2), Err(HostError::EngineUnavailable));
        assert_eq!(
            relay.send(&PageCommand::Clock { req: 3 }),
            Err(HostError::EngineUnavailable)
        );
    }

    #[test]
    fn refuses_everything_without_an_engine() {
        let relay = Relay::<TestPage, Pipe>::new(None);
        assert_eq!(
            relay.attach(TestPage::default(), 1),
            Err(HostError::EngineUnavailable)
        );
        assert_eq!(
            relay.send(&PageCommand::Clock { req: 1 }),
            Err(HostError::EngineUnavailable)
        );
    }

    #[test]
    fn a_failed_write_lets_the_page_and_the_engine_go() {
        let (relay, pipe) = relay();
        *lock(&pipe.closed) = true;
        let page = TestPage::default();
        assert_eq!(
            relay.attach(page.clone(), 1),
            Err(HostError::EngineUnavailable)
        );
        relay.forward("x".into());
        assert!(lock(&page.lines).is_empty());
        *lock(&pipe.closed) = false;
        assert_eq!(
            relay.send(&PageCommand::Clock { req: 2 }),
            Err(HostError::EngineUnavailable)
        );
    }

    #[test]
    fn closing_stdin_refuses_later_writes() {
        let (relay, _) = relay();
        relay.close_stdin();
        assert_eq!(
            relay.attach(TestPage::default(), 1),
            Err(HostError::EngineUnavailable)
        );
    }
}
