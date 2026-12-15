# DesktopCompanion roadmap

Goal: an animated companion that moves freely around the desktop and reacts to the computer's state. Basic procedural poses and the focus timer already exist; the unchecked items below extend them.

## Workflow

- Keep this roadmap on `main` as the project TODO list.
- Before implementing each feature, create a separate `feature/<feature-name>` branch from `develop`, following [CONTRIBUTING.md](./CONTRIBUTING.md).
- Keep each branch focused on one feature; create branches when work begins.
- Verify the feature and update its checkboxes in the same branch. Mark items complete only after implementation and validation.
- Merge feature branches into `develop` through pull requests; promote releases to `main` through a release pull request.

## Build order

Animation playback → free movement → battery reactions → shared event/reaction engine → other system sensors → notification integration → personality features.

Start battery reactions with a small implementation that can be moved into the shared engine in the next stage.

## 1. Proper VRM animation

- [ ] Support `.vrma` animation clips: walking, running, waving, dancing, sitting and sleeping.
- [ ] Blend smoothly between animations.
- [ ] Synchronize walking speed with movement to prevent sliding feet.
- [ ] Combine body animations with facial expressions, blinking and eye tracking.
- [ ] Add an animation preview and import manager.
- [ ] Bundle animations with clear attribution and usage terms.

## 2. Free movement around the desktop

- [ ] Let the companion wander automatically within the screen's usable area.
- [ ] Add walking, resting and occasional playful actions.
- [ ] Turn toward its movement direction.
- [ ] Support multiple monitors and different display scaling.
- [ ] Add movement modes: stationary, wander, follow cursor and move to a chosen point.
- [ ] Allow dragging to interrupt movement, then resume naturally.
- [ ] Add speed controls, movement boundaries and a “Come here” command.
- [ ] Later, explore sitting on window edges where the operating system supports window geometry access.

## 3. Battery and system monitoring

Use operating-system APIs and services first. Electron's power monitor provides power-state signals; Linux UPower exposes battery properties and warning levels. A custom kernel module is unnecessary for the initial implementation. Verify platform capabilities during implementation.

- [ ] Battery percentage, charging state and available remaining-time estimates.
- [ ] Charger connected/disconnected events.
- [ ] Sustained CPU and memory pressure.
- [ ] Low disk space.
- [ ] Thermal warnings or temperature readings where available.
- [ ] Network connection changes.
- [ ] Sleep, resume, screen lock and user inactivity.
- [ ] Optional device connection events and accessible system-warning logs.
- [ ] Show unavailable sensors clearly rather than displaying misleading values.

## 4. Reactions to events

These are proposed defaults; thresholds must be configurable.

| Event | Companion reaction |
| --- | --- |
| Battery below 20% | Worried expression and charging reminder |
| Battery below 10% | Urgent animation and persistent battery indicator |
| Charger connected | Happy reaction, then return to its previous activity |
| Sustained high CPU usage | Concerned expression and resource summary |
| Thermal warning | Warning animation and explanatory message |
| Low disk space | Point toward a storage warning |
| Connection lost/restored | Confused reaction, then a happy recovery |
| New notification | Look toward it, wave or show a small badge |
| User returns after inactivity | Welcome-back wave |
| Focus session finishes | Celebrate and suggest a break |

- [ ] Implement the event reactions in the table above.
- [ ] Build a shared event-and-reaction system.
- [ ] Prioritize critical alerts over casual animations.
- [ ] Add cooldowns and recovery thresholds to prevent repeated alerts.
- [ ] Resume the previous activity after a reaction finishes.
- [ ] Let users customize each event's animation, message and sound.

## 5. Notification integration

- [ ] React to DesktopCompanion's own reminders first.
- [ ] Add other-app notification adapters where supported.
- [ ] Request notification access through the operating system; Windows notification listening requires explicit permission. Verify current platform requirements before implementation.
- [ ] Provide per-app filters and an option to react without displaying message contents.
- [ ] Respect quiet hours, notification bursts and presentation/fullscreen mode.

## 6. Further improvements

- [ ] Personality profiles: calm, playful, energetic.
- [ ] Small speech bubbles explaining alerts.
- [ ] Optional petting, feeding and simple interactions.
- [ ] Battery-saver mode with reduced animation and monitoring frequency.
- [ ] A local event history showing what triggered each reaction.
- [ ] A “Simulate event” panel for testing low battery, overheating and notifications.
- [ ] Automated tests for movement boundaries, alert priorities, cooldowns and missing sensors.
