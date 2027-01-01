-- Where a fact took place, at the grain of a region: near it, anyone may read it. `wide`: it is told everywhere the network goes.
ALTER TABLE chronicle ADD COLUMN region integer, ADD COLUMN wide boolean NOT NULL DEFAULT true;
CREATE INDEX ON chronicle (at DESC, id DESC);
CREATE INDEX ON chronicle (region, at DESC);
-- A station has two sets: the repeater (`node_id`), and the voice that reads the news. `repaired_at`: it speaks again.
ALTER TABLE cities ADD COLUMN voice_id bigint NOT NULL UNIQUE, ADD COLUMN repaired_at bigint;
