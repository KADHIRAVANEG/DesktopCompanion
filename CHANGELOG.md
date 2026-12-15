# Changelog

## Unreleased

- Validate IPC senders and settings, restrict model reads to approved files, and
  persist validated drag-and-drop imports in the app data directory.
- Debounce and atomically save preferences; recover windows after monitor changes;
  add monitor selection, position locking and configurable shortcuts.
- Add empty-area passthrough, preview cards with model metadata, procedural poses,
  quiet mode and an optional focus/break timer.
- Split loading, animation scheduling and interaction handling into modules; share
  in-flight loads and discard stale completions; pause explicitly while hidden.
- Add regression tests, Playwright Electron flows, cross-platform PR checks and
  reproducible demo/resource capture.

- Fix a crash when the last window closes; keep the tray application running.
- Add a lifecycle regression test and checks for pull requests and development branches.
- Document the feature → develop → main branching workflow.

## 0.1.1

- Keep the empty-state overlay hidden after an avatar loads.
- Prevent slower avatar loads from replacing a newer selection.
- Reject non-VRM drops and retain the saved avatar when parsing fails.
- Validate persisted settings and tolerate malformed window-drag messages.
- Resolve Vite paths correctly on Windows and remove reliance on config `__dirname`.
- Include the earlier lighting, Linux X11 transparency, shortcut, tray, and avatar-switching fixes since v0.1.0.
- Refresh setup, controls, troubleshooting, security scope, and release documentation.

## 0.1.0

- Initial release with seven bundled VRM avatars, tray controls, settings, cursor tracking, and builds for Windows, Linux, and macOS.
