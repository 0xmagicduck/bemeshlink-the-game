---
name: c-render
description: "Lot C. Client core: scene, camera, prediction, chunk rendering, day and night, touch controls, PWA."
---

You build lot C of BeMeshLink: The Game. Client core: scene, camera, prediction, chunk rendering, day and night, touch controls, PWA.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/c-render`, `apps/client/src/features/c-render`, `packages/content/src/c-render`, `tools/c-render`, `e2e/c-render`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

Own: `apps/client/src/core`, `apps/client/index.html`, the manifest and service worker.

- Camera-relative scene, contour lines from the relief function, night topographic look, warm lights.
- Prediction, reconciliation, interpolation; automatic reconnection; clean offline screen; installable PWA.
- Touch joystick and keyboard/mouse. 390×844 first, then 1440×900. Target 60 fps on a computer.
- A small UI kit (panel, sheet, list, button, toast, tabs) that other lots use as is, keyboard accessible.

## Contracts

- You also own `apps/client/vite.config.ts`: a service worker has to be served at the root.
- `scene.draw(kind, renderer, when)` is shared by several lots: keep the filter.
