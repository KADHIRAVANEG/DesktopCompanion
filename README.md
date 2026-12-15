# Desktop-Companion

> Open-source desktop mate (VRM mascot) — transparent, frameless, always-on-top.
> Built with **Electron + three.js + @pixiv/three-vrm**. Runs on Windows, Linux, and macOS.

Ships with **7** preset avatars bundled inside the app — no external downloads.
Users can also load their own `.vrm` file from Settings or simply drag and drop it onto the mascot!

## Features

- 🖥️ **Always-on-top & Frameless:** Floats over your active windows (toggleable in Settings).
- 🎨 **Preview before applying:** Avatar cards, a 3D preview, loading feedback and embedded author/usage metadata.
- 🪟 **Desktop controls:** Click through empty areas, ignore all mouse input, lock position, move between monitors and reset off-screen windows.
- 🌙 **Character behaviour:** Idle, wave, sit, sleep and happy poses, plus quiet mode.
- ⏱️ **Focus companion:** Optional focus/break sessions with pause/resume and quiet reminders.
- 🖱️ **Cursor Tracking:** The mascot's head subtly follows your mouse cursor.
- 💨 **Low Power Consumption:** Caps FPS and pauses rendering entirely when minimized or hidden.
- 🎭 **Relaxed A-Pose:** VRM avatars automatically assume a natural A-pose upon loading (no stiff T-poses).
- 🐧 **Linux Transparency:** Built-in support for transparent visuals on Linux compositors.
- ⚙️ **Drag & Drop:** Instantly load new `.vrm` files by dragging them onto the window.

## Download

Grab the latest build from [Releases](https://github.com/KADHIRAVANEG/DesktopCompanion/releases):

- **Windows** — `DesktopCompanion-win32-x64.zip`
- **Linux** — `DesktopCompanion-linux-x64.tar.gz`
- **macOS** — `DesktopCompanion-darwin-universal.zip` (Intel + Apple Silicon)

### Extract and launch `DesktopCompanion` (`.exe` on Windows, `.app` on macOS).

## Build from source

```bash
npm ci
npm start                         # build and launch locally
npm run electron:package:win       # or :linux / :mac
```

Use Node.js 22.12 or newer and npm. Run packaging on the target operating system; macOS universal builds require macOS.

Output lands in `electron-release/DesktopCompanion-<platform>-<arch>/`.
See [`build/PLATFORMS.md`](./build/PLATFORMS.md) for per-OS notes.

## Project layout

```
DesktopCompanion/
├── main.cjs          # Electron main process
├── lib/              # Settings, avatar-file policy and focus timer
├── tests/            # Regression and Electron integration tests
├── preload.cjs       # Context-isolated IPC bridge
├── renderer/         # Vite bundle (mascot + settings)
│   └── public/avatars/*.vrm   # Bundled preset avatars
├── build/            # Build & platform notes
└── .github/          # Workflows, issue/PR templates
```

## Adding your own VRM

Drop any `.vrm` into `renderer/public/avatars/` before building and it appears
in Settings → Preset avatar. Users can also pick a custom file at runtime
via tray → "Choose VRM…".

## Contributing

See the [project TODO and roadmap](./TODO.md) for planned animation, movement and system-reaction features. Each feature is built on its own branch when work begins.

Development follows `feature/*` → `develop` → `main`; release tags are created on `main`.

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
Security issues: [SECURITY.md](./SECURITY.md).

## Quality checks and demo

```sh
npm run check       # syntax, regression tests, renderer build
npm run test:e2e    # Playwright against the real Electron application
npm run demo        # animated GIF, settings screenshot and resource samples
```

Pull requests run checks on Windows, Linux and macOS, plus Electron integration
on Linux. The `electron-test-results` CI artifact includes reports and, when the
demo capture completes, a GIF, screenshot and measured CPU/memory samples.
See [validation and performance](./docs/VALIDATION.md) for reproduction and limits.

## Avatar attribution

Bundled avatars have separate model terms. See [avatar attribution](./docs/AVATAR_ATTRIBUTION.md)
for the metadata supplied by their authors and the source/permission details still
needing confirmation. Settings displays this metadata before applying a model.

## Controls and troubleshooting

Drag the avatar to move it; right-click to open Settings. The default `Ctrl/Cmd+Shift+M` shortcut also opens Settings, including when click-through is enabled. Escape hides the mascot; use the tray to show it again or quit. Settings control scale, window size, FPS, always-on-top, and mouse passthrough. Change the shortcut in Settings if another app already uses it. Launch at login is available in packaged Windows and macOS builds; Linux users can use their desktop’s Startup Applications.

On Linux, transparency needs a compositor. When `DISPLAY` is available the app uses X11/XWayland; install XWayland for Wayland desktops. If an avatar fails to load, choose another preset or a valid self-contained `.vrm` under 64 MiB. Dropped models are copied into the app’s data folder for use after restart. Empty-area passthrough uses mesh hit tests; transparent holes within model textures may still receive clicks. Use full passthrough when needed.

See [CHANGELOG.md](./CHANGELOG.md) for release changes and [build/PLATFORMS.md](./build/PLATFORMS.md) for packaging details.
