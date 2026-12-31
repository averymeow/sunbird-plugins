# sunbird-plugins

My personal collection of (vibecoded) Sunbird plugins for Discord Phoenix, all for Android. They were made for my own use, but I'm making them public in case someone else finds them useful.

> **Note:** These are personal plugins shared as-is. They were built and tested against my own Discord Phoenix / Sunbird setup on Android, and behavior can change when Discord or Sunbird updates. Not affiliated with Sunbird or Discord.

## Install in Sunbird

This repo is also a Sunbird plugin repository, so you can add it once and install and update the plugins from inside Discord:

1. Open **Settings → Sunbird**.
2. On desktop, open the **Catalog** tab and add a repository; on Android or iOS, open **Install plugin → From a repository**.
3. Enter `averymeow/sunbird-plugins` (or `https://github.com/averymeow/sunbird-plugins`). Sunbird warns that plugins from a repository are unreviewed and run as you; accept to add it.
4. The repo's plugins appear in their own section with Install and Uninstall buttons. Installed copies update from this repo when a new index is published.

Sunbird reads the index from the assets of the latest release on this repo (`external.json`, next to one `<name>.js` per plugin). Each entry carries the plugin's version and the SHA-256 of its bundle, which Sunbird checks before installing. The files are rebuilt from `main` on every push, so the release is not edited by hand.

Without the repository, single files still work: in the same settings page choose to install from a file or an HTTPS link, for example `https://github.com/averymeow/sunbird-plugins/releases/latest/download/no-ring-calls.js`. Plugins installed that way do not update themselves, so the repository is the better route.

## Plugins

| Plugin | What it does | Platform | Permissions |
| --- | --- | --- | --- |
| [no-ring-calls](no-ring-calls/no-ring-calls.js) | Starts calls in DMs and group chats without ringing the other people | Android | `discord` |
| [social-embed-fixer](social-embed-fixer/social-embed-fixer.js) | Rewrites embed-fixer links (fxtwitter, fxinstagram, tnktok, etc.) to official links so Android can open them in the official apps | Android | `gateway`, `discord`, `hooks` |

## Updating a plugin

Bump `// @version` in the plugin's `// @` header and push to `main`. The **Publish plugin index** workflow rebuilds `external.json` and every bundle and replaces the assets of the `plugins` release, and Sunbird then offers the update to anyone who installed the plugin from this repo. Without a version bump the change is still uploaded, but installed copies are not offered it.

To add a plugin, put it at `<name>/<name>.js` (or `<name>.js` at the repo root) with a `// @description` line and push. To try the build locally, run `node scripts/build-index.mjs`; it writes `dist/external.json` and `dist/<name>.js` with LF line endings and prints each plugin's SHA-256.

Only pushes to `main` publish. The release is created by the workflow on the first run; if you delete the `plugins` release, the next push recreates it.