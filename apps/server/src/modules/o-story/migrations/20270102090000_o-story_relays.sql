-- Relays of the Watchers: one for every few cells where somebody has listened. Public places, like a mast of the map.
CREATE TABLE story_relays (zone_id bigint PRIMARY KEY, x double precision NOT NULL, y double precision NOT NULL, tended_at bigint NOT NULL, vhf_node bigint NOT NULL, crystal_node bigint NOT NULL, lora_node bigint NOT NULL);
-- Where each character lives, found once on the map of the world.
CREATE TABLE story_homes (character text PRIMARY KEY, x double precision NOT NULL, y double precision NOT NULL, level smallint NOT NULL);
