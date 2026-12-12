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

Fights are spectator matches: you build the bot, then your bot and the opponent fight on their own (AI against AI), shown like a televised prize fight. There are no fight controls for the player.

- There is no pre-fight style choice. The VS screen is a **tale of the tape**: both bots with maker, key stats and the specials of their fists and legs. During the fight you can shout **coach yells** (Attack, Defend, Head, Body, Arms, Legs, Special) from the corner panel; they nudge the AI for a few seconds without taking control.
- During the fight: **1x / 2x** speed, **SKIP** (fast-forwards to the result), and **Pause** (`P` or `Esc`). Keyboard shortcuts: `F` cycles speed, `S` skips.
- A fight is 3 rounds of 60 s with a 5 s corner break (stat card plus a replay of the round's best moment). A KO ends it at once, otherwise the judges decide on damage.

## Dev tools

URL params: `?scene=garage|fight|...` jumps into a dev scene, `?screen=<id>` opens a UI screen, `?quality=low|med|high`, `?dpr=0.6`, `?dynres=0`.
Rendering: `?res=auto|performance|balanced|sharp` (same as Settings > Resolution, persisted as `bb.resolution`), `?debug=1` shows tier, effective resolution (WxH, effective DPR, scale), AA and the governor's effect level. `scene=globe` is the world map on its own (`&lon=&lat=&dist=&demo=1`). Graphics review tools: `node tools/gfxshot.mjs <name> "<query>" [w h dpr]` and `node tools/camshots.mjs <tag> "<query>" [w h dpr] --shots master,hero --dmg 0.7 --detach armL` (serve a production build on port 5711).
In the console, `window.__bb` exposes `goto(screen)`, `save.reset()`, `save.grantCredits(n)`, `save.grantAll()`, `save.unlockAll()`, `quickMatch({ a, b, styleA, styleB, difficulty, seed })`, `getState()`, `skipTo('victory')`, `setTimeScale(n)`, `step(n)`, `freeze(true)` and more. A fight can be opened directly with `?scene=fight&a=kodiak&b=zephyr&styleA=brawler&styleB=outboxer&seed=7`.
Playwright helpers live in `tools/` (`uishots.mjs`, `playthrough.mjs`, `interact.mjs`); screenshots go to the gitignored `tools/shots/`.

## Android APK

Every push to any branch runs the `Android APK` workflow (`.github/workflows/android.yml`). Open the run in the GitHub Actions tab and download the `battlebots-apk` artifact, which contains `app-debug.apk`. Enable "install unknown apps" on the phone and sideload it.

Local build (needs the Android SDK and JDK 21): `npm run build && npx cap sync android && cd android && ./gradlew assembleDebug`. Capacitor CLI 9 requires Node 24.

## Web build

Pushes to `main` and `claude/**` publish a playable build to GitHub Pages at https://jpcpais01.github.io/BattleBots-release/ (the Vite `base` comes from the `VITE_BASE` env var, `./` by default).
