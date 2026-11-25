-- How the page read each controller seen, for now, for testing (docs/plan.md, Privacy): the layout
-- the browser gave it, how many controls its source lists, and what named them, so the developer
-- learns which pads padbench could only number. Rows kept before have none of them.
-- The Gamepad API's mapping, "standard" or "", as the browser gives it; null through WebHID.
ALTER TABLE seen ADD COLUMN mapping TEXT;
-- How many buttons and axes its source lists.
ALTER TABLE seen ADD COLUMN buttons INTEGER;
ALTER TABLE seen ADD COLUMN axes INTEGER;
-- What named its controls when the page first saw it: source, record, ids, capture, sdl,
-- recording, guess or none.
ALTER TABLE seen ADD COLUMN named TEXT;
