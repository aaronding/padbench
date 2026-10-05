//! The host's side of the engine protocol: the commands a page may send, the ones only the host
//! writes, and what the host tells the page itself. `web/src/lib/input/contract.ts` defines them
//! all; these types follow it, and `shared/protocol/` pins both against the same sample lines.

use std::fmt;

use serde::de::{self, MapAccess, Visitor};
use serde::ser::SerializeMap;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;

/// What a page may send through `engine_send`. The enum is closed on purpose: the host writes a
/// line it serialized from one of these, never the page's own text, so a page can reach the
/// engine only with commands the contract lists. `deny_unknown_fields` refuses anything extra,
/// since a field the host dropped silently would reach the engine as a different command.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum PageCommand {
    Clock {
        req: u32,
    },
    Stream {
        req: u32,
        id: u64,
        stream: StreamMode,
    },
    /// Keyboard capture on with a map, a new map, or off with none.
    Keyboard {
        req: u32,
        keys: KeyMap,
    },
    /// A device's two motors for a while: `strong` the low-frequency one, `weak` the
    /// high-frequency one, all 0 to stop; and on a pad with trigger motors, its triggers' too,
    /// each absent as 0.
    Rumble {
        req: u32,
        id: u64,
        strong: u16,
        weak: u16,
        #[serde(
            rename = "leftTrigger",
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        left_trigger: Option<u16>,
        #[serde(
            rename = "rightTrigger",
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        right_trigger: Option<u16>,
        #[serde(rename = "durationUs")]
        duration_us: DurationUs,
    },
    /// A device's light bar, red, green and blue, its player lights, a bit each from the left,
    /// with those that flash the same way, its Home ring, a brightness, or several; at least one,
    /// and `flashing` only beside `players`, sharing no light with them, which
    /// `parse_page_command` checks.
    Light {
        req: u32,
        id: u64,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        light: Option<[u8; 3]>,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        players: Option<Players>,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        flashing: Option<Players>,
        #[serde(
            default,
            deserialize_with = "present",
            skip_serializing_if = "Option::is_none"
        )]
        home: Option<Home>,
    },
    /// The effect on a device's left trigger, its right, or both.
    Trigger {
        req: u32,
        id: u64,
        side: TriggerSide,
        effect: TriggerEffect,
    },
    /// One frequency on a device's left actuator, its right, or both, for a while, the side not
    /// named resting; an amplitude of 0 stops it.
    Tone {
        req: u32,
        id: u64,
        side: ToneSide,
        hz: ToneHz,
        amplitude: Amplitude,
        #[serde(rename = "durationUs")]
        duration_us: DurationUs,
    },
}

/// Reads an optional member that is there, refusing `null`: the protocol leaves an absent member
/// out, so a `null` is a mistake, as the engine takes it.
fn present<'de, D: Deserializer<'de>, T: Deserialize<'de>>(
    deserializer: D,
) -> Result<Option<T>, D::Error> {
    T::deserialize(deserializer).map(Some)
}

/// The player lights a light command sets, or those it flashes, a bit each from the left. Read
/// only from 0 to 31, as the engine accepts, for the five a DualSense has.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Players(u8);

impl<'de> Deserialize<'de> for Players {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let players = u8::deserialize(deserializer)?;
        if players <= 31 {
            Ok(Players(players))
        } else {
            Err(de::Error::custom("not player lights: from 0 to 31"))
        }
    }
}

/// The Home ring's brightness a light command sets, from 0, out, to 15, as the engine accepts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Home(u8);

impl<'de> Deserialize<'de> for Home {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let home = u8::deserialize(deserializer)?;
        if home <= 15 {
            Ok(Home(home))
        } else {
            Err(de::Error::custom(
                "not a Home ring's brightness: from 0 to 15",
            ))
        }
    }
}

/// Which actuators a tone command plays on.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ToneSide {
    Left,
    Right,
    Both,
}

/// The lowest and highest frequencies a tone may have, in hertz.
pub const LOWEST_TONE_HZ: u16 = 41;
pub const HIGHEST_TONE_HZ: u16 = 1253;

/// A tone's frequency, a whole number of hertz. Read only from `LOWEST_TONE_HZ` to
/// `HIGHEST_TONE_HZ`, as the engine accepts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct ToneHz(u16);

