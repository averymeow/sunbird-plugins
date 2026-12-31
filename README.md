# sunbird-plugins

My personal collection of (vibecoded) Sunbird plugins for Discord Phoenix, all for Android. They were made for my own use, but I'm making them public in case someone else finds them useful.

> **Note:** These are personal plugins shared as-is. They were built and tested against my own Discord Phoenix / Sunbird setup on Android, and behavior can change when Discord or Sunbird updates. Not affiliated with Sunbird or Discord.

## Plugins

| Plugin | What it does | Platform | Permissions |
| --- | --- | --- | --- |
| [no-ring-calls](no-ring-calls/no-ring-calls.js) | Starts calls in DMs and group chats without ringing the other people | Android | `discord` |
| [social-embed-fixer](social-embed-fixer/social-embed-fixer.js) | Rewrites embed-fixer links (fxtwitter, fxinstagram, tnktok, etc.) to official links so Android can open them in the official apps | Android | `gateway`, `discord`, `hooks` |

## Install in Sunbird

This repo is also a Sunbird plugin repository, so you can add it once and install and update the plugins from inside Discord:

1. Open **Settings**.
2. Open **Plugin Catalog → Repositories**.
3. Enter `averymeow/sunbird-plugins` (or `https://github.com/averymeow/sunbird-plugins`). Sunbird warns that plugins from a repository are unreviewed and run as you; accept to add it.
4. The repo's plugins appear in their own section with Install and Uninstall buttons. Installed copies update from this repo when a new index is published.

You can also install them manually by copying the link to the plugin

1. Open **Settings**.
2. Open **Plugin Catalog → Install from a link**.
3. Enter the link for the plugin and click install
