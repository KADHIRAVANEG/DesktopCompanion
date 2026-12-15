# Desktop-Companion

> Open-source desktop mate (VRM mascot) — transparent, frameless, always-on-top.
> Built with **Electron + three.js + @pixiv/three-vrm**. Runs on Windows, Linux, and macOS.

Ships with **7** preset avatars bundled inside the app — no external downloads.
Users can also load their own `.vrm` file from Settings or simply drag and drop it onto the mascot!

## Features

- 🖥️ **Always-on-top & Frameless:** Floats over your active windows (toggleable in Settings).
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

Development follows `feature/*` → `develop` → `main`; release tags are created on `main`.

See [CONTRIBUTING.md](./CONTRIBUTING.md) and [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).
Security issues: [SECURITY.md](./SECURITY.md).

## Controls and troubleshooting

Drag the avatar to move it; right-click to open Settings. `Ctrl/Cmd+Shift+M` also opens Settings, including when click-through is enabled. Escape hides the mascot; use the tray to show it again or quit. Settings control scale, window size, FPS, always-on-top, and mouse passthrough. Launch at login depends on platform support in packaged builds.

On Linux, transparency needs a compositor. When `DISPLAY` is available the app uses X11/XWayland; install XWayland for Wayland desktops. If an avatar fails to load, choose another preset or a valid `.vrm` file.

See [CHANGELOG.md](./CHANGELOG.md) for release changes and [build/PLATFORMS.md](./build/PLATFORMS.md) for packaging details.
