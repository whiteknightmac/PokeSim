# PokeSim

**A self-playing Pokémon adventure simulator — with a fresh Game Boy-era interface and a bigger long-term vision.**

![A live Pokémon Crystal adventure](docs/images/gen2-live.gif)

PokeSim runs Pokémon adventures locally while an automatic player explores, catches Pokémon, trains teams and works towards the Hall of Fame. Watch from the browser, take control whenever you want, and hand the adventure back when you're ready.

Bring your own legally dumped ROMs. No Pokémon ROMs are included or downloaded.

## About this fork

This repository is a downstream fork of [afk-sapien/PokeSim](https://github.com/afk-sapien/PokeSim). The intention is to keep following the upstream `main` branch and bring across useful improvements to the underlying simulator, fixes, reliability work and documentation wherever practical.

At the same time, this fork has its own areas of emphasis:

- **A visual overhaul:** a distinctive forest-green and cream design inspired by the original Game Boy and Game Boy Color era. The aim is to make the whole experience feel cohesive, from the adventure library and handheld-style game cards to the individual management screens.
- **Smarter autonomous play:** improve the intelligence behind the automatic player, making its decisions, planning and ability to handle longer adventures increasingly capable.
- **A platform for expansion:** build on the existing foundations with the eventual goal of supporting Generation III and a wider range of Pokémon ROM hacks.

The aim is to benefit from the upstream project's ongoing development without losing the freedom to explore a different interface and a more ambitious direction for automation.

### Current scope and future goals

**Currently supported:** Pokémon Red, Blue, Yellow, Gold, Silver and Crystal — Generations I and II.

**Long-term goals:** Generation III, ROM-hack support and more capable AI-driven gameplay. These are ambitions for future development, not features available in the current release. ROM hacks and later-generation games will need individual compatibility work; support is not guaranteed simply because a game is Pokémon-based.

PokeSim currently uses its local automation rules and policies; it does not require a model API or AI subscription to run. Improving that autonomous intelligence is part of the direction of this fork.

## Quickstart

On an x86-64 or 64-bit ARM machine with Docker Compose:

```sh
curl -fL --retry 3 --create-dirs -o pokesim/compose.yaml https://github.com/whiteknightmac/PokeSim/releases/latest/download/compose.quickstart.yaml
cd pokesim
docker compose up -d --wait
```

Open [localhost:8930](http://localhost:8930), add your ROM in **Settings → Game cartridges**, and create an adventure. Other platforms and the desktop install are covered under [Install](#install).

**Hardware:** each running adventure is one process. At 4x speed it uses 5 to 20% of one CPU core, about 300 MB of RAM for Red, Blue or Yellow and about 150 MB for Gold, Silver or Crystal. Max speed can use a full core. The Library itself needs about 170 MB.

## What you can do

- **Run multiple adventures:** play any mix of Generation I and II games, each with its own saves and speed. Check CPU, memory and observed speed in the Library.
- **Build a living collection:** explore the Pokédex and search every PC box. Compare power, types and DV quality to find promising Pokémon.
- **Trade between games:** adventures meet in the Cable Club and exchange Pokémon over a virtual link cable, including trade evolutions. Generation I and II games can trade through the Time Capsule.
- **Track progress:** follow catches, League wins, collection strength and marathon personal bests in the Journal.
- **Keep playing after the League:** train, rotate League teammates, revisit eligible encounters and earn more Pokémon.
- **Stay in control:** add nickname prefixes and suffixes, take over the controls, or export your save to continue in another emulator.

## Generation I — Red, Blue and Yellow

![A live Pokémon Blue adventure](docs/images/gen1-live.gif)

Red and Blue adventures play through the Kanto story to the Hall of Fame and keep going. Yellow starts with Pikachu and follows its own story, including Jessie and James and the gift starters. Exports are standard `.sav` files.

## Generation II — Gold, Silver and Crystal

Gold, Silver and Crystal adventures work towards all 16 badges, defeating Red and completing the 251-species Pokédex, with breeding, held items and roaming beasts. Crystal also includes the Battle Tower and an optional Celebi event.

The cartridge clock that decides day, night and weekday events runs on game time. At 1x it keeps pace with a console; at Max, days pass as fast as the run plays. Exports are a `.zip` holding the `.sav` and `.rtc` clock file. Put both next to the ROM.

See [how the clock works](docs/guide.md) and [Generation II cartridge details](docs/gen2-exploration.md).

## The collection is half the fun

Want every species? Run more than one game and let them trade version exclusives and trade evolutions automatically, across generations too. New adventures created in the Library have rewards and return visits **enabled by default**, so the collection can keep growing beyond the original games' one-time encounters:

- **More gifts and fossils (Generation I):** after becoming Champion and unlocking the original events, revisit gifts, fossils, the Fighting Dojo and supported NPC trades after **100,000 steps** by default.
- **Legendary rematches:** previously acquired legendary birds and Mewtwo, or the legendary beasts, Lugia and Ho-Oh, return to be caught again every **1,000,000 steps** by default. Sudowoodo and Snorlax return in Generation II too.
- **A mythical reward:** a custom Mew gift arrives in the PC after your first League win. Mew isn't normally obtainable in these games. Another million steps followed by a new League win earns another.
- **More starters:** receive a random Kanto starter in Generation I, or a random Johto starter in Generation II, after each new League win.

Change or disable these rewards in each adventure's settings. See [how return visits work](docs/step-rewards.md).

## A few extras for the long run

- **Meet WAFFLEKING:** 6,117 built-in nicknames, plus your own prefixes and suffixes. Every collection deserves a few questionable names.
- **Milestones on the go:** receive catch updates and adventure screenshots through ntfy, Discord or Telegram.
- **The Kanto Marathon:** follow a race around Kanto and see whether your trainer beats their personal best.

Follow the [changelog](CHANGELOG.md) for additions and fixes.

## Install

Bring your own supported Pokémon Red, Blue, Yellow, Gold, Silver or Crystal ROM that you are entitled to use. Supported builds are English USA/Europe, with Crystal Rev 1. Professor Oak supplies starters, not ROMs. PokeSim does not include or download ROMs. Your ROM stays on the machine running PokeSim.

### Server: Docker Compose

The [quickstart](#quickstart) creates a `pokesim` folder holding `compose.yaml`. On Windows PowerShell, use `curl.exe`. Docker keeps your library in a persistent volume. Keep this folder for future Compose commands.

**Already installed?** Keep your existing Compose file and data mount. Back up before upgrading, since Yellow, Gold, Silver and Crystal adventures cannot be opened by earlier releases. See [update and roll back](docs/operations.md#update-and-roll-back). The [self-hosting guide](docs/self-hosting.md) covers updates, remote access and custom ports.

### Desktop: install with uv

Install [uv](https://docs.astral.sh/uv/getting-started/installation/) using your package manager:

| Platform | Command |
| --- | --- |
| Windows with WinGet | `winget install --id astral-sh.uv --exact` |
| macOS with Homebrew | `brew install uv` |
| Linux with pipx | `pipx install uv`, then `pipx ensurepath` |

Open a new terminal, then install the current public release:

```sh
uv tool install --python 3.12 --managed-python https://github.com/whiteknightmac/PokeSim/releases/download/v0.7.18/pokesim-0.7.18-py3-none-any.whl
uv tool update-shell
```

Open another terminal and run `pokesim-desktop`. It opens the Library in your browser. uv manages Python for you. See the [desktop guide](docs/desktop.md) for package-manager prerequisites, updates and removal.

Games continue after you close the browser tab. Keep the host awake and use **Save and quit** to stop cleanly. The Library has no login, so anyone who can reach it can manage it. Default installations bind to localhost. Never expose it directly to the internet. For remote access, put it behind something that adds authentication, such as Tailscale, Cloudflare Access, or your own reverse proxy with a login.

## Help and documentation

Adventures can reach the Hall of Fame, but the automatic player can still get stuck. See [release status and known limits](RELEASE_STATUS.md).

- [Gameplay and notifications](docs/guide.md)
- [Statistics and counting rules](docs/adventure-statistics.md)
- [Backups and troubleshooting](docs/operations.md)
- [Authentication and view links](docs/authentication.md)
- [Report a bug or request a feature](https://github.com/whiteknightmac/PokeSim/issues)
- [Discussions](https://github.com/whiteknightmac/PokeSim/discussions) and [contributing](CONTRIBUTING.md)
- [Security](SECURITY.md) and [community guidelines](CODE_OF_CONDUCT.md)

PokeSim is an unofficial fan project, unaffiliated with Pokémon's rights holders. Code is [MIT licensed](LICENSE). ROMs and generated game data are not distributed. AI coding assistance was used during development. See [third-party notices](THIRD_PARTY_NOTICES.md) and [dependency licenses](docs/licensing.md).
