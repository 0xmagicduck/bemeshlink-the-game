-- Relays of the Watchers: one for every few cells where somebody has listened. Public places, like a mast of the map.
CREATE TABLE story_relays (zone_id bigint PRIMARY KEY, x double precision NOT NULL, y double precision NOT NULL, tended_at bigint NOT NULL, vhf_node bigint NOT NULL, crystal_node bigint NOT NULL, lora_node bigint NOT NULL);
-- Where each character lives, found once on the map of the world.
CREATE TABLE story_homes (character text PRIMARY KEY, x double precision NOT NULL, y double precision NOT NULL, level smallint NOT NULL);
-- The last chapter waits for a whole day during which the cities hold: since when, and whether a storm has passed.
ALTER TABLE story_chapters ADD COLUMN held_since bigint, ADD COLUMN held_storm boolean;
-- A notebook is read by its dates: ids come in blocks, one for each process.
CREATE INDEX ON story_notes (player_id, at, id);
