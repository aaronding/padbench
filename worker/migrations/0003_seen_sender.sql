-- Who sent each controller seen, for now, for testing (docs/plan.md, Privacy): the sender's IP
-- address, and the browser and the system its user agent names, as Chrome and Windows. Rows kept
-- before have none of them.
ALTER TABLE seen ADD COLUMN ip TEXT;
ALTER TABLE seen ADD COLUMN browser TEXT;
ALTER TABLE seen ADD COLUMN system TEXT;
