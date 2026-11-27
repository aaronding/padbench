-- Where each controller seen's visitor came from, for now, for testing (docs/plan.md, Privacy): the
-- host of the site whose link led to padbench, as bing.com, as the page sends it, so the developer
-- learns what brings people. Empty where the browser named none; rows kept before have none.
ALTER TABLE seen ADD COLUMN referrer TEXT;
