import { openDb } from '../../core/db.ts';

/** The first administrator has nobody to name him: `node apps/server/src/modules/l-accounts/role.ts <name> admin`, where DATABASE_URL leads to the game. */
const [name, role = 'admin'] = process.argv.slice(2);
if (!name) throw new Error('usage: role.ts <name> [player|moderator|admin]');
const db = openDb(process.env.DATABASE_URL ?? '');
const { rows } = await db.query<{ id: number }>('UPDATE accounts SET role = $2 WHERE lower(name) = lower($1) AND password_hash IS NOT NULL RETURNING id', [name, role]);
if (rows[0]) await db.query("INSERT INTO audit_log (id, action, target_id, detail) VALUES (nextval('global_id'), 'console.role', $1, $2)", [rows[0].id, JSON.stringify({ args: [name, role] })]);
await db.end();
console.log(rows[0] ? `${name} is now ${role}. He has to connect again.` : `${name} does not exist, or is a guest: he must choose a password first.`);
if (!rows[0]) process.exitCode = 1;
