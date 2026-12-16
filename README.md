# Mana Native UI (proof of concept)

A React Native app that renders generated UI **natively, without a WebView**, and updates it live. The screen is a JSON file (`ui/surface.json`). Edit it (or ask Claude to), and the app on the iOS simulator or Android emulator changes within a second while keeping its state.

It tests one question from the Mana Mobile proposal: can Mana describe new screens and behaviors as data, and have a shipped native renderer show them well, without an app release?

## Run it on your Mac

Requirements: Node 22.13+ on the Node 22 line (the sandbox used 22.23.4), and Xcode with an installed iOS Simulator runtime and/or Android Studio with an Android Virtual Device. Open the project folder in your coding agent.

```bash
bash scripts/setup.sh  # installs locked dependencies and runs all checks
npm run ui          # terminal 1: serves ui/surface.json on :8787
npm run ios         # terminal 2: opens the iOS Simulator (or: npm run android)
```

Keep both terminals running. Boot a simulator in Xcode or an emulator in Android Studio if Expo cannot find one. Use an Expo Go build compatible with SDK 58. The app normally finds the surface server automatically. If it says **Waiting for the surface server**, first try `curl -fsS http://localhost:8787/health` on your Mac (expect `ok`), then restart Expo with an explicit address if needed:

```bash
EXPO_PUBLIC_SURFACE_URL=http://127.0.0.1:8787/surface npm run ios
# Or, on the standard Android Studio emulator:
EXPO_PUBLIC_SURFACE_URL=http://10.0.2.2:8787/surface npm run android
```

The file server is for local development and has no authentication. Use sample data on a trusted network; don't expose the port publicly.

## Start here: instructions for your coding agent

> Read this README and `CLAUDE.md`. Run `bash scripts/setup.sh`, start the surface server and Expo, and run the simulator acceptance checklist below, then design one new screen using `docs/SURFACE_SPEC.md`. Edit only `ui/surface.json` for the initial experiment. Validate it, capture simulator screenshots, and report what passed, failed, or was blocked. Do not treat a web preview or an Expo bundle as a native test.

Save a copy of `ui/surface.json` first: `npm run use …` replaces that file. Keep the app open throughout the tests. The goal is to change only the data file, not the app bundle or the renderer.

| Test | What to do | Pass condition |
| --- | --- | --- |
| Baseline | `npm run use tasks`. Open the screen, tap **All**, and check **Book the dentist**. | The app starts on the simulator and the count changes from 2 of 6 to 3 of 6. |
| Live layout with state | Edit the visible “Today” heading or group label in `ui/surface.json`. Keep `id` and `stateVersion` unchanged. | New text appears after a poll or two, with no reload. **All** remains selected and the task stays checked. |
| Invalid-edit recovery | Temporarily set a node `type` to `not-a-component`, then fix it. | The previous screen and state remain visible; a validation message appears, then clears after you fix the file. |
| Native interaction | `npm run use storyboard`. Drag a card, then try `npm run use sampler` and type into its filter. | The card follows the gesture and stays where it was dropped; the text input and filtered list are usable. |
| Model-authored screen | Ask your agent to build a habit tracker with a quick-add field and a tappable habit list. Run `npm run validate` and use the screen. | It works without renderer changes, fits the phone, and has at least one action that changes state. Record any behavior the format could not express. |

Use `npm run shot:ios` or `npm run shot:android` to capture screenshots under `screenshots/`. Inspect the images for clipping, contrast, keyboard overlap and readable tap targets. Repeat on the other platform if available. Report OS/device model, SDK version, commands, observed update time, screenshots, and any blockers. Restore your initial file after testing, or save the new screen in `examples/` before restoring.

**Verification so far:** TypeScript checks, eight automated tests, and the iOS/Android Expo bundle exports passed in the sandbox. A browser preview verified live edits, state preservation, and invalid-edit recovery. Native simulator/emulator behavior has not yet been verified.

## Try it

- Switch screens: `npm run use tasks`, `npm run use storyboard`, `npm run use sampler`.
- Tap **Ask AI** (bottom right) and ask for an app, e.g. "Build me a reading list with shelves in a sidebar", then "Make it a dark dashboard with stats cards". The server plans, generates, validates and publishes a new surface; the app switches to it and keeps your data. The generator replays surfaces in `agent/recipes/` picked by keyword; it is not connected to a model yet.
- Edit `ui/surface.json` by hand, then open the green **live** pill in the bottom left to see the version, errors and warnings, reset state, or pause polling.
- Ask Claude Code in this folder for a screen, e.g. *"Design a habit tracker with a weekly streak grid and a quick-add field."* `CLAUDE.md` tells it the format, how to validate, and how to screenshot the simulator to check its own work.
- Break the file on purpose. The app keeps the last valid screen and shows what is wrong.

## How it works

```
ui/surface.json ──► server (validates, ETag) ──► app polls every 1s ──► validates again ──► native views
```

- **Format**: `docs/SURFACE_SPEC.md`. Nodes (stack, text, list, board, input…), state, templates, conditions, and typed actions (`set`, `toggle`, `append`, `remove`, …). No code is downloaded or executed.
- **State** lives in the app and survives edits of the same surface (`id`), so you can tick a few tasks, ask for a new layout, and see it applied to the same data.
- **Safety**: invalid files never replace a working screen; limits on size, node count and depth.

## Checks

```bash
npm run check       # typecheck, unit tests, validate all examples
npm run demo        # play the agent demo in the open app (add -- --record to capture demo-out/phone.mov)
python3 scripts/compose_video.py   # build demo-out/demo.mp4 from the recording and its timeline
```

## What this proves, and what it doesn't

If generated screens consistently look right and behave correctly on both emulators, it shows that Mana can drive native mobile UI from data that updates without a release, and that a model can author it reliably from a spec.

It does not yet show: parity with Mana's existing React UserDivs (those keep running in a WebView), reading and writing real workspace data with permissions, offline behavior, performance on real devices with large surfaces, full accessibility, or App Store review of the final distribution model. Those are the next tests.
