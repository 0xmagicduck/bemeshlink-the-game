import type { Goods, ItemStack, Party, Pos, ServerMessages } from '@bml/shared';
import { zoneIdAt } from '@bml/shared';
import { CONTRACT, type ContractPart, type ContractState, DAY_REAL_MS, GAME_HOUR_MS, HOUR_MS, NOTICE, type Terms, ended, merged, missing, noticeBytes, owed } from '@bml/shared/rules/n-economy/index';
import type { Place } from '@bml/shared/rules/n-economy/places';
import type { PoolClient } from 'pg';
import type { ServerContext, ServiceHandle } from '../../core/api.ts';
import { receives } from './goods.ts';

/** What every process knows of a contract, to show it and to check it where things happen. Never where it is. */
export type Contract = {
  id: number;
  stall: number;
  author: number;
  by: string;
  /** Offered to him alone. */
  to?: number;
  signer?: number;
  signedBy?: string;
  terms: Terms;
  pay: Goods[];
  deposit: Goods[];
  state: ContractState;
  at: Place;
  until: number;
  /** Last state each party has read: far from the stall, he knows nothing newer. */
  seen: Record<number, ContractState>;
  /** What the escrow still holds. */
  held: ContractPart[];
  done: Goods[];
  wh: number;
  /** Repeater put at the service of the author, and game hours it has answered. */
  node?: number;
  hours: number;
  /** An escort on its way. */
  started?: boolean;
  /** The stall stands where the goods are wanted: they wait in it. */
  home?: boolean;
  /** Last time he came, there was no room for what he brought. */
  full?: boolean;
  /** Repeaters of the author that answered there when it was signed: nobody is paid to repair them. */
  working?: number[];
};
type Draft = Pick<Contract, 'id' | 'stall' | 'author' | 'by' | 'to' | 'home' | 'terms' | 'pay' | 'deposit' | 'at' | 'until'>;
export type Proof = { contract: number; player: number; goods?: Goods[]; wh?: number; node?: number; escort?: 'from' | 'to'; /** What was handed over at the stall itself */ stacks?: ItemStack[] };
type Box = { id: number; slots: ItemStack[] };
type NoticeBody = { player: number; node: number; to: { channel: number } | { room: number }; kind: 'buy' | 'sell'; goods: Goods; price: Goods[]; place: Place; hours: number };
type Notice = Omit<NoticeBody, 'player' | 'node' | 'hours'> & { id: number; author: number; from: string; at: number; until: number; heard: Map<number, number> };

declare module '@bml/shared/registry' {
  interface EconomyMethods {
    'notice.publish': [NoticeBody, void];
    'notice.withdraw': [{ notice: number; player: number }, void];
    'notice.list': [{ player: number }, void];
    /** He has just read it where it hangs, or received it. */
    'contract.seen': [{ contract: number; player: number }, void];
    'contract.cancel': [{ contract: number; player: number }, void];
    'contract.collect': [{ contract: number; player: number }, void];
    /** He stood before a chest of the author with the goods, and there was no room. */
    'contract.full': [{ contract: number; player: number }, void];
    /** Whoever was being escorted has fallen. */
    'contract.fell': [{ player: number }, void];
  }
  interface Mail {
    /** To the `economy` service: a contract and its pay, taken from the bag of its author at his stall. */
    'economy.offer': { contract: Draft; stacks: ItemStack[] };
    /** A signature, with the deposit. */
    'economy.sign': { contract: number; player: number; name: string; stacks: ItemStack[] };
    /** What a process has seen done, written with the goods that moved. */
    'economy.proof': Proof;
    /** The stall is no more. */
    'economy.fallen': { stall: number; at: Pos };
  }
  interface Replicas {
    /** Key: id of the contract. Lot N. */
    contract: Contract;
  }
}

const PARTS = ['pay', 'deposit', 'goods'] as const;
const SECOND = 1000;
const MINUTE = 60_000;
/** Journals are for the investigations of a season. */
const KEPT_MS = 90 * DAY_REAL_MS;
const FORGOTTEN = '—';
const owner = (c: Contract, part: ContractPart): string => `economy:${c.id}:${part}`;