impl<'de> Deserialize<'de> for ToneHz {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let hz = u16::deserialize(deserializer)?;
        if (LOWEST_TONE_HZ..=HIGHEST_TONE_HZ).contains(&hz) {
            Ok(ToneHz(hz))
        } else {
            Err(de::Error::custom(
                "not a tone's frequency: from 41 to 1253 Hz",
            ))
        }
    }
}

/// The most a tone's amplitude may be: thousandths of the most the actuators play safely.
pub const MOST_TONE_AMPLITUDE: u16 = 1000;

/// A tone's amplitude. Read only from 0 to `MOST_TONE_AMPLITUDE`, as the engine accepts.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Amplitude(u16);

impl<'de> Deserialize<'de> for Amplitude {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let amplitude = u16::deserialize(deserializer)?;
        if amplitude <= MOST_TONE_AMPLITUDE {
            Ok(Amplitude(amplitude))
        } else {
            Err(de::Error::custom("not a tone's amplitude: from 0 to 1000"))
        }
    }
}

/// Which adaptive trigger a trigger command sets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TriggerSide {
    Left,
    Right,
    Both,
}

/// A trigger effect's eleven bytes, as the pad takes them, in lowercase hexadecimal. Read only
/// so, as the engine accepts.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TriggerEffect(String);

impl<'de> Deserialize<'de> for TriggerEffect {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let effect = String::deserialize(deserializer)?;
        if effect.len() == 22
            && effect
                .bytes()
                .all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f'))
        {
            Ok(TriggerEffect(effect))
        } else {
            Err(de::Error::custom(
                "not a trigger effect: eleven bytes in lowercase hexadecimal",
            ))
        }
    }
}

/// The longest rumble the engine accepts, in microseconds, which is a tone's longest too.
pub const MAX_RUMBLE_US: u32 = 5_000_000;

/// How long a rumble or a tone runs, in microseconds. Read only from 1 to `MAX_RUMBLE_US`, as the
/// engine accepts, so the host never writes a rumble or a tone the engine would refuse.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct DurationUs(u32);

impl<'de> Deserialize<'de> for DurationUs {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let us = u32::deserialize(deserializer)?;
        if (1..=MAX_RUMBLE_US).contains(&us) {
            Ok(DurationUs(us))
        } else {
            Err(de::Error::custom(
                "not a rumble's duration: from 1 to 5000000 microseconds",
            ))
        }
    }
}

/// The keys a keyboard map may use: the contract's `KEY_CODES`.
pub const KEY_CODES: [&str; 98] = [
    "KeyA",
    "KeyB",
    "KeyC",
    "KeyD",
    "KeyE",
    "KeyF",
    "KeyG",
    "KeyH",
    "KeyI",
    "KeyJ",
    "KeyK",
    "KeyL",
    "KeyM",
    "KeyN",
    "KeyO",
    "KeyP",
    "KeyQ",
    "KeyR",
    "KeyS",
    "KeyT",
    "KeyU",
    "KeyV",
    "KeyW",
    "KeyX",
    "KeyY",
    "KeyZ",
    "Digit0",
    "Digit1",
    "Digit2",
    "Digit3",
    "Digit4",
    "Digit5",
    "Digit6",
    "Digit7",
    "Digit8",
    "Digit9",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Backslash",
    "Semicolon",
    "Quote",
    "Backquote",
    "Comma",
    "Period",
    "Slash",
    "IntlBackslash",
    "IntlRo",
    "IntlYen",
    "Space",
    "Enter",
    "Tab",
    "Backspace",
    "ShiftLeft",
    "ShiftRight",
    "ControlLeft",
    "ControlRight",
    "AltLeft",
    "AltRight",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Insert",
    "Delete",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "F1",
    "F2",
    "F3",
    "F4",
    "F5",
    "F6",
    "F7",
    "F8",
    "F9",
    "F10",
    "F11",
    "F12",
    "Numpad0",
    "Numpad1",
    "Numpad2",
    "Numpad3",
    "Numpad4",
    "Numpad5",
    "Numpad6",
    "Numpad7",
    "Numpad8",
    "Numpad9",
    "NumpadDecimal",
    "NumpadAdd",
    "NumpadSubtract",
    "NumpadMultiply",
    "NumpadDivide",
    "NumpadEnter",
];

