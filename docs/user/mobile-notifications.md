# Mobile notifications

Get push alerts, Live Activities, and home-screen widgets on iOS and Android when agents finish, fail, or need your approval or input.

## Prerequisites

- Sign in to **T3 Connect** on both your phone and host machine (direct/Tailscale connections alone do not deliver background push notifications).
- Enable **Publish agent activity** in **Settings → Sharing & access** on the host.
- Enable **Device Notifications** in **Settings → Notifications** on mobile (Android requires Android 7.0+ and Google Play services).

## Live updates and widgets

- **Live progress**: Enable **Live Activity Updates** (iOS), **Agent Live Updates** (Android 16+, check **Live Update Settings** if missing), or **Ongoing Agent Activity** (older Android). Finished results stay visible for up to 15 minutes.
- **Silent live updates (Android 8+)**: Keep **Ongoing agent activity** on and disable **Agent alerts** in Android system notification settings.
- **iOS widget**: Add the **Agent Activity** widget to your Home Screen or Lock Screen (refreshes when you open T3; marks unfinished work stale after 10 minutes).

## Notes

- The environment filter in the web and desktop sidebar also selects which environments can notify you. The selection is saved on each connected host and continues to apply after you close the desktop client.
- Mobile alerts and live activity updates pause while you are interacting with T3 on the web or desktop. They resume after two minutes without interaction, or when you leave or close the app. Suppressed events are not replayed when you return. Each host must run a version that supports this policy; the mobile app does not need an update.
- Ordinary alerts are also muted while the mobile app is in the foreground.
- Force-stopping T3 Code in Android system Settings pauses push delivery until you reopen the app.
