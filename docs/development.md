<!--
SPDX-FileCopyrightText: Simon Schneegans <code@simonschneegans.de>
SPDX-License-Identifier: CC-BY-4.0
-->

<p align="center">
  <img src="img/banner01.png" alt="Kando — a cross-platform pie menu" width="100%" />
</p>

# Development quick start

This page is a quick start for working from a local checkout.
See the [full source compilation guide](https://kando.menu/compile-from-source/) for platform-specific dependency installation, cloning instructions, and packaging details.
For a map of the code, see the [architecture overview](architecture.md).

## Prerequisites

- Git
- Node.js matching the version in [`.node-version`](../.node-version) (currently 22)
- CMake and a C++ toolchain
- Platform-specific development libraries required to build Kando's native modules

The required native libraries and installation steps vary by operating system.
Follow the [platform-specific prerequisites in the full guide](https://kando.menu/compile-from-source/).
For Nix users, the repository provides a development shell with `nix develop`.

## Install and run

From the repository root:

```sh
npm install
npm start
```

`npm install` installs the dependencies and runs the native-module build (`cmake-js compile`).
`npm start` starts the app through Electron Forge.

## Extending the CLI

`kando --list-menus` prints a JSON array of saved menus in configuration order. Each entry has a `name`, `shortcut`, and `shortcutID`. An unassigned shortcut is an empty string. Use `--config-dir <directory>` to read a specific configuration. A missing menu file produces `[]`, and a read or parse error produces a diagnostic on stderr and a nonzero exit status.

Add a read-only command to `cliQueries` in [cli-queries.ts](../src/main/cli-queries.ts) with its Commander option and a handler that returns the data to serialize. The invoking process writes the JSON and exits, including when Kando is already running. For commands that act on the desktop app, register the option in [index.ts](../src/main/index.ts) and handle it in `KandoApp.handleCommandLine()`.

## Validate changes

Run the checks that apply to the files you changed:

| Command | What it checks |
| --- | --- |
| `npm test` | Unit tests in `test/unit-tests/` |
| `npm run test:e2e` | End-to-end tests in `test/e2e-tests/` (run `npm run package` first) |
| `npm run lint` | ESLint across the repository |
| `npm run prettier` | Formatting of `src/` |
| `npm run tscheck` | TypeScript type-check (`tsc --noEmit`) |

Use `npm run format` to apply Prettier formatting to `src/`.
The CI definitions live in [`.github/workflows/checks.yml`](../.github/workflows/checks.yml); CI uses `npm ci` for a clean, lockfile-based dependency install and also checks REUSE license metadata.

## Useful project commands

| Command | Purpose |
| --- | --- |
| `npm start` | Run the app in development |
| `npm run package` | Package the app |
| `npm run make` | Create distributable packages |
| `npm run i18n` | Extract localization strings and regenerate localization types |

Before changing a command or dependency, check [package.json](../package.json), the lockfile, and the CI workflow so local instructions stay aligned with the project.

## Testing Linux application controls

The application importer uses Python 3.9 or later, PyGObject, and AT-SPI 2 on the desktop accessibility bus. Direct picking over an X11 window also uses GTK 3 and its Cairo bindings. On Debian-based systems the bindings are provided by `python3-gi`, `gir1.2-atspi-2.0`, `gir1.2-gtk-3.0`, and `python3-gi-cairo`. The helper runs on demand.

1. Open a target application, then choose **Import from application** in Kando's menu list. Select its window. Expand or search the tree, or use **Pick visually** to select visible controls by position. On X11 backends that can focus windows, **Pick in window** lets you highlight a control and click to select it. Escape cancels.
2. Import the selection and edit the resulting pie in the menu editor. Each import creates a snapshot. For multiple snapshots of one application, move the preferred one above the others.
3. Select the main menu's root and assign **Focused application shortcut**. The ordinary shortcut opens the main menu. The focused shortcut falls back to that same menu for an unmapped application. Backends with shortcut IDs expose a second ID for desktop binding.
4. For an ordered sequence, add **Activate UI control** actions to a button's selection workflow and choose one control per action. For example, in Gqrx select the **Receiver Options** tab and then a control on the panel. The toolbar and **File** menu both expose the DSP toggle. Use a file input for repeatable testing.

<p align="center"><img src="img/hr.svg" alt="" /></p>
