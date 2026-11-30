---
trigger: always_on
---
# Architecture & Scope Guardrails

- Enforce strict Clean Architecture boundaries under `src/`:
  - `src/domain/`: Pure TypeScript ONLY. Zero imports of `three`, `window`, `document`, DOM, or Web Audio APIs. Holds entities, math/physics logic, terrain height formulas, event types, and port interfaces.
  - `src/application/`: Fixed-timestep simulation (`60 Hz`), object pools, floating origin, gameplay systems, state machine, throttled HUD snapshot, and synchronous `EventBus`. May import ONLY `src/domain/`.
  - `src/engine/`: Infrastructure adapters for Three.js rendering, desktop/mobile input, and Web Audio.
  - `src/ui/`: Responsive HTML/CSS HUD, menus, and mobile touch controls.
  - `src/composition/`: Startup DI wiring (`main.ts` / container).
- Communication split:
  - Read continuous 60–120 Hz state (positions, velocities, FOV) directly from simulation state in the renderer—never route per-frame updates through `EventBus`.
  - Use `EventBus` strictly for discrete gameplay events (kills, damage, Mach threshold, floating-origin shifts, state changes).
- Phase-2 readiness (strict YAGNI — reserve shapes/interfaces ONLY, do NOT implement Phase 2 gameplay yet):
  1. Keep `Player` separate from `Vehicle` (`activeVehicleId` link).
  2. Support deterministic flattened POI coordinates inside the terrain height service.
  3. Tag world actors with `Faction` (`Raider` | `Wildlife` | `Neutral`) and swappable AI behavior.
  4. Keep the input port mode-aware with neutral actions (`moveX`, `moveY`, `primaryAction`, `secondaryAction`, `interact`, `pause`).
- Code hygiene:
  - Never use `any`, `as any`, `@ts-ignore`, or `@ts-expect-error` to silence compiler errors.
  - Keep files focused and modular (avoid >350-line God-files).
  - Do not install new npm packages without asking first.
