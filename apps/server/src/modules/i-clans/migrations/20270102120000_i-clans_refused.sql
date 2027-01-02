-- An offer that was refused stays with those who made it until they have read the answer.
ALTER TABLE clan_proposals ADD COLUMN refused boolean NOT NULL DEFAULT false;
