import type { ItemStack, Mail, MailTarget, ServiceName } from '@bml/shared';
import type { Core } from './core.ts';
import { checkStack } from './inventory.ts';

/** Delivers durable messages to what this process owns. Erasing is part of the next flush, with the effects. */
export class Mailbox {
  #core: Core;
  /** Handled, and not yet erased in PostgreSQL. */
  #handled = new Set<number>();
  #polling = false;
  /** Times the state was dropped. */
  #drops = 0;
  constructor(core: Core) {
    this.#core = core;
    core.bus.on<null>('mail', () => void this.poll());
  }

  send<K extends keyof Mail>(to: MailTarget, type: K, payload: Mail[K]): void {
    // Here, in the code of the sender: on arrival, the message would already be erased.
    for (const stack of (payload as { stacks?: ItemStack[] }).stacks ?? []) checkStack(stack);
    this.#core.persistence.queueMail(this.#core.ids.next(), to, type, payload);
  }

  async poll(): Promise<void> {
    if (this.#polling) return;
    this.#polling = true;
    const drops = this.#drops;
    const { db, world, hooks, services, persistence, log } = this.#core;
    try {
      const targets = [...[...world.players.keys()].map((id) => `player:${id}`), ...[...world.zones.keys()].map((id) => `zone:${id}`), ...services.running().map(({ name }) => `service:${name}`)];
      if (!targets.length) return;
      const { rows } = await db.query<{ id: number; target: string; type: keyof Mail; payload: never }>('SELECT id, target, type, payload FROM mail WHERE target = ANY($1) AND type = ANY($2) ORDER BY id LIMIT 500', [targets, [...hooks.mail.keys()]]);
      // Read before the drop, and perhaps handled since by a flush that was on its way.
      if (drops !== this.#drops) return;
      const present = new Set(rows.map((r) => r.id));
      for (const id of this.#handled) if (!present.has(id)) this.#handled.delete(id);
      for (const m of rows) {
        if (this.#handled.has(m.id)) continue;
        const [kind, key] = m.target.split(':') as ['player' | 'zone' | 'service', string];
        const to: MailTarget = kind === 'service' ? { service: key as ServiceName } : kind === 'zone' ? { zone: Number(key) } : { player: Number(key) };
        // It may have left during the query: whoever has it now will find the message.
        const here = 'player' in to ? world.players.get(to.player)?.frozen === false : 'zone' in to ? world.zones.has(to.zone) : services.running().some((s) => s.name === to.service);
        if (!here) continue;
        this.#handled.add(m.id);
        // Erased even if the handler fails: a poisoned message must not come back for ever.
        persistence.mailDone.push(m.id);
        this.#core.guarded(`mail ${m.type}`, () => hooks.mail.get(m.type)!(to, m.payload));
      }
    } catch (e) {
      log('warn', 'mail poll failed', { error: (e as Error).message });
    } finally {
      this.#polling = false;
    }
  }
  forget(): void {
    this.#handled.clear();
    this.#drops++;
  }
}