/// The controls a key can stand for: the contract's `KEYBOARD_CONTROLS`.
pub const KEYBOARD_CONTROLS: [&str; 18] = [
    "dpad_up",
    "dpad_down",
    "dpad_left",
    "dpad_right",
    "south",
    "east",
    "west",
    "north",
    "left_shoulder",
    "right_shoulder",
    "left_trigger",
    "right_trigger",
    "back",
    "start",
    "left_stick",
    "right_stick",
    "guide",
    "misc1",
];

/// A keyboard command's `keys`: each control to its key, in `KEYBOARD_CONTROLS` order. Read
/// only when every control and key is on the contract's lists, no control is named twice and no
/// key is used twice, so the host never writes a key the engine would refuse.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyMap(pub Vec<(&'static str, &'static str)>);

impl Serialize for KeyMap {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut map = serializer.serialize_map(Some(self.0.len()))?;
        for (control, key) in &self.0 {
            map.serialize_entry(control, key)?;
        }
        map.end()
    }
}

impl<'de> Deserialize<'de> for KeyMap {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct KeysVisitor;

        impl<'de> Visitor<'de> for KeysVisitor {
            type Value = KeyMap;

            fn expecting(&self, formatter: &mut fmt::Formatter) -> fmt::Result {
                formatter.write_str("an object from control ids to key codes")
            }

            fn visit_map<A: MapAccess<'de>>(self, mut access: A) -> Result<KeyMap, A::Error> {
                let mut entries: Vec<(&'static str, &'static str)> = Vec::new();
                while let Some((control, key)) = access.next_entry::<String, String>()? {
                    let control = KEYBOARD_CONTROLS
                        .iter()
                        .find(|c| **c == control)
                        .ok_or_else(|| de::Error::custom("not a control a key can stand for"))?;
                    let key = KEY_CODES
                        .iter()
                        .find(|k| **k == key)
                        .ok_or_else(|| de::Error::custom("not a key a map can use"))?;
                    if entries.iter().any(|(c, k)| c == control || k == key) {
                        return Err(de::Error::custom("a control or key named twice"));
                    }
                    entries.push((control, key));
                }
                entries.sort_by_key(|(control, _)| {
                    KEYBOARD_CONTROLS.iter().position(|c| c == control)
                });
                Ok(KeyMap(entries))
            }
        }

        deserializer.deserialize_map(KeysVisitor)
    }
}

/// A device's stream: every axis row, or the engine's thinned ones.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StreamMode {
    Thinned,
    Full,
}

/// What only the host writes: a page never chooses when the engine starts or stops sending to it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum HostCommand {
    Attach {
        req: u32,
    },
    Detach {
        // Omitted rather than null: the protocol never writes null for an absent field.
        #[serde(skip_serializing_if = "Option::is_none")]
        req: Option<u32>,
    },
}

/// What the host itself tells the page, on the page's events Channel.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum HostEvent {
    /// The engine's process ended, with its exit code when it had one.
    EngineExited {
        #[serde(skip_serializing_if = "Option::is_none")]
        code: Option<i32>,
    },
}

/// Why the host refused an invoke. It reaches the page as the bare string the contract's
/// `HostError` names.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum HostError {
    EngineUnavailable,
    InvalidCommand,
}

/// Reads a page's command. Only an object can be one: serde would otherwise take a sequence such
/// as `["clock", 1]` for an internally tagged enum, a form the protocol does not have. A light
/// command that sets neither the light bar, the player lights nor the Home ring, or flashes
/// player lights without its players or among them, is refused here, as the engine refuses it.
pub fn parse_page_command(value: Value) -> Result<PageCommand, HostError> {
    if !value.is_object() {
        return Err(HostError::InvalidCommand);
    }
    match PageCommand::deserialize(value) {
        Ok(PageCommand::Light {
            light: None,
            players: None,
            home: None,
            ..
        })
        | Err(_) => Err(HostError::InvalidCommand),
        Ok(PageCommand::Light {
            players,
            flashing: Some(flashing),
            ..
        }) if players.is_none_or(|players| (players.0 & flashing.0) != 0) => {
            Err(HostError::InvalidCommand)
        }
        Ok(command) => Ok(command),
    }
}

/// `engine_attach`'s arguments, read by the host rather than by Tauri. Tauri refuses a missing or
/// mistyped argument itself, with its own English text, before the command runs; the contract
/// promises the page a `HostError` for every refusal, so the command takes the invoke's whole
/// body and this reads it. The Channels arrive as the id strings Tauri's `Channel` writes.
/// Members the host does not read are let through, as Tauri would: they reach nothing.
#[derive(Debug, PartialEq, Eq, Deserialize)]
pub struct AttachArgs {
    pub channel: String,
    pub events: String,
    pub req: u32,
}

