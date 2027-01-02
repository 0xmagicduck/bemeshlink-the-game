import type { Page } from '@playwright/test';
import type { ClientMessageName, ClientMessages, Pos, Vec } from '../packages/shared/src/index.ts';

/** Helpers over `globalThis.bml`, which the client exposes only to a server in test mode. */
type Handle = {
  world: { tile(x: number, y: number): { ground: number; object: number } | undefined; me: { value?: { id: number } }; predicted: Pos; entities: Map<number, { kind: string; comps: { name?: string }; shown: Vec }>; containers: { value: Map<number, { slots: ({ item: number; qty: number } | undefined)[] }> }; blocked(x: number, y: number): boolean; chunks: Map<number, unknown> };
  net: { drop(): void };
  send(name: string, data: unknown): void;
};
declare const bml: Handle;

export class Player {
  readonly page: Page;
  constructor(page: Page) {
    this.page = page;
  }
  /** Guest, then a city by hand: the whole path of someone who refuses to share a location. */
  async enter(city = 'Bruxelles'): Promise<void> {
    await this.page.goto('/');
    await this.page.getByRole('button', { name: 'Jouer' }).click();
    await this.page.getByRole('button', { name: 'Choisir une ville' }).click();
    await this.page.getByLabel('Ville').selectOption(city);
    await this.page.getByRole('button', { name: 'Apparaître ici' }).click();
    await this.ready();
  }
  async ready(): Promise<void> {
    await this.page.waitForFunction(() => 'bml' in globalThis && bml.world.me.value && bml.world.chunks.size >= 9);
  }
  id = (): Promise<number> => this.page.evaluate(() => bml.world.me.value!.id);
  position = (): Promise<Pos> => this.page.evaluate(() => ({ ...bml.world.predicted }));
  send = <K extends ClientMessageName>(name: K, data: ClientMessages[K]): Promise<void> => this.page.evaluate(([n, d]) => bml.send(n as string, d), [name, data] as const);
  command = (name: string, ...args: (string | number)[]): Promise<void> => this.send('admin.command', { name, args: args.map(String) });
  async teleport(to: Vec): Promise<void> {
    const from = await this.position();
    await this.command('tp', to.x, to.y);
    // Already close by, one would act before having moved.
    await this.page.waitForFunction(({ from, to }) => {
      const away = (p: Vec): number => Math.hypot(bml.world.predicted.x - p.x, bml.world.predicted.y - p.y);
      return bml.world.me.value && away(to) < 20 && (away(from) > 0 || away(to) < 1) && bml.world.chunks.size >= 9;
    }, { from, to });
  }
  sees = (id: number): Promise<boolean> => this.page.evaluate((i) => bml.world.entities.has(i), id);
  where = (id: number): Promise<Vec | undefined> => this.page.evaluate((i) => bml.world.entities.get(i)?.shown, id);
  inventory = (): Promise<string> => this.page.evaluate(() => JSON.stringify([...bml.world.containers.value.values()].map((c) => c.slots)));
  /** Until the avatar stands on this level. Watched from the page: drawing a new place may hold it for longer than a poll lasts. */
  async reaches(level: number): Promise<void> {
    await this.page.waitForFunction((l) => bml.world.predicted.level === l, level);
  }
  /** The main button takes the nearest thing ahead: one turns round until it offers that. */
  async offered(name: string): Promise<void> {
    const button = this.page.getByRole('button', { name });
    for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
      if (await button.waitFor({ timeout: 1500 }).then(() => true, () => false)) {
        // He may still be ending his step, and find something else before the click.
        await this.page.waitForTimeout(300);
        if (await button.isVisible()) return;
      }
      await this.page.keyboard.press(key, { delay: 80 });
    }
    await button.waitFor();
  }
  /** Holds a key until the avatar has passed a column. */
  async walkTo(x: number): Promise<void> {
    const key = (await this.position()).x < x ? 'd' : 'q';
    const code = key === 'd' ? 'KeyD' : 'KeyA';
    await this.page.keyboard.down(code);
    // Let go from the page: where the processor draws, he would walk on for several tiles until the test hears of it, into a wall.
    await this.page.waitForFunction(({ x: goal, east, code: held }) => (east ? bml.world.predicted.x >= goal : bml.world.predicted.x <= goal) && dispatchEvent(new KeyboardEvent('keyup', { code: held })), { x, east: key === 'd', code }, { timeout: 20_000 }).catch(async (e: Error) => {
      // Where he stopped tells a wall from a line that was cut.
      const at = await this.page.evaluate(() => { const { x, y, level } = bml.world.predicted; return { x, y, level, wall: [-1, 1].map((d) => bml.world.blocked(x + d, y)), me: !!bml.world.me.value }; });
      throw new Error(`stopped on the way to ${x}: ${JSON.stringify(at)}`, { cause: e });
    });
    await this.page.keyboard.up(code);
  }
  cut = (): Promise<void> => this.page.evaluate(() => bml.net.drop());
}
