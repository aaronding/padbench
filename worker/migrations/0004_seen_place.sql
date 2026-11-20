-- Where each controller seen came from, for now, for testing (docs/plan.md, Privacy): the country
-- and the city Cloudflare places the sender's address in, as CA and Toronto. Rows kept before have
-- neither.
ALTER TABLE seen ADD COLUMN country TEXT;
ALTER TABLE seen ADD COLUMN city TEXT;
