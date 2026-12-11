# BATTLEBOTS

A 3D mobile robot-boxing game. Build a bot from six slots of maker parts (Kodiak, Zephyr, Talon, Volta, Aegis, Scrapyard), then fight your way through seven world-tour cups, from a rusty Detroit warehouse to a lunar dome. Everything is procedural: voxel-style bots, arenas, a holographic globe and all audio are generated at runtime, with no model, texture or sound assets.

Stack: Three.js (WebGL2) + TypeScript + Vite, shipped to Android with Capacitor. The design source of truth is `docs/DESIGN.md`.

## Run it

```
npm ci
npm run dev        # http://localhost:5173 (also on your LAN, for phone testing)
npm run build      # typecheck + production build into dist/
```

Open the page and tap anywhere on the title screen. Play, pick a cup on the globe, then fight. Losing a cup attempt costs nothing and retrying is free.

The game saves to `localStorage` (Capacitor Preferences on Android). `?reset=1` wipes the save.

## Controls

- Touch: left thumb is the joystick, right side has JAB, HEAVY, KICK, SPECIAL, DODGE and BLOCK buttons.
- Keyboard: `WASD` or arrows move, `J` jab, `K` heavy, `L` kick, `U` special, `Space` block, `Shift` dodge, `Esc` or `P` pauses.
- Gamepad is supported.

## Dev tools

URL params: `?scene=garage|fight|...` jumps into a dev scene, `?screen=<id>` opens a UI screen, `?quality=low|med|high`, `?dpr=0.6`, `?dynres=0`.
In the console, `window.__bb` exposes `goto(screen)`, `save.reset()`, `save.grantCredits(n)`, `save.grantAll()`, `save.unlockAll()`, `setAutoPlay(true)`, `skipTo('victory')` and more.
Playwright helpers live in `tools/` (`uishots.mjs`, `playthrough.mjs`, `interact.mjs`); screenshots go to the gitignored `tools/shots/`.

## Android APK

Every push to any branch runs the `Android APK` workflow (`.github/workflows/android.yml`). Open the run in the GitHub Actions tab and download the `battlebots-apk` artifact, which contains `app-debug.apk`. Enable "install unknown apps" on the phone and sideload it.

Local build (needs the Android SDK and JDK 21): `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`. Capacitor CLI 9 requires Node 24.

## Web build

Pushes to `main` and `claude/**` publish a playable build to GitHub Pages at https://jpcpais01.github.io/BattleBots-release/ (the Vite `base` comes from the `VITE_BASE` env var, `./` by default).