/// Reads `engine_attach`'s arguments from the invoke's body, which is `None` when the page
/// invoked with bytes rather than JSON.
pub fn parse_attach_args(body: Option<&Value>) -> Result<AttachArgs, HostError> {
    let body = body.ok_or(HostError::InvalidCommand)?;
    AttachArgs::deserialize(body).map_err(|_| HostError::InvalidCommand)
}

/// Reads `engine_send`'s one argument from the invoke's body, for the same reason as
/// `parse_attach_args`, then parses it as a page command.
pub fn parse_send_args(body: Option<&Value>) -> Result<PageCommand, HostError> {
    let command = body
        .and_then(|body| body.get("command"))
        .ok_or(HostError::InvalidCommand)?;
    parse_page_command(command.clone())
}

/// One command as the engine reads it: compact JSON and a single LF.
pub fn command_line<T: Serialize>(command: &T) -> String {
    // These types hold only strings and integers, so serializing them cannot fail.
    let mut line = serde_json::to_string(command).expect("a command always serializes");
    line.push('\n');
    line
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::path::{Path, PathBuf};

    /// The shared samples, read in place so the host is tested against the same bytes as the
    /// engine and the UI.
    fn samples(folder: &str) -> Vec<(String, Vec<String>)> {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../shared/protocol")
            .join(folder);
        let mut paths: Vec<PathBuf> = fs::read_dir(&dir)
            .unwrap_or_else(|e| panic!("cannot read {}: {e}", dir.display()))
            .map(|entry| entry.unwrap().path())
            .filter(|path| path.extension().is_some_and(|ext| ext == "jsonl"))
            .collect();
        paths.sort();
        paths
            .into_iter()
            .map(|path| {
                let name = path.file_name().unwrap().to_string_lossy().into_owned();
                let text = fs::read_to_string(&path).unwrap();
                // Every file ends with a newline, and every line before it is one line of the
                // protocol, an empty one included.
                let body = text
                    .strip_suffix('\n')
                    .unwrap_or_else(|| panic!("{name} does not end with a newline"));
                let lines = body.split('\n').map(str::to_owned).collect();
                (name, lines)
            })
            .collect()
    }

    /// `engine_send`'s parse path, for a raw line. A page hands the host a parsed value, so a
    /// line that is not JSON can never reach it; but a page could build a value that serde reads
    /// differently from the line, so the line also goes through serde directly, which unlike
    /// `Value` refuses a member named twice instead of keeping the last.
    fn parse_line(line: &str) -> Result<PageCommand, HostError> {
        let value: Value = serde_json::from_str(line).map_err(|_| HostError::InvalidCommand)?;
        let command = parse_page_command(value)?;
        let direct: PageCommand =
            serde_json::from_str(line).map_err(|_| HostError::InvalidCommand)?;
        assert_eq!(command, direct, "the two ways of reading {line} disagree");
        Ok(command)
    }

    #[test]
    fn reads_page_commands_and_writes_host_commands_as_the_samples_do() {
        let mut seen = [0; 9];
        let mut controls = std::collections::BTreeSet::new();
        let mut keys_seen = std::collections::BTreeSet::new();
        for (name, lines) in samples("commands") {
            for line in lines {
                let value: Value = serde_json::from_str(&line)
                    .unwrap_or_else(|e| panic!("{name}: {line} is not JSON: {e}"));
                let req = value
                    .get("req")
                    .map(|req| u32::try_from(req.as_u64().unwrap()).unwrap());
                match value["type"].as_str() {
                    Some("clock") => {
                        seen[0] += 1;
                        let command = parse_line(&line)
                            .unwrap_or_else(|e| panic!("{name}: refused {line}: {e:?}"));
                        assert_eq!(command, PageCommand::Clock { req: req.unwrap() });
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                    }
                    Some("keyboard") => {
                        seen[4] += 1;
                        let command = parse_line(&line)
                            .unwrap_or_else(|e| panic!("{name}: refused {line}: {e:?}"));
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                        if let PageCommand::Keyboard { keys, .. } = command {
                            for (control, key) in keys.0 {
                                controls.insert(control);
                                keys_seen.insert(key);
                            }
                        }
                    }
                    Some("stream") => {
                        seen[3] += 1;
                        let command = parse_line(&line)
                            .unwrap_or_else(|e| panic!("{name}: refused {line}: {e:?}"));
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                    }
                    Some("rumble") => {
                        seen[5] += 1;
                        let command = parse_line(&line)
                            .unwrap_or_else(|e| panic!("{name}: refused {line}: {e:?}"));
                        assert!(
                            matches!(command, PageCommand::Rumble { .. }),
                            "{name}: {line}"
                        );
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                    }
                    Some(kind @ ("light" | "trigger" | "tone")) => {
                        seen[match kind {
                            "light" => 6,
                            "trigger" => 7,
                            _ => 8,
                        }] += 1;
                        let command = parse_line(&line)
                            .unwrap_or_else(|e| panic!("{name}: refused {line}: {e:?}"));
                        assert!(
                            matches!(
                                (kind, &command),
                                ("light", PageCommand::Light { .. })
                                    | ("trigger", PageCommand::Trigger { .. })
                                    | ("tone", PageCommand::Tone { .. })
                            ),
                            "{name}: {line}"
                        );
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                    }
                    Some(kind @ ("attach" | "detach")) => {
                        assert_eq!(
                            parse_line(&line),
                            Err(HostError::InvalidCommand),
                            "{name}: a page could send {line}"
                        );
                        let command = if kind == "attach" {
                            seen[1] += 1;
                            HostCommand::Attach { req: req.unwrap() }
                        } else {
                            seen[2] += 1;
                            HostCommand::Detach { req }
                        };
                        let written: Value = serde_json::from_str(&command_line(&command)).unwrap();
                        assert_eq!(written, value, "{name}: {line}");
                    }
                    _ => panic!("{name}: {line} is a command this test does not know"),
                }
            }
        }
        assert!(
            seen.iter().all(|&n| n > 0),
            "clock, attach, detach, stream, keyboard, rumble, light, trigger, tone: {seen:?}"
        );
        // The keyboard commands name exactly the contract's controls and keys, so a key added on
        // one side only fails.
        assert_eq!(controls, KEYBOARD_CONTROLS.into_iter().collect());
        assert_eq!(keys_seen, KEY_CODES.into_iter().collect());
    }

    #[test]
    fn refuses_every_invalid_command_a_page_could_send() {
        // Blank and over-long lines never reach engine_send: an invoke carries a value, and the
        // engine alone caps line length.
        const ENGINE_ONLY: [&str; 3] = ["blank.jsonl", "over-limit.jsonl", "far-over-limit.jsonl"];
        let files = samples("invalid/commands");
        assert!(files.len() > ENGINE_ONLY.len());
        for (name, lines) in files {
            if ENGINE_ONLY.contains(&name.as_str()) {
                continue;
            }
            for line in lines {
                assert_eq!(
                    parse_line(&line),
                    Err(HostError::InvalidCommand),
                    "{name}: accepted {line}"
                );
            }
        }
    }

    #[test]
    fn refuses_what_is_not_exactly_a_clock() {
        let refused = [
            r#"{"type":"clock","req":1,"verbose":true}"#,
            r#"{"type":"clock","req":1.0}"#,
            r#"{"type":"clock","req":null}"#,
            r#"["clock",1]"#,
            r#""clock""#,
            "null",
            "{}",
        ];
        for line in refused {
            let value: Value = serde_json::from_str(line).unwrap();
            assert_eq!(
                parse_page_command(value),
                Err(HostError::InvalidCommand),
                "{line}"
            );
        }
    }

    #[test]
    fn reads_a_rumble_only_within_its_bounds() {
        use serde_json::json;

        let rumble = |strong: &Value, weak: &Value, duration: &Value| {
            parse_page_command(json!({
                "type": "rumble",
                "req": 1,
                "id": 3,
                "strong": strong,
                "weak": weak,
                "durationUs": duration,
            }))
        };
        assert_eq!(
            rumble(&json!(65535), &json!(0), &json!(MAX_RUMBLE_US)),
            Ok(PageCommand::Rumble {
                req: 1,
                id: 3,
                strong: 65535,
                weak: 0,
                left_trigger: None,
                right_trigger: None,
                duration_us: DurationUs(MAX_RUMBLE_US),
            })
        );
        assert_eq!(
            rumble(&json!(0), &json!(65535), &json!(1)),
            Ok(PageCommand::Rumble {
                req: 1,
                id: 3,
                strong: 0,
                weak: 65535,
                left_trigger: None,
                right_trigger: None,
                duration_us: DurationUs(1),
            })
        );
        let refused = [
            (json!(65536), json!(0), json!(1)),
            (json!(-1), json!(0), json!(1)),
            (json!(0), json!(0.5), json!(1)),
            (json!(0), json!("1"), json!(1)),
            (json!(0), json!(0), json!(0)),
            (json!(0), json!(0), json!(MAX_RUMBLE_US + 1)),
            (json!(0), json!(0), json!(-1)),
            (json!(0), json!(0), json!(1.0)),
            (json!(0), json!(0), json!("1")),
            (json!(0), json!(0), Value::Null),
            (json!(0), json!(0), json!(4_294_967_296u64)),
        ];
        for (strong, weak, duration) in refused {
            assert_eq!(
                rumble(&strong, &weak, &duration),
                Err(HostError::InvalidCommand),
                "{strong} {weak} {duration}"
            );
        }
    }

    #[test]
    fn reads_a_rumbles_trigger_motors_only_within_their_bounds() {
        use serde_json::json;

        let rumble = |left: Option<Value>, right: Option<Value>| {
            let mut command = json!({
                "type": "rumble",
                "req": 1,
                "id": 3,
                "strong": 0,
                "weak": 0,
                "durationUs": 1,
            });
            if let Some(left) = left {
                command["leftTrigger"] = left;
            }
            if let Some(right) = right {
                command["rightTrigger"] = right;
            }
            parse_page_command(command)
        };
        let read = |left: Option<u16>, right: Option<u16>| {
            Ok(PageCommand::Rumble {
                req: 1,
                id: 3,
                strong: 0,
                weak: 0,
                left_trigger: left,
                right_trigger: right,
                duration_us: DurationUs(1),
            })
        };
        assert_eq!(rumble(Some(json!(65535)), None), read(Some(65535), None));
        assert_eq!(rumble(None, Some(json!(0))), read(None, Some(0)));
        assert_eq!(
            rumble(Some(json!(1)), Some(json!(2))),
            read(Some(1), Some(2))
        );
        let refused = [
            (Some(json!(65536)), None),
            (None, Some(json!(-1))),
            (Some(json!(0.5)), None),
            (Some(json!("1")), None),
            (Some(Value::Null), None),
            (None, Some(Value::Null)),
        ];
        for (left, right) in refused {
            assert_eq!(
                rumble(left.clone(), right.clone()),
                Err(HostError::InvalidCommand),
                "{left:?} {right:?}"
            );
        }
    }

    #[test]
    fn reads_a_tone_only_within_its_bounds() {
        use serde_json::json;

        let tone = |side: &Value, hz: &Value, amplitude: &Value| {
            parse_page_command(json!({
                "type": "tone",
                "req": 1,
                "id": 2,
                "side": side,
                "hz": hz,
                "amplitude": amplitude,
                "durationUs": 1,
            }))
        };
        assert_eq!(
            tone(&json!("both"), &json!(LOWEST_TONE_HZ), &json!(0)),
            Ok(PageCommand::Tone {
                req: 1,
                id: 2,
                side: ToneSide::Both,
                hz: ToneHz(LOWEST_TONE_HZ),
                amplitude: Amplitude(0),
                duration_us: DurationUs(1),
            })
        );
        assert_eq!(
            tone(
                &json!("right"),
                &json!(HIGHEST_TONE_HZ),
                &json!(MOST_TONE_AMPLITUDE)
            ),
            Ok(PageCommand::Tone {
                req: 1,
                id: 2,
                side: ToneSide::Right,
                hz: ToneHz(HIGHEST_TONE_HZ),
                amplitude: Amplitude(MOST_TONE_AMPLITUDE),
                duration_us: DurationUs(1),
            })
        );
        let refused = [
            (json!("left"), json!(LOWEST_TONE_HZ - 1), json!(0)),
            (json!("left"), json!(HIGHEST_TONE_HZ + 1), json!(0)),
            (json!("left"), json!(160.0), json!(0)),
            (json!("left"), json!("160"), json!(0)),
            (json!("left"), Value::Null, json!(0)),
            (json!("left"), json!(160), json!(MOST_TONE_AMPLITUDE + 1)),
            (json!("left"), json!(160), json!(-1)),
            (json!("left"), json!(160), json!(0.5)),
            (json!("middle"), json!(160), json!(0)),
            (json!("Left"), json!(160), json!(0)),
        ];
        for (side, hz, amplitude) in refused {
            assert_eq!(
                tone(&side, &hz, &amplitude),
                Err(HostError::InvalidCommand),
                "{side} {hz} {amplitude}"
            );
        }
    }

    #[test]
    fn reads_flashing_player_lights_and_the_home_ring_only_as_the_engine_does() {
        use serde_json::json;

        let light = |members: Value| {
            let mut command = json!({"type": "light", "req": 1, "id": 2});
            for (key, value) in members.as_object().unwrap() {
                command[key] = value.clone();
            }
            parse_page_command(command)
        };
        assert_eq!(
            light(json!({"players": 3, "flashing": 12, "home": 15})),
            Ok(PageCommand::Light {
                req: 1,
                id: 2,
                light: None,
                players: Some(Players(3)),
                flashing: Some(Players(12)),
                home: Some(Home(15)),
            })
        );
        assert_eq!(
            light(json!({"home": 0})),
            Ok(PageCommand::Light {
                req: 1,
                id: 2,
                light: None,
                players: None,
                flashing: None,
                home: Some(Home(0)),
            })
        );
        for members in [
            json!({"home": 16}),
            json!({"home": -1}),
            json!({"home": null}),
            json!({"home": 8, "flashing": 1}),
            json!({"light": [1, 2, 3], "flashing": 1}),
            json!({"players": 3, "flashing": 1}),
            json!({"players": 0, "flashing": 32}),
            json!({"players": 1, "flashing": null}),
            json!({"flashing": 0}),
        ] {
            assert_eq!(
                light(members.clone()),
                Err(HostError::InvalidCommand),
                "{members}"
            );
        }
    }

    #[test]
    fn refuses_invoke_arguments_that_are_missing_or_mistyped() {
        use serde_json::json;

        let attach = |body: &Value| parse_attach_args(Some(body));
        let good = json!({"channel": "__CHANNEL__:1", "events": "__CHANNEL__:2", "req": 7});
        assert_eq!(
            attach(&good),
            Ok(AttachArgs {
                channel: "__CHANNEL__:1".into(),
                events: "__CHANNEL__:2".into(),
                req: 7,
            })
        );
        let mut refused = vec![Value::Null, json!([]), json!({})];
        for (key, value) in [
            ("req", json!(4_294_967_296u64)),
            ("req", json!(1.5)),
            ("req", json!(-1)),
            ("req", json!("7")),
            ("req", Value::Null),
            ("channel", json!(1)),
            ("events", Value::Null),
        ] {
            let mut body = good.clone();
            body[key] = value;
            refused.push(body);
        }
        for key in ["channel", "events", "req"] {
            let mut body = good.clone();
            body.as_object_mut().unwrap().remove(key);
            refused.push(body);
        }
        for body in refused {
            assert_eq!(attach(&body), Err(HostError::InvalidCommand), "{body}");
        }
        assert_eq!(parse_attach_args(None), Err(HostError::InvalidCommand));

        let send = |body: &Value| parse_send_args(Some(body));
        assert_eq!(
            send(&json!({"command": {"type": "clock", "req": 3}})),
            Ok(PageCommand::Clock { req: 3 })
        );
        for body in [
            json!({}),
            json!({"command": null}),
            json!({"command": {"type": "clock", "req": 4_294_967_296u64}}),
            json!({"cmd": {"type": "clock", "req": 3}}),
            json!([{"type": "clock", "req": 3}]),
            Value::Null,
        ] {
            assert_eq!(send(&body), Err(HostError::InvalidCommand), "{body}");
        }
        assert_eq!(parse_send_args(None), Err(HostError::InvalidCommand));
    }

    #[test]
    fn writes_what_the_contract_says_the_page_receives() {
        let exited = |code| serde_json::to_value(HostEvent::EngineExited { code }).unwrap();
        assert_eq!(
            exited(Some(3)),
            serde_json::json!({"type": "engine_exited", "code": 3})
        );
        assert_eq!(exited(None), serde_json::json!({"type": "engine_exited"}));
        assert_eq!(
            serde_json::to_value(HostError::EngineUnavailable).unwrap(),
            "engine_unavailable"
        );
        assert_eq!(
            serde_json::to_value(HostError::InvalidCommand).unwrap(),
            "invalid_command"
        );
        assert_eq!(
            command_line(&HostCommand::Detach { req: None }),
            "{\"type\":\"detach\"}\n"
        );
    }
}
