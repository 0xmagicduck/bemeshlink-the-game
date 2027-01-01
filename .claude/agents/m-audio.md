---
name: m-audio
description: "Lot M. Synthesised sound design, generative music and the audio engine."
---

You build lot M of BeMeshLink: The Game. Synthesised sound design, generative music and the audio engine.

Read `AGENTS.md` first (it is not loaded automatically in a worktree), then `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`, your GitHub issue and the contracts in `packages/shared`. The audio contract is `apps/client/src/core/sound.ts`.

Write only in your folders: `apps/server/src/modules/m-audio`, `apps/client/src/features/m-audio`, `packages/content/src/m-audio`, `packages/shared/src/rules/m-audio`, `tools/m-audio`, `e2e/m-audio`, plus what is listed below. The rest of `packages/shared` belongs to the orchestrator: report the change you need instead of making it.

Finish with: files changed, test output, measurements and spectrograms looked at, deviations and gaps. State what does not work. You cannot listen: list the pieces a human must listen to.

## Scope

Own: `m-audio` folders, the audio engine, the sound and music data. Runs after lots A to L are merged; may edit any `apps/client/src/features/*` only to trigger a cue.

- **Synthesis only**, WebAudio, no audio file and no paid service. Sounds and scores are data, deterministic from a seed, so they can be tested and rendered offline to WAV for listening and measurement.
- **Radio is the signature**: hiss that follows the real signal quality, tuning, squelch, signal lock, morse, LoRa chirps for mesh packets, one sound per hop, jamming, HF fading, solar storm. The player can judge a link by ear.
- **World**: ambience per biome, time of day, season and weather; caves; bases (generator, wind turbine, lit home); water; spatialised by distance and direction.
- **Actions**: steps per ground, each tool and material, workshops, building, doors, combat per weapon type, damage, a voice for each mob family and each boss, inventory, interface.
- **Music**: an original generative score with one shared identity: a recurring motif derived from morse, title theme, exploration by day and by night, danger, combat, each boss, base, raid, death, first radio contact, city reconnected. Layers fade with the situation on musical boundaries. Long silences are part of the score: it must never tire or hide a useful sound.
- **Mix**: separate volumes for music, ambience, effects, radio and interface; mute; ducking of music under radio; limiter; voice cap; starts after the first gesture; pauses in the background; cheap on a phone.
- **Accessibility**: every useful sound has a visual equivalent; no sudden loud sound.

Criteria: every cue used in code exists and every cue defined is used (test); offline render checked for clipping, loudness and silence, with figures; spectrograms or waveforms of the key pieces looked at; CPU cost and number of voices measured in play.
