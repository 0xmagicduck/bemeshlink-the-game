-- Tables of every lot. A later lot adds its own migration in its module; this file never changes once merged.
-- Columns named *_at of type bigint are milliseconds of the game clock; timestamptz is real time.
-- x and y are positions inside the game. There is no column for a real position, and there must never be one.

-- Every process takes blocks of ids from here: one id space for players, entities, containers, nodes, clans...
CREATE SEQUENCE global_id AS bigint START 1048576 INCREMENT 1048576 MINVALUE 1048576 MAXVALUE 9007199253692416;

CREATE TABLE accounts (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  name_key text NOT NULL UNIQUE,           -- normalised, to refuse look-alikes
  password_hash text,                      -- null for a guest
  recovery_hash text,
  role text NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'moderator', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  banned_until timestamptz,
  muted_until timestamptz
);
CREATE TABLE sessions (
  token_hash bytea PRIMARY KEY,
  account_id bigint NOT NULL REFERENCES accounts ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX ON sessions (account_id);

CREATE TABLE players (
  id bigint PRIMARY KEY,
  account_id bigint NOT NULL UNIQUE REFERENCES accounts ON DELETE CASCADE,
  name text NOT NULL,
  x double precision NOT NULL,
  y double precision NOT NULL,
  level smallint NOT NULL DEFAULT 0,       -- 0 = ground, below = underground, above = upper floors
  epoch bigint NOT NULL DEFAULT 0,         -- incremented each time a process adopts the player
  owner text,                              -- process, for diagnosis only: the epoch is what protects
  comps jsonb NOT NULL DEFAULT '{}',
  data jsonb NOT NULL DEFAULT '{}',        -- private state, one key per lot
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE zones (
  id bigint PRIMARY KEY,
  epoch bigint NOT NULL,
  owner text,
  last_simulated_at bigint,
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE services (name text PRIMARY KEY, epoch bigint NOT NULL, owner text);

-- Persistent entities of a zone: structures, items on the ground, corpses, vehicles, tamed animals.
CREATE TABLE entities (
  id bigint PRIMARY KEY,
  zone_id bigint NOT NULL REFERENCES zones,
  kind text NOT NULL,
  def integer NOT NULL,
  x double precision NOT NULL,
  y double precision NOT NULL,
  level smallint NOT NULL DEFAULT 0,
  comps jsonb NOT NULL DEFAULT '{}',
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX ON entities (zone_id);
CREATE TABLE containers (
  id bigint PRIMARY KEY,
  owner_kind text NOT NULL CHECK (owner_kind IN ('player', 'entity', 'service')),
  owner_id text NOT NULL,                  -- player id, entity id, or '<service>:<whatever>'
  kind text NOT NULL,
  slots jsonb NOT NULL
);
CREATE INDEX ON containers (owner_kind, owner_id);
CREATE TABLE tile_changes (
  tile bigint PRIMARY KEY,                 -- ((level + 15) * 2^23 + y) * 2^23 + x
  zone_id bigint NOT NULL,
  ground smallint,
  object integer,
  changed_at bigint NOT NULL
);
CREATE INDEX ON tile_changes (zone_id);
-- Mirror of the claim structures, to find the bases of a player or a clan without loading their zones.
CREATE TABLE claims (
  id bigint PRIMARY KEY,                   -- entity id
  owner_id bigint NOT NULL,
  clan_id bigint,
  zone_id bigint NOT NULL,
  x double precision NOT NULL,
  y double precision NOT NULL,
  radius smallint NOT NULL,
  label text NOT NULL DEFAULT '',
  upkeep_until bigint NOT NULL,
  last_defender_at bigint NOT NULL,
  shared_with bigint[] NOT NULL DEFAULT '{}'
);
CREATE INDEX ON claims (owner_id);
CREATE INDEX ON claims (clan_id);
CREATE INDEX ON claims (zone_id);
-- Durable messages between owners: written with their cause, erased with their effect.
CREATE TABLE mail (
  id bigint PRIMARY KEY,
  target text NOT NULL,                    -- 'player:<id>', 'zone:<id>', 'service:<name>'
  type text NOT NULL,
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON mail (target);

CREATE TABLE radio_nodes (
  id bigint PRIMARY KEY,
  entity_id bigint,
  owner_id bigint,
  clan_id bigint,
  zone_id bigint NOT NULL,
  callsign text NOT NULL,                  -- one owner per callsign: checked by the service
  spec jsonb NOT NULL,                     -- RadioNodeSpec
  state jsonb NOT NULL DEFAULT '{}',       -- queue, duty cycle, known routes
  updated_at bigint NOT NULL
);
CREATE INDEX ON radio_nodes (owner_id);
CREATE INDEX ON radio_nodes (callsign);
CREATE INDEX ON radio_nodes (zone_id);
CREATE TABLE radio_cables (id bigint PRIMARY KEY, a bigint NOT NULL REFERENCES radio_nodes ON DELETE CASCADE, b bigint NOT NULL REFERENCES radio_nodes ON DELETE CASCADE);
CREATE TABLE radio_channels (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('public', 'private', 'clan', 'alliance')),
  key_hex text NOT NULL,
  UNIQUE (name, key_hex)
);
CREATE TABLE radio_channel_members (
  channel_id bigint NOT NULL REFERENCES radio_channels ON DELETE CASCADE,
  player_id bigint NOT NULL,
  PRIMARY KEY (channel_id, player_id)
);
CREATE INDEX ON radio_channel_members (player_id);
CREATE TABLE radio_messages (
  id bigint PRIMARY KEY,
  sent_at bigint NOT NULL,
  from_node bigint NOT NULL,
  from_player bigint,
  from_callsign text NOT NULL,
  target_kind text NOT NULL,               -- clear, channel, contact, room
  target_id bigint,
  body text NOT NULL
);
CREATE INDEX ON radio_messages (target_kind, target_id, sent_at);
CREATE INDEX ON radio_messages (from_player);
CREATE TABLE radio_contacts (
  player_id bigint NOT NULL,
  node_id bigint NOT NULL,
  callsign text NOT NULL,
  route bigint[],                          -- learned path; null = flood the next message
  last_heard_at bigint NOT NULL,
  snr smallint NOT NULL,
  rssi smallint NOT NULL,
  unread integer NOT NULL DEFAULT 0,
  PRIMARY KEY (player_id, node_id)
);
-- Logbook: one card per person, after a first two-way contact. A distance band, never a position.
CREATE TABLE contact_cards (
  id bigint PRIMARY KEY,
  player_id bigint NOT NULL,
  other_id bigint NOT NULL,                -- to give it once, and to erase it with the account; never sent
  callsign text NOT NULL,
  at bigint NOT NULL,
  distance text NOT NULL,
  band text NOT NULL,
  snr smallint NOT NULL,
  rssi smallint NOT NULL,
  equipment integer NOT NULL,
  UNIQUE (player_id, other_id)
);
CREATE INDEX ON contact_cards (other_id);

CREATE TABLE clans (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  name_key text NOT NULL UNIQUE,
  tag text NOT NULL UNIQUE,
  color bigint NOT NULL,
  motto text NOT NULL DEFAULT '',
  leader_id bigint NOT NULL,
  channel_id bigint,
  created_at bigint NOT NULL,
  disbanded_at bigint,                     -- kept: wars and the log refer to it
  tax_percent smallint NOT NULL DEFAULT 0 CHECK (tax_percent BETWEEN 0 AND 100),
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE TABLE clan_roles (
  id bigint PRIMARY KEY,
  clan_id bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  name text NOT NULL,
  permissions bigint NOT NULL,
  rank smallint NOT NULL
);
CREATE INDEX ON clan_roles (clan_id);
CREATE TABLE clan_members (
  player_id bigint PRIMARY KEY,            -- one clan at a time
  clan_id bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  role_id bigint NOT NULL REFERENCES clan_roles,
  joined_at bigint NOT NULL,
  share smallint NOT NULL DEFAULT 1        -- weight in a payout
);
CREATE INDEX ON clan_members (clan_id);
CREATE TABLE clan_invites (
  clan_id bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  player_id bigint NOT NULL,
  invited_by bigint NOT NULL,
  expires_at bigint NOT NULL,
  PRIMARY KEY (clan_id, player_id)
);
CREATE INDEX ON clan_invites (player_id);
CREATE TABLE clan_territories (zone_id bigint PRIMARY KEY, clan_id bigint NOT NULL REFERENCES clans ON DELETE CASCADE, claim_id bigint NOT NULL);
CREATE INDEX ON clan_territories (clan_id);
CREATE TABLE clan_relations (              -- alliances and non-aggression pacts
  a bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  b bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('alliance', 'pact')),
  since bigint NOT NULL,
  until bigint,
  PRIMARY KEY (a, b),
  CHECK (a < b)
);
CREATE TABLE clan_proposals (
  id bigint PRIMARY KEY,
  from_clan bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  to_clan bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('alliance', 'pact', 'peace')),
  days smallint NOT NULL,
  created_at bigint NOT NULL
);
CREATE TABLE wars (
  id bigint PRIMARY KEY,
  attacker bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  defender bigint NOT NULL REFERENCES clans ON DELETE CASCADE,
  goal text NOT NULL,
  tribute jsonb NOT NULL DEFAULT '[]',
  declared_at bigint NOT NULL,
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  slot_start_minute smallint NOT NULL,
  slot_minutes smallint NOT NULL,
  attacker_score integer NOT NULL DEFAULT 0,
  defender_score integer NOT NULL DEFAULT 0,
  target_score integer NOT NULL,
  ended_at bigint,
  outcome text
);
CREATE INDEX ON wars (ended_at, ends_at);
-- Who was in when the war was declared: leaving the clan does not leave the war.
CREATE TABLE war_participants (
  war_id bigint NOT NULL REFERENCES wars ON DELETE CASCADE,
  player_id bigint NOT NULL,
  clan_id bigint NOT NULL,
  PRIMARY KEY (war_id, player_id)
);
CREATE INDEX ON war_participants (player_id);
CREATE TABLE clan_log (id bigint PRIMARY KEY, at bigint NOT NULL, clan_id bigint NOT NULL REFERENCES clans ON DELETE CASCADE, text jsonb NOT NULL);
CREATE INDEX ON clan_log (clan_id, id);
CREATE TABLE diplomatic_log (id bigint PRIMARY KEY, at bigint NOT NULL, a bigint NOT NULL, b bigint, text jsonb NOT NULL);
CREATE INDEX ON diplomatic_log (a, id);
CREATE INDEX ON diplomatic_log (b, id);

-- Economy. Money is an item: no table has an amount of it, only goods ({item, qty}) asked or moved.
-- The offers of a stall live in its entity and its stock in its containers, so that a sale is one transaction.
CREATE TABLE stall_sales (
  id bigint PRIMARY KEY,
  stall_id bigint NOT NULL,
  at bigint NOT NULL,
  buyer_id bigint NOT NULL,
  buyer text NOT NULL,
  give jsonb NOT NULL,
  price jsonb NOT NULL,
  tax jsonb NOT NULL DEFAULT '[]'
);
CREATE INDEX ON stall_sales (stall_id, id);
CREATE INDEX ON stall_sales (buyer_id);
CREATE TABLE notices (
  id bigint PRIMARY KEY,
  author_id bigint NOT NULL,
  author text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('buy', 'sell')),
  goods jsonb NOT NULL,
  price jsonb NOT NULL,
  place jsonb NOT NULL,                    -- a town or a clan territory, chosen by the author
  target_kind text NOT NULL CHECK (target_kind IN ('channel', 'room')),
  target_id bigint NOT NULL,
  published_at bigint NOT NULL,
  expires_at bigint NOT NULL
);
CREATE INDEX ON notices (author_id);
CREATE INDEX ON notices (expires_at);
CREATE TABLE notice_receptions (
  notice_id bigint NOT NULL REFERENCES notices ON DELETE CASCADE,
  player_id bigint NOT NULL,
  heard_at bigint NOT NULL,
  PRIMARY KEY (notice_id, player_id)
);
CREATE INDEX ON notice_receptions (player_id);
-- The escrow is a container: owner_kind 'service', owner_id 'economy:<contract id>:pay' or ':deposit'.
CREATE TABLE contracts (
  id bigint PRIMARY KEY,
  stall_id bigint NOT NULL,                -- entity that holds its escrow
  author_id bigint NOT NULL,
  offered_to bigint,
  signer_id bigint,
  terms jsonb NOT NULL,
  pay jsonb NOT NULL,
  deposit jsonb NOT NULL DEFAULT '[]',
  state text NOT NULL CHECK (state IN ('open', 'signed', 'kept', 'broken', 'expired', 'cancelled')),
  progress jsonb NOT NULL DEFAULT '{}',
  created_at bigint NOT NULL,
  expires_at bigint NOT NULL
);
CREATE INDEX ON contracts (author_id);
CREATE INDEX ON contracts (signer_id);
CREATE INDEX ON contracts (state, expires_at);
-- Journal of everything that changes hands, written with the move itself. For investigations only.
CREATE TABLE transfers (
  id bigint PRIMARY KEY,
  at bigint NOT NULL,
  how text NOT NULL,
  from_kind text NOT NULL,                 -- player, entity, clan, contract
  from_id bigint NOT NULL,
  to_kind text NOT NULL,
  to_id bigint NOT NULL,
  stacks jsonb NOT NULL,
  ref_id bigint
);
CREATE INDEX ON transfers (from_kind, from_id, id);
CREATE INDEX ON transfers (to_kind, to_id, id);
CREATE INDEX ON transfers (at);

CREATE TABLE world_state (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE world_events (
  id bigint PRIMARY KEY,
  event text NOT NULL,
  starts_at bigint NOT NULL,
  ends_at bigint NOT NULL,
  power smallint NOT NULL,
  zone_id bigint,
  radius integer NOT NULL DEFAULT 0,
  data jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX ON world_events (ends_at);
CREATE TABLE chronicle (id bigint PRIMARY KEY, at bigint NOT NULL, text jsonb NOT NULL);
CREATE TABLE cities (
  id bigint PRIMARY KEY,
  name text NOT NULL,
  zone_id bigint NOT NULL,
  node_id bigint NOT NULL UNIQUE,          -- its radio node, declared by lot J
  connected_at bigint,
  needs jsonb NOT NULL DEFAULT '[]'
);

-- Homes. The pieces are entities; here, who may do what, saved plans and the notes of guests.
CREATE TABLE home_rights (claim_id bigint NOT NULL, who_kind text NOT NULL CHECK (who_kind IN ('player', 'clan', 'allies', 'everyone')), who_id bigint NOT NULL DEFAULT 0, rights smallint NOT NULL, PRIMARY KEY (claim_id, who_kind, who_id));
CREATE INDEX ON home_rights (who_kind, who_id);
CREATE TABLE home_plans (id bigint PRIMARY KEY, player_id bigint NOT NULL, name text NOT NULL, plan jsonb NOT NULL);
CREATE INDEX ON home_plans (player_id);
CREATE TABLE home_notes (id bigint PRIMARY KEY, entity_id bigint NOT NULL, author_id bigint NOT NULL, author text NOT NULL, at bigint NOT NULL, text text NOT NULL);
CREATE INDEX ON home_notes (entity_id, id);
CREATE INDEX ON home_notes (author_id);

-- Mines. Dug tiles are in tile_changes, props and machines in entities: here, only what a tile has of its own.
CREATE TABLE mine_tiles (
  tile bigint PRIMARY KEY,                 -- same key as tile_changes
  zone_id bigint NOT NULL,
  roof smallint NOT NULL,                  -- strain in percent, 100 = it falls
  gas smallint NOT NULL DEFAULT 0,
  water smallint NOT NULL DEFAULT 0,
  at bigint NOT NULL                       -- the rest is computed from here
);
CREATE INDEX ON mine_tiles (zone_id);
CREATE TABLE mine_veins (
  id bigint PRIMARY KEY,
  zone_id bigint NOT NULL,
  level smallint NOT NULL,
  x integer NOT NULL,
  y integer NOT NULL,
  ore integer NOT NULL,
  richness smallint NOT NULL,
  remaining integer NOT NULL               -- veins run out; the director opens others elsewhere
);
CREATE INDEX ON mine_veins (zone_id, level);

-- Stories. Progress, standing, memories and rewards already given are in players.data: saved with the items they give.
CREATE TABLE story_notes (
  id bigint PRIMARY KEY,
  player_id bigint NOT NULL,
  at bigint NOT NULL,
  story integer,
  text jsonb NOT NULL                      -- i18n key and parameters
);
CREATE INDEX ON story_notes (player_id, id);
CREATE TABLE story_fragments (player_id bigint NOT NULL, fragment integer NOT NULL, readable boolean NOT NULL DEFAULT false, found_at bigint NOT NULL, PRIMARY KEY (player_id, fragment));
CREATE TABLE story_chapters (key text PRIMARY KEY, state text NOT NULL CHECK (state IN ('closed', 'open', 'done')), opened_at bigint, vote_until bigint, outcome text);
-- One voice per station, not per account.
CREATE TABLE story_votes (chapter text NOT NULL, node_id bigint NOT NULL, player_id bigint NOT NULL, option text NOT NULL, at bigint NOT NULL, PRIMARY KEY (chapter, node_id));

-- Register of births. What changes (trust, hunger, equipment, dates) is in entities.data and travels with the animal.
CREATE TABLE animals (
  id bigint PRIMARY KEY,                   -- entity id
  species integer NOT NULL,
  keeper_id bigint,
  name text,
  born_at bigint NOT NULL,
  mother_id bigint,
  father_id bigint,
  traits jsonb NOT NULL,                   -- AnimalTraits
  gone_at bigint,
  gone_how text
);
CREATE INDEX ON animals (keeper_id);
-- A pigeon only flies to a loft its sender has been to.
CREATE TABLE loft_visits (player_id bigint NOT NULL, loft_id bigint NOT NULL, visited_at bigint NOT NULL, PRIMARY KEY (player_id, loft_id));
CREATE TABLE letters (
  id bigint PRIMARY KEY,
  from_player bigint NOT NULL,
  from_name text NOT NULL,
  loft_id bigint NOT NULL,
  loft_name text NOT NULL,
  to_player bigint NOT NULL,
  body text NOT NULL,                      -- never logged
  sent_at bigint NOT NULL,
  due_at bigint NOT NULL,
  outcome text NOT NULL DEFAULT 'flying' CHECK (outcome IN ('flying', 'arrived', 'lost'))
);
CREATE INDEX ON letters (to_player, id);
CREATE INDEX ON letters (from_player, id);

-- `callsign`: how he was named when he was blocked by radio; the blocker is never told who he is.
CREATE TABLE blocks (player_id bigint NOT NULL, blocked_id bigint NOT NULL, callsign text, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (player_id, blocked_id));
CREATE TABLE reports (
  id bigint PRIMARY KEY,
  reporter_id bigint,
  target_id bigint NOT NULL,
  reason text NOT NULL,
  body text NOT NULL,
  evidence jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  handled_by bigint,
  handled_at timestamptz,
  outcome text
);
CREATE INDEX ON reports (handled_at, created_at);
CREATE TABLE audit_log (
  id bigint PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  actor_id bigint,
  action text NOT NULL,
  target_id bigint,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX ON audit_log (at);
