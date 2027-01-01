-- What a zone hides (ores, caves, shelters, crates), drawn once by the first process that needs it. Never derived from the seed.
CREATE TABLE world_hidden (
  zone_id bigint PRIMARY KEY,
  hidden jsonb NOT NULL
);
-- Digest of the map files and of the seed this world was drawn from. Changing them moves the ground under what players built.
CREATE TABLE world_map (
  id smallint PRIMARY KEY CHECK (id = 1),
  print text NOT NULL
);
