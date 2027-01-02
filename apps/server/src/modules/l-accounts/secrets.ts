import { type Argon2Parameters, argon2, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

/** OWASP, first choice: 19 MiB, two passes. About 20 ms of a core, in the thread pool and never on the event loop. */
const COST = { memory: 19_456, passes: 2, parallelism: 1 };
/** libuv has four threads, and files and names of hosts need them too. */
const AT_ONCE = 2;
/** More than a second of work: whoever comes after is told to try again. */
const MAX_WAITING = 64;

let running = 0;
const waiting: (() => void)[] = [];
async function derive(password: string, options: Omit<Argon2Parameters, 'message'>): Promise<Buffer> {
  if (running >= AT_ONCE) {
    if (waiting.length >= MAX_WAITING) throw new Error('too many passwords to check');
    await new Promise<void>((go) => waiting.push(go));
  } else running++;
  try {
    return await new Promise<Buffer>((done, fail) => argon2('argon2id', { message: password.normalize('NFKC'), ...options }, (e, hash) => (e ? fail(e) : done(hash))));
  } finally {
    // The place goes to the next one, still counted.
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

/** The cost is written with the hash, so that it can be raised later. */
export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await derive(password, { nonce, tagLength: 32, ...COST });
  return ['argon2id', COST.memory, COST.passes, COST.parallelism, nonce.toString('base64url'), hash.toString('base64url')].join('$');
}
/** An account that does not exist takes as long as a wrong password: the time of the answer tells nothing. */
const NOBODY = ['argon2id', COST.memory, COST.passes, COST.parallelism, 'A'.repeat(22), 'A'.repeat(43)].join('$');
export async function checkPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const [, memory, passes, parallelism, nonce, hash] = (stored ?? NOBODY).split('$');
  const expected = Buffer.from(hash!, 'base64url');
  const got = await derive(password, { nonce: Buffer.from(nonce!, 'base64url'), tagLength: expected.length, memory: Number(memory), passes: Number(passes), parallelism: Number(parallelism) });
  return timingSafeEqual(got, expected) && !!stored;
}

/** For what is drawn at random and long: tokens and recovery codes. Nobody tries 2^120 of them, a slow hash would bring nothing. */
export const digest = (secret: string): Buffer => createHash('sha256').update(secret).digest();
export const newToken = (): string => randomBytes(32).toString('base64url');
