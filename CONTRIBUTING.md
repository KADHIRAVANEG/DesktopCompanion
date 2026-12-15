# Contributing to DesktopCompanion

Thanks for helping build an open desktop mate! 💙

## Quick start

```bash
git clone https://github.com/KADHIRAVANEG/DesktopCompanion.git
cd DesktopCompanion
npm ci
npm run check
npm start
npm run electron:package:win      # or :linux / :mac
```

Output goes to `electron-release/DesktopCompanion-<platform>-<arch>/`.

## Project layout

```
DesktopCompanion/
├── main.cjs          # Electron main process (window, tray, IPC, settings)
├── preload.cjs       # Context-isolated bridge exposed as window.companion
├── renderer/         # Standalone Vite bundle (mascot + settings windows)
│   ├── index.html
│   ├── mascot.js     # three-vrm scene, idle animation, cursor look-at
│   ├── settings.html
│   ├── settings.js
│   ├── public/avatars/*.vrm   # Bundled preset avatars (ship inside the app)
│   └── vite.config.mjs
├── build/            # Build & platform notes
└── .github/          # Workflows, issue/PR templates
```

## Branching workflow

- `main` contains release-ready code. Release tags belong on this branch.
- `develop` integrates changes for the next release.
- Each feature or fix gets its own branch from `develop`: `feature/avatar-controls` or `fix/avatar-loading`.
- Track planned work in [TODO.md](./TODO.md). Create a separate branch when starting each feature, and update its checklist as part of the implementation after validation.
- Open pull requests from feature and fix branches into `develop`. Run `npm run check` before merging.
- Promote `develop` to `main` through a release pull request. Avoid direct feature commits to either shared branch.

```bash
git switch develop
git pull --ff-only origin develop
git switch -c feature/your-feature
# Make and verify changes, then commit them.
git push -u origin feature/your-feature
```

## Validation

Run `npm run check` before opening a pull request. It runs the Node regression tests, JavaScript syntax checks, and production renderer build. GitHub Actions runs the same command for pull requests and pushes to development branches. Packaged UI and platform behavior still need manual checks on the target OS.

## Ground rules

- Keep the mascot lightweight. Idle RAM budget: **≤ 250 MB**. Idle CPU: **≤ 2%**.
- Do not disable `contextIsolation` or enable `nodeIntegration`.
- New IPC handlers go through `preload.cjs` with a narrow API surface.
- All default VRMs must remain bundled inside the app — no runtime downloads.

## Releasing

Releases are automated by `.github/workflows/release.yml`:

1. Integrate completed feature branches into `develop` through pull requests.
2. On a release preparation branch from `develop`, run `npm version patch --no-git-tag-version` and update `CHANGELOG.md`. Commit both package files and the changelog.
3. Run `npm ci` and `npm run check`; check the app on the target platforms, then merge the release preparation branch into `develop`.
4. Open a release pull request from `develop` to `main`.
5. After merging, tag the release commit on `main` with the package version (for example, `git tag v0.1.2`) and push that specific tag (`git push origin v0.1.2`).
6. GitHub Actions builds all three platform archives and publishes the release. Verify the workflow and attached archives.
7. Merge any release-only changes on `main` back into `develop`.

For a dry run without publishing, use the **Run workflow** button on the Actions tab.

## Reporting bugs / suggesting features

Use the templates under **Issues → New issue**. Security issues follow [SECURITY.md](./SECURITY.md).

## Code of Conduct

By participating you agree to the [Code of Conduct](./CODE_OF_CONDUCT.md).
