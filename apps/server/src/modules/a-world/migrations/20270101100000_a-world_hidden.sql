-- What a zone hides (ores, caves, shelters, crates), drawn once by the first process that needs it. Never derived from the seed.
CREATE TABLE world_hidden (
  zone_id bigint PRIMARY KEY,
  hidden jsonb NOT NULL
);
