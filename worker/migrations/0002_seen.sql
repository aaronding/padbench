-- The controllers the website tells padbench.com it saw, for now (docs/plan.md, Privacy): a row for
-- each kind a page load sees through each source, kept for 90 days and then deleted by the
-- Worker's daily purge. Nothing in it tells one person or visit from another. Rows are only ever
-- added and deleted, and the table has no index but its key, as the feedback table has none.
CREATE TABLE seen (
  id INTEGER PRIMARY KEY,
  -- When it arrived, in UTC, as 2026-11-16T12:34:56.789Z.
  received TEXT NOT NULL,
  -- The source the page read it through: gamepad, the Gamepad API, or webhid.
  source TEXT NOT NULL,
  -- Its vendor and product ids, as 054c:0ce6, where its source gave them.
  ids TEXT,
  -- The name it reports, where it reports one.
  name TEXT,
  -- 1 where the browser read it as an XInput pad, which gives neither.
  xinput INTEGER NOT NULL
);
