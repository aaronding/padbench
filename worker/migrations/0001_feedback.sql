-- What the Feedback dialog sends (docs/plan.md, Feedback), a row for each message, kept for a year
-- and then deleted by the Worker's daily purge. Rows are only ever added and deleted, and the table
-- has no index but its key, since each index costs a write for every row added.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY,
  -- When it arrived, in UTC, as 2026-10-08T12:34:56.789Z.
  received TEXT NOT NULL,
  -- What it is about: the dialog's keys (bug, controller, idea, translation) joined by commas, or
  -- nothing.
  about TEXT NOT NULL,
  message TEXT NOT NULL,
  -- The test details, when the sender included them.
  details TEXT
);
