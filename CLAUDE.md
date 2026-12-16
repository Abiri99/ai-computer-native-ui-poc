# Mana Native UI PoC: instructions for coding agents

This app renders a screen described in **`ui/surface.json`** with native React Native views and re-reads the file every second. Your main job here is usually to **design screens by editing that file**, not to change the app.

## Designing a screen

1. Read `docs/SURFACE_SPEC.md` (the complete format) and skim `examples/` for idiomatic surfaces.
2. Write the screen to `ui/surface.json`. Keep `"version": 1`. Use a new `id` for a new screen; keep the `id` when revising one so the user's running state survives. Bump `stateVersion` when you change the initial `state` and want it reloaded.
3. Run `npm run validate`. Fix every error and warning; messages name the exact path.
4. If the user has the simulator or emulator open, take a screenshot and look at it before saying it is done:
   - iOS: `npm run shot:ios`
   - Android: `npm run shot:android`
   Both print the PNG path under `screenshots/`. Check spacing, text wrapping, contrast and that nothing overlaps the status bar or the **live** dev pill (bottom left) or the **Ask AI** button (bottom right).
5. Save screens worth keeping as `examples/<name>.json` (`npm run use <name>` loads one back).

Design one responsive surface: use `wrap`, `minWidth`/`maxWidth` and the read-only `screen` variable (`screen.size` is `compact` or `regular`) so it works from phone to iPad. On a phone: one column, 16–24 pt side padding, 44 pt minimum tap targets, real-looking content, a single accent color. Express behavior with state, conditions and actions; there is no way to run code from a surface.

## Changing the renderer

Only when a screen needs something the spec cannot express. Add the node/action to `src/surface/validate.ts` (schema and messages), `src/renderer/Renderer.tsx` or `src/surface/actions.ts` (behavior), `docs/SURFACE_SPEC.md`, and a test in `tests/`. Then run `npm run check`. Keep the format declarative.

## Layout

- `server/ui-server.ts`: serves the file at `http://<mac>:8787/surface` with an ETag; validates on every change.
- `src/surface/`: platform-free schema, validator, expressions, actions, state merging (shared by server, app and tests).
- `src/renderer/`: JSON → native views. `src/live/`: polling, dev panel, state host, demo driver.
- `server/agent.ts` + `agent/recipes/`: the in-app agent (`/agent/*`). Today it replays pre-generated surfaces chosen by keyword; swap `generate` for a model call to make it live.
- `src/agent/AgentPanel.tsx`: the **Ask AI** chat in the app.
- `npm run demo [-- --record]` plays the scripted demo (taps are injected by `src/live/DemoRunner.tsx`); `python3 scripts/compose_video.py` turns `demo-out/phone.mov` + `timeline.json` into `demo-out/demo.mp4`.

This is an Expo SDK 58 project; see `AGENTS.md` for Expo-specific rules (use `npx expo install` for dependencies). It does not use Expo Router.
