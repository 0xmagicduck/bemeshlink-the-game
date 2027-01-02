-- Key of an alliance: its channel belongs to two clans, hence to neither of them. That of a clan is in `clans.data`.
ALTER TABLE clan_relations ADD COLUMN channel_id bigint, ADD COLUMN channel_key text;
-- Land follows whoever owns the claim it rests on.
ALTER TABLE clan_territories ADD COLUMN owner_id bigint NOT NULL;
-- An id comes from the block of the process that gave it: only the date tells the order.
CREATE INDEX ON clan_log (clan_id, at, id);
