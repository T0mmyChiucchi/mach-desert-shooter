---
trigger: always_on
---
# Mobile-First 3D WebGL Performance & Stability Rules

- Clamp incoming frame delta time (`Math.min(dt, 0.05)`) so mobile tab switches or lag spikes never explode physics.
- Zero per-frame heap allocations inside `update()`, `fixedUpdate()`, or `sync()`: reuse module-level scratch math objects and pre-allocated object pools for projectiles, enemies, and VFX.
- Use `THREE.InstancedMesh` for repeated props, projectiles, and enemy hulls to minimize mobile draw calls.
- Cap renderer pixel ratio to `Math.min(window.devicePixelRatio, 2)` and explicitly `.dispose()` geometries, materials, and textures on scene/renderer teardown.
- Use recycled procedural terrain chunks, exponential distance fog, and a floating-origin shift every ~1,000 meters to eliminate high-speed float jitter.
- Throttle HTML HUD updates (~15 Hz) via a single reusable snapshot object.
- Mobile UX hygiene: unlock Web Audio on the first user pointer/key gesture, and block browser pull-to-refresh/zoom gestures on the play area (`touch-action: none`, `user-select: none`, safe-area CSS insets).
