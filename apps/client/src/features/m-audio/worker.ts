import { type Job, produce } from './bank.ts';

addEventListener('message', ({ data }: MessageEvent<{ id: number; job: Job }>) => {
  const sides = produce(data.job);
  (postMessage as (message: unknown, transfer: Transferable[]) => void)({ id: data.id, sides }, sides.map((x) => x.buffer));
});
