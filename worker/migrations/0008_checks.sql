-- Results of Check every control, and maps made by guided captures, sent from padbench.com for
-- testing (docs/plan.md, Sending a pad's details and Privacy). Each row records the controller,
-- how the check went, its details text, and any control map it produced (marked unverified since a
-- player's wrong press makes a wrong map). After 90 days, the daily purge deletes rows without a
-- map, and strips sender info (ip, country, city, network) from rows that carry a map.
CREATE TABLE checks (
  id INTEGER PRIMARY KEY,
  -- When it arrived, in UTC, as 2026-12-21T12:34:56.789Z.
  received TEXT NOT NULL,
  -- The source the page read it through: gamepad, webhid or keyboard.
  source TEXT NOT NULL,
  -- Its vendor and product ids, as 054c:0ce6, where its source gave them.
  ids TEXT,
  -- The name it reports, where it reports one.
  name TEXT,
  -- 1 where the browser read it as an XInput pad, which gives neither.
  xinput INTEGER NOT NULL,
  -- The Gamepad API's mapping, as 'standard' or ''; null through WebHID or keyboard.
  mapping TEXT,
  -- How many buttons and axes its source declared, before any map named them.
  buttons INTEGER NOT NULL,
  axes INTEGER NOT NULL,
  -- What named its controls: source, record, ids, capture, sdl, recording, guess or none.
  named TEXT NOT NULL,
  -- 'check' for a regular check, 'map' for a mapping check, 'capture' for a guided capture.
  kind TEXT NOT NULL,
  -- How many steps were done, out of how many in the check (0/0 for a guided capture).
  done INTEGER NOT NULL,
  total INTEGER NOT NULL,
  -- JSON array of skipped step keys (e.g. ["south","roll_left"]).
  skipped TEXT NOT NULL,
  -- JSON array of absent step keys (e.g. ["guide"]).
  absent TEXT NOT NULL,
  -- The map a mapping check or capture made, as JSON: {"map":{"south":"button1"},"repeats":["button7"]}.
  map TEXT,
  -- Whose numbering the map is in: hid, firefox-mac, or null for the browser's own.
  numbering TEXT,
  -- Plain-text details (same as Copy details), where sent.
  details TEXT,
  -- Metadata from the request and Cloudflare; IP, country, city and network are stripped
  -- or deleted after 90 days. Browser and system stay with maps to identify their numbering.
  ip TEXT,
  browser TEXT,
  system TEXT,
  country TEXT,
  city TEXT,
  network TEXT
);
