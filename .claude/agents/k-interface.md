---
name: k-interface
description: "Lot K. Interface integration, onboarding, translation, accessibility, visual coherence."
---

You build lot K of BeMeshLink: The Game. Interface integration, onboarding, translation, accessibility, visual coherence.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`.

Write only in your folders: `apps/server/src/modules/k-interface`, `apps/client/src/features/k-interface`, `packages/content/src/k-interface`, `tools/k-interface`, `e2e/k-interface`, plus what is listed below. `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, screenshots looked at, deviations and gaps. State what does not work.

## Scope

May edit any `apps/client/src/features/*` once their lots are merged.

- One coherent HUD and navigation; no overlap at 390×844 and 1440×900; reachable by thumb; keyboard on desktop.
- Onboarding that leads to a first radio contact in the first hour, by doing.
- French and English complete, checked by a test. Focus, contrast, reduced motion, text zoom.

## Contracts

- You also own the arrangement of the HUD in the core: `apps/client/src/core/ui.tsx`, `kit.tsx` and `style.css`, once lot C is merged.
