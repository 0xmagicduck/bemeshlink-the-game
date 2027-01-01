-- The seller of each sale, so that moderators can follow goods from one account to another.
ALTER TABLE stall_sales ADD COLUMN owner_id bigint NOT NULL DEFAULT 0;
-- What somebody owns, wherever it stands: has he a chest where he asks for a delivery?
CREATE INDEX entities_owner ON entities ((comps->'build'->>'owner')) WHERE comps->'build'->>'owner' IS NOT NULL;
