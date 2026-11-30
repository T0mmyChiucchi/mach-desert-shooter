---
trigger: always_on
---
# Verification & Documentation Rules

- Query the `context7` MCP server whenever using Three.js or Vite 8 APIs you are not 100% certain about—never guess deprecated APIs.
- Before finishing any coding task, run and pass both checks:
  1. `npm run build` (must pass TypeScript + Vite build with zero errors).
  2. `grep -rnE "from ['\"]three|window\.|document\." src/domain/ || true` (must return zero matches; if `src/domain/` exists, any match is a failure to fix immediately).
- End each task with a brief list of changed files and exact desktop + mobile verification steps.
