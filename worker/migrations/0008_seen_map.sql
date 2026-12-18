-- The map a player's check of every control made of a pad padbench could only number, for now, for
-- testing (docs/plan.md, Privacy), so the developer learns which numbered control is which without
-- waiting for the player to send it. A player's map is unverified: one wrong press makes a wrong
-- one, so a record takes it only marked so. Rows kept before, and every other row, have none.
-- The map as the page kept it, as JSON: {"map":{"south":"button1",...},"repeats":["button7"]}.
ALTER TABLE seen ADD COLUMN map TEXT;
-- Whose numbering it is in: hid, padbench's own for a HID pad, which Chrome and Edge give on
-- Windows and macOS; firefox-mac, Firefox's on the Mac; or null, the browser's own, which padbench
-- does not know.
ALTER TABLE seen ADD COLUMN numbering TEXT;
