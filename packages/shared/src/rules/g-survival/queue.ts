/** A queue of work. Only the first job runs: when it started and how long one piece takes tell everything, present or not. */
export type Job = { recipe: string; times: number; unitMs: number; startedAt: number; /** Who asked for it: the experience is his */ by: number };
export const MAX_TIMES = 99;

/**
 * Takes what is finished at `now` out of the queue, piece by piece. `put` keeps a piece, or answers false when there is no room: the work waits.
 * A piece that waited is the last one: the time lost is not caught up.
 */
export function advanceQueue(jobs: Job[], now: number, put: (job: Job, at: number) => boolean): boolean {
  let changed = false;
  for (let job = jobs[0]; job && job.startedAt + job.unitMs <= now; job = jobs[0]) {
    const at = job.startedAt + job.unitMs;
    if (!put(job, at)) {
      job.startedAt = now - job.unitMs;
      return changed;
    }
    changed = true;
    job.times--;
    job.startedAt = at;
    if (job.times > 0) continue;
    jobs.shift();
    if (jobs[0]) jobs[0].startedAt = at;
  }
  return changed;
}
/** A machine without current: everything is late by as much. */
export const delayQueue = (jobs: Job[], ms: number): void => void (jobs[0] && (jobs[0].startedAt += ms));
/** When each job starts and ends, for whoever looks at it. */
export function schedule(jobs: readonly Job[]): { startedAt: number; endsAt: number }[] {
  let at = jobs[0]?.startedAt ?? 0;
  return jobs.map((j) => ({ startedAt: at, endsAt: (at += j.unitMs * j.times) }));
}
