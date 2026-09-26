//! Splits what the engine writes into lines. The protocol ends every line with one LF and says
//! nothing about CR, so a CR is part of its line and the page sees it unchanged.

use std::io::{self, BufRead, BufReader, Read};

/// The longest engine line the host relays, in bytes before the LF. The engine's longest lines,
/// full-stream batches, are a few kilobytes; a line far past that is a fault, and holding it in
/// memory or pushing it through the web view would only make the fault worse.
pub const MAX_LINE_BYTES: usize = 1024 * 1024;

/// One piece of the engine's output.
#[derive(Debug, PartialEq, Eq)]
pub enum Piece {
    /// A line, without its LF: the only piece the host relays.
    Line(String),
    /// An LF with nothing before it. The engine never writes one, and the page has nothing to
    /// parse in it.
    Empty,
    /// A line longer than the cap, dropped whole; its length in bytes.
    TooLong(usize),
    /// A line that is not UTF-8, dropped; its length in bytes.
    NotUtf8(usize),
    /// Bytes after the last LF when the output ended: a line the engine never finished.
    Unterminated(usize),
}

/// Reads `reader` to its end, handing each piece to `each` as soon as its LF arrives. Memory
/// stays within `max` bytes per line however long a line runs.
pub fn split_lines<R: Read>(reader: R, max: usize, mut each: impl FnMut(Piece)) -> io::Result<()> {
    let mut reader = BufReader::with_capacity(64 * 1024, reader);
    let mut line = Vec::new();
    // Every byte of the current line, counting those dropped once it went over the cap.
    let mut len = 0;
    loop {
        let buffer = match reader.fill_buf() {
            Ok(buffer) => buffer,
            Err(e) if e.kind() == io::ErrorKind::Interrupted => continue,
            Err(e) => return Err(e),
        };
        if buffer.is_empty() {
            if len > 0 {
                each(Piece::Unterminated(len));
            }
            return Ok(());
        }
        let lf = buffer.iter().position(|&b| b == b'\n');
        let chunk = &buffer[..lf.unwrap_or(buffer.len())];
        len += chunk.len();
        if len <= max {
            line.extend_from_slice(chunk);
        } else {
            line.clear();
        }
        let used = lf.map_or(buffer.len(), |i| i + 1);
        reader.consume(used);
        if lf.is_some() {
            let piece = if len > max {
                Piece::TooLong(len)
            } else if len == 0 {
                Piece::Empty
            } else {
                match String::from_utf8(std::mem::take(&mut line)) {
                    Ok(text) => Piece::Line(text),
                    Err(_) => Piece::NotUtf8(len),
                }
            };
            len = 0;
            each(piece);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A reader that hands over at most `step` bytes a call, so lines cross buffer boundaries.
    struct Trickle<'a> {
        bytes: &'a [u8],
        step: usize,
    }

    impl Read for Trickle<'_> {
        fn read(&mut self, out: &mut [u8]) -> io::Result<usize> {
            let n = self.step.min(out.len()).min(self.bytes.len());
            out[..n].copy_from_slice(&self.bytes[..n]);
            self.bytes = &self.bytes[n..];
            Ok(n)
        }
    }

    /// Splits `bytes` read whole, and read one byte and three bytes at a time, and checks that
    /// every way gives the same pieces.
    fn split(bytes: &[u8], max: usize) -> Vec<Piece> {
        let mut runs = [bytes.len().max(1), 1, 3].map(|step| {
            let mut pieces = Vec::new();
            split_lines(Trickle { bytes, step }, max, |piece| pieces.push(piece)).unwrap();
            pieces
        });
        assert_eq!(runs[0], runs[1]);
        assert_eq!(runs[0], runs[2]);
        std::mem::take(&mut runs[0])
    }

    fn line(text: &str) -> Piece {
        Piece::Line(text.to_owned())
    }

    #[test]
    fn hands_over_each_line_without_its_lf() {
        assert_eq!(
            split(b"{\"seq\":0}\n{\"seq\":1}\n", 100),
            [line("{\"seq\":0}"), line("{\"seq\":1}")]
        );
        assert_eq!(split(b"", 100), []);
    }

    #[test]
    fn keeps_a_cr_as_part_of_its_line() {
        assert_eq!(
            split(b"a\r\n\r\nb\rc\n", 100),
            [line("a\r"), line("\r"), line("b\rc")]
        );
    }

    #[test]
    fn marks_empty_lines() {
        assert_eq!(
            split(b"\na\n\n\nb\n", 100),
            [
                Piece::Empty,
                line("a"),
                Piece::Empty,
                Piece::Empty,
                line("b")
            ]
        );
    }

    #[test]
    fn drops_a_final_line_with_no_lf() {
        assert_eq!(split(b"a\nbcd", 100), [line("a"), Piece::Unterminated(3)]);
        assert_eq!(split(b"abcdef", 4), [Piece::Unterminated(6)]);
    }

    #[test]
    fn drops_a_line_that_is_not_utf8_and_keeps_the_next() {
        assert_eq!(
            split(b"a\xff\xfeb\n\xc3\n\xc3\xa9\n", 100),
            [Piece::NotUtf8(4), Piece::NotUtf8(1), line("\u{e9}")]
        );
    }

    #[test]
    fn drops_a_line_over_the_cap_and_keeps_the_next() {
        assert_eq!(
            split(b"abcd\nabcde\nxy\n", 4),
            [line("abcd"), Piece::TooLong(5), line("xy")]
        );
        let long = [vec![b'x'; 200_000], b"\nok\n".to_vec()].concat();
        assert_eq!(split(&long, 1000), [Piece::TooLong(200_000), line("ok")]);
    }
}