type Copy = { contracts: object[]; goneContracts: number[]; boxes: string[]; held: object[]; notices: object[]; goneNotices: number[]; heard: object[] };
async function write(tx: PoolClient, c: Copy): Promise<void> {
  const fill = (table: string, rows: object[], conflict: string): Promise<unknown> | undefined => (rows.length ? tx.query(`INSERT INTO ${table} SELECT * FROM jsonb_populate_recordset(null::${table}, $1) ON CONFLICT ${conflict}`, [JSON.stringify(rows)]) : undefined);
  await tx.query('DELETE FROM contracts WHERE id = ANY($1)', [c.goneContracts]);
  await tx.query('DELETE FROM notices WHERE id = ANY($1)', [c.goneNotices]);
  await fill('contracts', c.contracts, '(id) DO UPDATE SET signer_id = excluded.signer_id, state = excluded.state, progress = excluded.progress, author_id = excluded.author_id, offered_to = excluded.offered_to');
  // The whole escrow of what has changed is written again: a part that was paid is no longer there.
  await tx.query("DELETE FROM containers WHERE owner_kind = 'service' AND owner_id = ANY($1)", [c.boxes]);
  await fill('containers', c.held, '(id) DO UPDATE SET slots = excluded.slots');
  await fill('notices', c.notices, '(id) DO UPDATE SET author = excluded.author, author_id = excluded.author_id');
  // Whoever heard one that has expired since has nothing to remember.
  if (c.heard.length) await tx.query('INSERT INTO notice_receptions SELECT h.* FROM jsonb_populate_recordset(null::notice_receptions, $1) h JOIN notices n ON n.id = h.notice_id ON CONFLICT DO NOTHING', [JSON.stringify(c.heard)]);
}

