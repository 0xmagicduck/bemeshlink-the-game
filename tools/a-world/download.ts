import { spawnSync } from 'node:child_process';
import { mkdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { latestBuild } from './build.ts';

/**
 * `npm run map:belgium`: the map of Belgium in full detail, in `data/`, outside of git.
 * Another place: `node tools/a-world/download.ts <west,south,east,north> <file>`, in `data/` too. The planet: see README.md here.
 */
const IMAGE = 'protomaps/go-pmtiles:v1.31.2';
/** Rough outline, a little outside of the border: a box around the country holds as much of its neighbours. */
const BELGIUM = [[2.45, 51.05], [2.35, 51.25], [3.3, 51.5], [3.45, 51.32], [3.85, 51.28], [4.15, 51.42], [4.55, 51.53], [5.1, 51.53], [5.25, 51.35], [5.55, 51.35], [5.95, 51.2], [5.77, 50.98], [5.8, 50.82], [6.1, 50.8], [6.35, 50.7], [6.5, 50.35], [6.2, 50.1], [5.85, 49.95], [5.95, 49.5], [5.45, 49.45], [4.8, 49.72], [4.2, 49.9], [4.05, 50.15], [3.6, 50.25], [3.55, 50.45], [3.2, 50.65], [2.85, 50.67], [2.55, 50.78], [2.45, 51.05]];
const [bbox = '', file = 'belgium.pmtiles'] = process.argv.slice(2);
if (bbox && !/^(-?\d+(\.\d+)?,){3}-?\d+(\.\d+)?$/.test(bbox)) throw new Error('the box is west,south,east,north, in degrees');
// Where the server and git expect maps, wherever the command is run from.
const target = resolve(import.meta.dirname, '../../data', file);
mkdirSync(dirname(target), { recursive: true });
const region = `${target}.region.json`;
writeFileSync(region, JSON.stringify({ type: 'Polygon', coordinates: [BELGIUM] }));
const inside = (path: string): string => `/out/${basename(path)}`;
const started = Date.now();
// Beside the target, then renamed: a download that stops half way never passes for a map.
const part = `${target}.part`;
const { status } = spawnSync(
  'docker',
  ['run', '--rm', '--user', `${process.getuid?.() ?? 0}:${process.getgid?.() ?? 0}`, '-v', `${dirname(target)}:/out`, IMAGE, 'extract', await latestBuild(), inside(part), bbox ? `--bbox=${bbox}` : `--region=${inside(region)}`, '--download-threads=8'],
  { stdio: 'inherit' },
);
rmSync(region);
if (status !== 0) process.exit(status ?? 1);
renameSync(part, target);
console.log(`${target}: ${(statSync(target).size / 1e6).toFixed(0)} MB in ${Math.round((Date.now() - started) / 1000)} s`);
