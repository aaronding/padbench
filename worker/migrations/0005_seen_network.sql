-- The network each controller seen came from, for now, for testing (docs/plan.md, Privacy): who
-- owns the network the sender's address belongs to, as Cloudflare names it, as Mozilla
-- Corporation, which marks an address that is a relay's or a VPN's. Rows kept before have none.
ALTER TABLE seen ADD COLUMN network TEXT;