/** Notices and contracts outlive the presence of everybody: one process keeps them, with what is in escrow. */
export function economyService(ctx: ServerContext): void {
  const now = (): number => ctx.clock.now();
  let handle: ServiceHandle;
  const contracts = new Map<number, Contract & { createdAt: number; boxes: Partial<Record<ContractPart, Box>>; /** Last look at its repeater */ looked?: number; /** Somebody is asking why it was not kept */ judged?: boolean }>();
  type Kept = NonNullable<ReturnType<typeof contracts.get>>;
  const notices = new Map<number, Notice>();
  const published = new Map<number, number>();
  let dirty = { contracts: new Set<number>(), notices: new Set<number>(), heard: [] as object[], gone: [] as string[] };
  let [second, minute, day] = [0, 0, 0];
  const clear = (): void => {
    for (const m of [contracts, notices, published]) m.clear();
    dirty = { contracts: new Set(), notices: new Set(), heard: [], gone: [] };
  };

  // ---- Contracts ---------------------------------------------------------------------------------------------------
  const open = ({ createdAt: _c, boxes, looked: _l, judged: _j, ...c }: Kept): Contract => ({ ...c, held: PARTS.filter((p) => boxes[p]) });
  function save(c: Kept, tell = true): void {
    dirty.contracts.add(c.id);
    if (tell) handle.publish('contract', c.id, structuredClone(open(c)));
  }
  function remove(c: Kept): void {
    contracts.delete(c.id);
    dirty.contracts.add(c.id);
    dirty.gone.push(...PARTS.map((part) => owner(c, part)));
    handle.publish('contract', c.id, undefined);
  }
  function end(c: Kept, state: ContractState): void {
    c.state = state;
    save(c);
  }
  /** He came to fetch it, or had it in hand a moment ago. */
  const hand = (player: number, stacks: ItemStack[], key: string, contract: number, from: Party = { contract }): void => {
    if (!stacks.length) return;
    ctx.mail({ player }, 'items', { stacks, reason: { key, params: [] } });
    ctx.events.emit('goods.moved', { how: 'contract', from, to: { player }, stacks, ref: contract });
  };
  ctx.onMail('economy.offer', (_to, { contract: d, stacks }) => {
    if ([...contracts.values()].filter((c) => c.stall === d.stall && !ended(c.state)).length >= CONTRACT.most) return hand(d.author, stacks, 'economy.contract.refused', d.id);
    const c: Kept = { ...d, state: 'open', seen: { [d.author]: 'open' }, held: [], done: [], wh: 0, hours: 0, createdAt: now(), boxes: { pay: { id: ctx.newId(), slots: stacks } } };
    contracts.set(c.id, c);
    save(c);
  });
  ctx.onMail('economy.sign', (_to, { contract, player, name, stacks }) => {
    const c = contracts.get(contract);
    if (!c || c.state !== 'open' || c.author === player || (c.to !== undefined && c.to !== player) || now() >= c.until) return hand(player, stacks, 'economy.contract.tooLate', contract);
    Object.assign(c, { state: 'signed', signer: player, signedBy: name });
    c.seen[player] = 'signed';
    if (stacks.length) c.boxes.deposit = { id: ctx.newId(), slots: stacks };
    save(c);
    if (c.terms.t === 'relay') void look(c, c.terms.cell);
  });
  /** Which repeaters of the author answer there already. */
  async function look(c: Kept, cell: number): Promise<void> {
    const { rows } = await ctx.db.query<{ entity_id: number }>("SELECT entity_id FROM radio_nodes WHERE owner_id = $1 AND zone_id = $2 AND entity_id IS NOT NULL AND spec->'radio'->>'role' = 'repeater'", [c.author, cell]).catch(() => ({ rows: [] }));
    const answers = await Promise.all(rows.map(({ entity_id: node }) => ctx.service('radio').call('linked', { from: [node], to: [node] }).catch(() => false)));
    c.working = rows.flatMap(({ entity_id: node }, i) => (answers[i] ? [node] : []));
    if (contracts.get(c.id) === c) save(c);
  }
  function prove(c: Kept, { goods = [], wh = 0, node, escort, stacks }: Omit<Proof, 'contract' | 'player'>): void {
    const { terms } = c;
    c.done = merged([...c.done, ...goods]);
    c.wh += wh;
    if (goods.length || wh) delete c.full;
    if (stacks?.length) c.boxes.goods = { id: c.boxes.goods?.id ?? ctx.newId(), slots: [...(c.boxes.goods?.slots ?? []), ...stacks] };
    if (node !== undefined) Object.assign(c, { node, looked: now() });
    if (escort === 'from') c.started = true;
    const kept = terms.t === 'delivery' ? !missing(terms.goods, c.done).length : terms.t === 'energy' ? c.wh >= terms.wh : terms.t === 'relay' ? c.hours >= terms.hours : c.started && escort === 'to';
    if (kept) c.state = 'kept';
    // They were there, and saw it done.
    for (const one of [c.signer, ...(escort ? [c.author] : [])]) if (one) c.seen[one] = c.state;
    save(c);
  }
  ctx.onMail('economy.proof', (_to, { contract, player, ...proof }) => {
    const c = contracts.get(contract);
    if (c?.state === 'signed' && c.signer === player) prove(c, proof);
    else if (proof.stacks) hand(player, proof.stacks, 'economy.contract.over', contract);
  });
  ctx.onMail('economy.fallen', (_to, { stall, at }) => {
    for (const c of contracts.values()) {
      if (c.stall !== stall) continue;
      const stacks = Object.values(c.boxes).flatMap((b) => b.slots);
      if (stacks.length) {
        ctx.mail({ zone: zoneIdAt(at.x, at.y) }, 'spill', { at, stacks });
        ctx.events.emit('goods.moved', { how: 'contract', from: { contract: c.id }, to: { entity: stall }, stacks, ref: c.id });
      }
      remove(c);
    }
  });
  async function listen(c: Kept): Promise<void> {
    const node = c.node!;
    const alive = await ctx.service('radio').call('linked', { from: [node], to: [node] }).catch(() => false);
    if (contracts.get(c.id) !== c || c.state !== 'signed' || c.node !== node) return;
    // What nobody checked, while the service changed hands, is not counted.
    if (alive) c.hours += (now() - (c.looked ?? now())) / GAME_HOUR_MS;
    c.looked = now();
    if (c.terms.t === 'relay' && c.hours >= c.terms.hours) end(c, 'kept');
    else save(c, false);
  }
  /** Not kept: by whose fault? A delivery that nobody could receive is nobody's, and each takes back his own. */
  function fail(c: Kept): void {
    const { terms } = c;
    if (terms.t === 'escort' || c.full) return end(c, 'expired');
    if (terms.t === 'relay' || c.home) return end(c, 'broken');
    if (c.judged) return;
    c.judged = true;
    void receives(ctx, c.author, terms.to, c.signer).then((there) => contracts.get(c.id) === c && c.state === 'signed' && end(c, there ? 'broken' : 'expired'), () => undefined).finally(() => (c.judged = false));
  }
  function watch(c: Kept): void {
    if (c.state === 'open' && now() >= c.until) end(c, 'expired');
    else if (c.state === 'signed' && now() >= c.until + CONTRACT.graceMs) fail(c);
    else if (ended(c.state) && !Object.keys(c.boxes).length && ([c.author, c.signer].every((p) => p === undefined || c.seen[p] === c.state) || now() > c.until + 7 * DAY_REAL_MS)) remove(c);
  }

  // ---- Notices -----------------------------------------------------------------------------------------------------
  const notice = (n: Notice, player: number): ServerMessages['notice.list']['list'][number] => ({ id: n.id, from: n.from, kind: n.kind, goods: n.goods, price: n.price, place: n.place, heardAt: n.heard.get(player) ?? n.at, until: n.until, mine: n.author === player });
  const drop = (n: Notice): void => {
    notices.delete(n.id);
    dirty.notices.add(n.id);
  };

  ctx.defineService('economy', {
    async start(h) {
      handle = h;
      clear();
      const [c, b, n, r] = await Promise.all([
        ctx.db.query<{ id: number; stall_id: number; author_id: number; offered_to: number | null; signer_id: number | null; terms: Terms; pay: Goods[]; deposit: Goods[]; state: ContractState; progress: Pick<Contract, 'by' | 'signedBy' | 'at' | 'seen' | 'done' | 'wh' | 'node' | 'hours' | 'started' | 'home' | 'full' | 'working'>; created_at: number; expires_at: number }>('SELECT * FROM contracts'),
        ctx.db.query<{ id: number; owner_id: string; slots: ItemStack[] }>("SELECT id, owner_id, slots FROM containers WHERE owner_kind = 'service' AND owner_id LIKE 'economy:%'"),
        ctx.db.query<{ id: number; author_id: number; author: string; kind: 'buy' | 'sell'; goods: Goods; price: Goods[]; place: Place; target_kind: string; target_id: number; published_at: number; expires_at: number }>('SELECT * FROM notices'),
        ctx.db.query<{ notice_id: number; player_id: number; heard_at: number }>('SELECT * FROM notice_receptions'),
      ]);
      for (const x of c.rows) contracts.set(x.id, { id: x.id, stall: x.stall_id, author: x.author_id, ...(x.offered_to !== null && { to: x.offered_to }), ...(x.signer_id !== null && { signer: x.signer_id }), terms: x.terms, pay: x.pay, deposit: x.deposit, state: x.state, until: x.expires_at, createdAt: x.created_at, held: [], ...x.progress, boxes: {} });
      for (const x of b.rows) {
        const [, id, part] = x.owner_id.split(':');
        const c = contracts.get(Number(id));
        if (c) c.boxes[part as ContractPart] = { id: x.id, slots: x.slots };
      }
      for (const x of n.rows) notices.set(x.id, { id: x.id, author: x.author_id, from: x.author, kind: x.kind, goods: x.goods, price: x.price, place: x.place, to: x.target_kind === 'room' ? { room: x.target_id } : { channel: x.target_id }, at: x.published_at, until: x.expires_at, heard: new Map() });
      for (const x of r.rows) notices.get(x.notice_id)?.heard.set(x.player_id, x.heard_at);
      h.reset('contract', [...contracts.values()].map((x) => [x.id, open(x)] as const));
    },
    stop: clear,
    tick(t) {
      if (Math.abs(t - second) < SECOND) return;
      second = t;
      for (const c of contracts.values()) watch(c);
      for (const n of notices.values()) if (t >= n.until) drop(n);
      if (Math.abs(t - minute) < MINUTE) return;
      minute = t;
      for (const c of contracts.values()) if (c.state === 'signed' && c.node !== undefined) void listen(c);
      for (const [player, at] of published) if (t - at > MINUTE) published.delete(player);
      if (Math.abs(t - day) < DAY_REAL_MS) return;
      day = t;
      for (const table of ['transfers', 'stall_sales']) ctx.db.query(`DELETE FROM ${table} WHERE at < $1`, [t - KEPT_MS]).catch((e: Error) => ctx.log('warn', 'old journals not erased', { error: e.message }));
    },
    persist: {
      copy(): Copy | undefined {
        if (!dirty.contracts.size && !dirty.notices.size && !dirty.heard.length) return undefined;
        const [all, told] = [[...dirty.contracts], [...dirty.notices]];
        const live = all.flatMap((id) => contracts.get(id) ?? []);
        const copy: Copy = {
          contracts: live.map(({ by, signedBy, at, seen, done, wh, node, hours, started, home, full, working, ...c }) => ({ id: c.id, stall_id: c.stall, author_id: c.author, offered_to: c.to ?? null, signer_id: c.signer ?? null, terms: c.terms, pay: c.pay, deposit: c.deposit, state: c.state, progress: { by, signedBy, at, seen, done, wh, node, hours, started, home, full, working }, created_at: c.createdAt, expires_at: c.until })),
          goneContracts: all.filter((id) => !contracts.has(id)),
          boxes: [...dirty.gone, ...live.flatMap((c) => PARTS.map((part) => owner(c, part)))],
          held: live.flatMap((c) => Object.entries(c.boxes).map(([part, b]) => ({ id: b.id, owner_kind: 'service', owner_id: owner(c, part as ContractPart), kind: 'escrow', slots: b.slots }))),
          notices: told.flatMap((id) => notices.get(id) ?? []).map((n) => ({ id: n.id, author_id: n.author, author: n.from, kind: n.kind, goods: n.goods, price: n.price, place: n.place, target_kind: 'room' in n.to ? 'room' : 'channel', target_id: 'room' in n.to ? n.to.room : n.to.channel, published_at: n.at, expires_at: n.until })),
          goneNotices: told.filter((id) => !notices.has(id)),
          heard: dirty.heard,
        };
        dirty = { contracts: new Set(), notices: new Set(), heard: [], gone: [] };
        return structuredClone(copy);
      },
      write,
    },
    methods: {
      async 'notice.publish'({ player, node, hours, ...n }) {
        if ([...notices.values()].filter((x) => x.author === player).length >= NOTICE.most) return ctx.toast(player, 'warning', 'economy.notice.most', { n: NOTICE.most });
        if (now() - (published.get(player) ?? 0) < NOTICE.everyMs) return ctx.toast(player, 'warning', 'economy.notice.wait');
        published.set(player, now());
        const made: Notice = { ...n, id: ctx.newId(), author: player, from: FORGOTTEN, at: now(), until: now() + hours * HOUR_MS, heard: new Map() };
        // Before it leaves: a neighbour may hear it before the answer comes back.
        notices.set(made.id, made);
        dirty.notices.add(made.id);
        const left = await ctx.service('radio').call('notice.send', { notice: made.id, node, player, to: n.to, bytes: noticeBytes(n.price), until: made.until }).catch(() => undefined);
        if (notices.get(made.id) !== made) return;
        if (!left) {
          published.delete(player);
          if (left === undefined) ctx.toast(player, 'warning', 'economy.notice.silent');
          return drop(made);
        }
        ctx.send(player, 'notice.list', { list: listFor(player) });
        ctx.toast(player, 'success', 'economy.notice.sent');
      },
      'notice.withdraw'({ notice: id, player }) {
        const n = notices.get(id);
        if (!n || n.author !== player) return;
        // Nobody can call back what is on the air: those who have heard it keep it until it expires.
        n.author = 0;
        dirty.notices.add(id);
        ctx.send(player, 'notice.end', { notice: id });
      },
      'notice.list': ({ player }) => void ctx.send(player, 'notice.list', { list: listFor(player) }),
      'notice.heard'({ notice: id, player, snr, rssi, from }) {
        const n = notices.get(id);
        if (!n || n.author === player || n.heard.has(player) || now() >= n.until) return;
        if (from && n.from !== from) {
          n.from = from;
          dirty.notices.add(id);
        }
        n.heard.set(player, now());
        dirty.heard.push({ notice_id: id, player_id: player, heard_at: now() });
        ctx.send(player, 'notice.heard', { notice: notice(n, player), signal: { snr, rssi } });
      },
      'contract.seen'({ contract, player }) {
        const c = contracts.get(contract);
        if (!c || (player !== c.author && player !== c.signer && player !== c.to) || c.seen[player] === c.state) return;
        c.seen[player] = c.state;
        save(c);
      },
      'contract.cancel'({ contract, player }) {
        const c = contracts.get(contract);
        if (c?.state === 'open' && c.author === player) end(c, 'cancelled');
        else if (c?.state === 'signed' && c.signer === player) fail(c);
      },
      'contract.collect'({ contract, player }) {
        const c = contracts.get(contract);
        if (!c) return;
        const parts = owed(c, player).flatMap((part) => {
          const box = c.boxes[part];
          delete c.boxes[part];
          return box ? [{ part, stacks: box.slots }] : [];
        });
        if (!parts.length) return ctx.toast(player, 'info', 'economy.contract.nothing');
        c.seen[player] = c.state;
        save(c);
        // What was brought to the stall comes from there, not from what the two of them had put at stake: the journal tells them apart.
        for (const { part, stacks } of parts) hand(player, stacks, 'economy.contract.collected', c.id, part === 'goods' ? { entity: c.stall } : { contract: c.id });
        // He stands there with his hands out.
        ctx.flush().catch(() => undefined);
      },
      async 'contract.full'({ contract, player }) {
        const c = contracts.get(contract);
        if (c?.state !== 'signed' || c.signer !== player || c.full || !('to' in c.terms)) return;
        // A full chest beside an empty one is no excuse.
        if ((await receives(ctx, c.author, c.terms.to, player, true)) || contracts.get(contract) !== c) return;
        c.full = true;
        save(c);
      },
      'contract.fell'({ player }) {
        for (const c of contracts.values()) if (c.author === player && c.state === 'signed' && c.terms.t === 'escort' && c.started) end(c, 'expired');
      },
      // What was put in a chest by hand can be taken out and put in again: only what `contract.prove` moves itself is counted.
      fact: () => undefined,
      async forget({ player }) {
        for (const n of notices.values()) if (n.author === player) drop(n);
          else n.heard.delete(player);
        for (const c of contracts.values()) {
          if (c.author !== player && c.signer !== player && c.to !== player) continue;
          if (c.state === 'open' && c.author === player) c.state = 'cancelled';
          if (c.state === 'signed') c.state = c.signer === player ? 'broken' : 'expired';
          // What is owed to him goes with his account, like his bag.
          for (const part of owed(c, player)) delete c.boxes[part];
          delete c.seen[player];
          if (c.author === player) Object.assign(c, { author: 0, by: FORGOTTEN, seen: { ...c.seen, 0: c.state } });
          if (c.signer === player) Object.assign(c, { signer: 0, signedBy: FORGOTTEN, seen: { ...c.seen, 0: c.state } });
          if (c.to === player) c.to = 0;
          save(c);
        }
        await ctx.db.query('DELETE FROM notice_receptions WHERE player_id = $1', [player]);
        await ctx.db.query('UPDATE stall_sales SET buyer = $2, buyer_id = 0 WHERE buyer_id = $1', [player, FORGOTTEN]);
        await ctx.db.query('UPDATE stall_sales SET owner_id = 0 WHERE owner_id = $1', [player]);
      },
    },
  });
  // shortcut: a walk through every notice at each opening of the list; an index by player beyond ten thousand of them.
  const listFor = (player: number): ServerMessages['notice.list']['list'] => [...notices.values()].filter((n) => n.author === player || n.heard.has(player)).map((n) => notice(n, player)).toSorted((a, b) => b.heardAt - a.heardAt).slice(0, 128);
}
