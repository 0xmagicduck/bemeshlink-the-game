-- One row per save, written with it: after a cut, its presence alone tells whether the save went through.
-- Erased by the next save of the same process, so that one row stays for each process that has died.
CREATE TABLE flushes (
  id uuid PRIMARY KEY,
  tx xid8 NOT NULL DEFAULT pg_current_xact_id()
);
