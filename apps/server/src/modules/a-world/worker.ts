import { parentPort, workerData } from 'node:worker_threads';
import { type Surface, generate } from './generate.ts';
import { WorldMap } from './map.ts';
import { drawOverview } from './overview.ts';

/** Generation runs here, in its own thread: the simulation never waits for it. */
export type Job = { zone: number } | { z: number; x: number; y: number };
export type Done = { ok: true; result: Surface | Uint8Array } | { ok: false; error: string };
export type Setup = { files: string[]; seed: number };
export type Warning = { warn: string; fields: Record<string, unknown> };

const { files, seed } = workerData as Setup;
const port = parentPort!;
const map = WorldMap.open(files, (warn, fields) => port.postMessage({ warn, fields } satisfies Warning));

// One at a time: the other side keeps the queue, and what is urgent overtakes there.
port.on('message', (job: Job) => void run(job));
async function run(job: Job): Promise<void> {
  try {
    if ('zone' in job) {
      const result = await generate(await map, job.zone, seed);
      port.postMessage({ ok: true, result } satisfies Done, [result.ground.buffer, result.objects.buffer, result.biomes.buffer] as ArrayBuffer[]);
    } else port.postMessage({ ok: true, result: await drawOverview(await map, job.z, job.x, job.y) } satisfies Done);
  } catch (e) {
    port.postMessage({ ok: false, error: String((e as Error).stack) } satisfies Done);
  }
}
