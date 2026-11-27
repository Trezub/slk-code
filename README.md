# SLK Code

<img src="./assets/slk/icon-192.png" width="80" height="80" alt="SLK Code icon" />

SLK Code is an independent, unofficial fork of [T3 Code](https://github.com/pingdotgg/t3code). It brings coding agents such as Codex and Claude Code together in a desktop, web, and mobile client. This fork adds a thread filter by environment and can run Codex on a linked environment over native peer connections.

## Windows nightly

Download the Windows x64 installer from [SLK Code releases](https://github.com/Trezub/slk-code/releases). Nightly builds are unsigned. The installer bundles the native Windows backend. You can link another environment that runs SLK Code for remote Codex.

The desktop app uses `slk-code` for its Electron profile, `~/.slk` for server data, and `slkcode://` for deep links. Development uses a separate Electron profile and workspace-local server data. The desktop CLI shortcut is `slk`.

T3 Connect is an upstream service operated by T3 Tools, Inc. Direct peer connections are available without a fork-operated relay.

Nightly builds include the public T3 Connect configuration from upstream's `.env.example`. Sign in with your own T3 Connect account in **Settings → Sharing & access** to enable it. The hosted service remains subject to T3 Tools' terms and account limits; SLK Code is unofficial and does not operate that service. For source builds, copy `.env.example` to `.env` before building to enable the same integration.

## Use Codex from another machine

Run SLK Code on both machines and enable **Settings → Labs → Linked environments**. On the machine with your project, link the machine with your Codex account using the existing environment link flow and full access.

Accounts from full-access linked environments appear automatically in the project's provider selector as **Account · Machine**. Allow up to 15 seconds for discovery. Select that account to use its Codex subscription while files, commands, Git, and SLK tools stay with the project. The project machine needs the Codex executor binary but does not need a Codex login; SLK can acquire the binary automatically. Keep both machines online.

For manual configuration, open **Settings → Providers → Codex**, choose the linked **Provider machine**, and leave **Remote provider instance** as `codex` unless the account uses another instance ID.

Use the monitor button beside the sidebar's thread controls to filter threads by machine. Select **All machines** to clear the filter. Remote provider selection currently supports Codex.

## Development

Use Git, Node from `package.json`, and Vite+. Install dependencies and run the desktop app from this checkout.

```bash
vp install
vp run dev:desktop
```

See [development setup](docs/operations/00_development.md) for the other clients.

### Test on two PCs without waiting for CI

With Git, the pinned Node version and Vite+ installed, run this on each PC:

```powershell
git clone --branch slk https://github.com/Trezub/slk-code.git
cd slk-code
vp install
vp run dev --home-dir .t3/slk-dev --no-seed --share
```

This runs the complete browser client and backend from source with isolated development data, sharing the environment over your existing tailnet. Use the pairing link printed by the runner. Enable Linked environments on both machines and link them with full access. Authenticate Codex only on the provider PC, then select **Account · Machine** on the project PC. To update a checkout later, stop the dev runner, run `git pull --ff-only` and `vp install`, then start it again. For a local desktop window without tailnet sharing, use `vp run dev:desktop --home-dir .t3/slk-dev --no-seed`; the desktop development runner does not support `--share`.

To test an installer instead, build once on Windows with `vp run dist:desktop:win:x64` and copy the resulting installer to both PCs. This skips GitHub Actions, but still performs the local packaging work.

## Follow upstream nightly

On a clean `slk` branch, with the GitHub CLI authenticated, run the following command.

```bash
vp run sync:nightly
```

The command merges the newest published upstream nightly tag into the current branch. A conflict aborts the merge, so you can resolve it on `slk` before release. The [SLK Nightly Windows workflow](.github/workflows/slk-nightly.yml) runs daily on the repository’s default branch or manually from Actions. It checks the merged source against the upstream commit and builds the installer before pushing the checked commit and publishing the fork’s update feed. Nightly installers update from `Trezub/slk-code`.

## License

The source is licensed under [MIT](LICENSE). T3 Code and T3 Connect are upstream trademarks. See [TRADEMARK.md](TRADEMARK.md).
