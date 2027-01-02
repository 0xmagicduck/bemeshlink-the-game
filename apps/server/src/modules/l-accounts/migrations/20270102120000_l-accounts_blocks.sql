-- One person may be blocked twice, in view and by a voice: the list shows both, else it would tell that they are one.
ALTER TABLE blocks ADD COLUMN name text NOT NULL DEFAULT '';
UPDATE blocks SET callsign = '' WHERE callsign IS NULL;
ALTER TABLE blocks ALTER COLUMN callsign SET DEFAULT '', ALTER COLUMN callsign SET NOT NULL;
ALTER TABLE blocks DROP CONSTRAINT blocks_pkey, ADD PRIMARY KEY (player_id, blocked_id, callsign);
CREATE INDEX ON blocks (blocked_id);
-- Asked to be forgotten: nobody enters any more, and the erasure goes on after a restart.
ALTER TABLE accounts ADD COLUMN deleted_at timestamptz;
CREATE INDEX ON accounts (deleted_at) WHERE deleted_at IS NOT NULL;
CREATE INDEX ON reports (target_id);
CREATE INDEX ON audit_log (target_id);
