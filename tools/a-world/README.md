# Maps

The server reads the ground from PMTiles files of [Protomaps](https://protomaps.com), made from OpenStreetMap data, [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL. It takes the first one that knows a place: `BML_MAP_FILE` (default `data/belgium.pmtiles`), then the extract of the repository, then the generator invents. Measured on 2027-01-01:

| Map | Command | Size | Time | Where |
|---|---|---|---|---|
| Starting cities and test places | `npm run map:extract` | 19 MB | 2 to 3 minutes | `apps/server/src/modules/a-world/map.pmtiles`, in git |
| Belgium | `npm run map:belgium` | 885 MB (929 MB transferred) | 292 s | `data/`, never in git |
| Another rectangle | `npm run map:belgium -- <west,south,east,north> <file>` | Tokyo, 10 by 13 km: 20 MB | 16 s | `data/<file>` |
| The planet | see below | 141 GB | some 12 hours at the speed of Belgium | on the server |

`map:belgium` runs the `pmtiles` tool in Docker. Choose the map before the first start of a world and keep it: another one moves walls and roads under what players have built. The world remembers the map and the seed it was first drawn from (table `world_map`). When they differ, each start writes the error `not the map or the seed this world began with` in the log, and goes on: put the first map back, or accept the damage with `UPDATE world_map SET print = ...`, or more simply by deleting its row.

## The planet

A server only needs the file, no tile service: zones are read by byte range, and memory does not grow with the size of the map. On a disk with 150 GB free:

```
curl -fC - -o data/planet.pmtiles https://build.protomaps.com/<yyyymmdd>.pmtiles
BML_MAP_FILE=/app/data/planet.pmtiles docker compose up -d
```

`<yyyymmdd>` is a build listed on https://maps.protomaps.com/builds (they are deleted after some days; `-C -` resumes a download). Zoom 15 is required: a planet cut at a lower zoom has no separate houses. The whole file was never downloaded here: its size is that of the build of 2026-12-31 (140 683 064 253 bytes), and the time is computed. What was tried is the same file read by ranges over HTTP, which is how the three other maps of this page are made.

## Changing the extract

The list of places is at the top of `extract.ts`, what is kept of a tile in `archive.ts`. The whole world is there at zooms 0 to 5, the country around each place at 8 and 9 for the atlas, and the ground at 15. Each build replaces a 19 MB file in git for ever: change it rarely. The golden test then has to be read again and accepted (`npx vitest run --project unit generate -u`).
