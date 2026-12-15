# Validation and performance

Run on Node.js 22.12 or later:

```sh
npm ci
npm run check
npm run test:e2e
npm run demo
```

`check` checks JavaScript syntax, runs 20 regression tests and builds both renderer
pages. The regression tests exercise settings validation, approved-file access,
VRM validation, monitor recovery, IPC senders, debounced persistence, shortcuts,
load races, animation scheduling, poses and focus deadlines. Main-process tests
run the actual entry point with an Electron API fixture; they do not prove native
window-system behaviour.

`test:e2e` launches the real Electron app with Playwright and an isolated temporary
profile. It covers avatar previews and selection, live size changes, persistence
across restart, position lock, invalid IPC requests, navigation blocking,
visibility notifications and focus controls. On Linux, a display and compositor
are needed for normal use; CI uses Xvfb with software WebGL. No standalone
Playwright browser download is necessary for Electron tests.

`demo` records the running application as an animated GIF, captures the settings
window, and samples CPU percentage and working-set memory for all app processes
at 30 FPS, first visible and then hidden. It writes `companion.gif`, `settings.png`
and `metrics.json` into `test-results/demo`. CI uploads these with the test report
as the `electron-test-results` artifact. CI software-rendering numbers are not
representative of a laptop GPU: repeat on the target machine and compare the
same model, FPS, resolution and power settings. No unmeasured CPU/RAM claims are
made in the README.

Desktop launch in the development workspace was blocked by its restriction on
Unix-domain sockets. Local regression/build results and native CI results must
therefore be reported separately.

## Manual platform checks

- Windows/macOS/Linux: visible tray, model alpha, drag, lock, full passthrough,
  empty-area passthrough, hotkey conflicts, hide/show and quit.
- Plug/unplug a secondary monitor and change its DPI/work area. Reset position
  and monitor selection should leave the entire window accessible.
- Test Wayland/XWayland and a Linux compositor. Empty-area passthrough uses mesh
  hit tests, so alpha holes inside a mesh's textures may still receive clicks.
  Full passthrough is available when all mouse input should reach applications.
- Windows/macOS packaged builds: enable/disable launch at login and sign in again.
  Linux users configure autostart through their desktop's startup settings.
- Switch rapidly between presets and imported models; change scale/FPS during
  loading; hide during loading; import invalid, oversized and external-resource
  GLBs. Failed loads should preserve the last working model and show a message.
