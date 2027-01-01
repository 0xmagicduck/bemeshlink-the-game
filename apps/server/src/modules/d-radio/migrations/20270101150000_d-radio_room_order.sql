-- Order of arrival in its room. Ids come from the blocks of several processes: they name a message, and say nothing of its order.
ALTER TABLE radio_messages ADD COLUMN seq bigint;
-- What each member already has was counted in ids until now.
UPDATE radio_messages SET seq = id WHERE target_kind = 'room';
