-- What a player knows of a contact. `cell` only for repeaters, whose place is public at zoom 14. `who`: the player behind it, never sent.
ALTER TABLE radio_contacts ADD COLUMN role text NOT NULL DEFAULT 'handheld', ADD COLUMN band text NOT NULL DEFAULT 'vhf', ADD COLUMN cell bigint, ADD COLUMN who bigint;
CREATE INDEX ON radio_contacts (who);
-- Packets in the air: a relay goes on after a restart.
CREATE TABLE radio_flights (id bigint PRIMARY KEY, flight jsonb NOT NULL);
-- One callsign, one owner: a player for all the sets he carries, or a structure.
CREATE TABLE radio_callsigns (key text PRIMARY KEY, callsign text NOT NULL, player_id bigint UNIQUE, node_id bigint UNIQUE);
-- Drawn once: the errors of direction finding come from it.
CREATE TABLE radio_state (one boolean PRIMARY KEY DEFAULT true CHECK (one), salt bigint NOT NULL);
