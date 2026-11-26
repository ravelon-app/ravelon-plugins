# Nyan Cat for Ravelon

An installable Ravelon plugin inspired by [nyan.cat](https://www.nyan.cat/) with original pixel art, five selectable flavors, an optional locally synthesized Web Audio chiptune (off by default), dark and light themes, reduced-motion support, and Ravelon agent composer surfaces.

## Install

1. Open **Settings → Plugins → Browse** in Ravelon.
2. Install **Nyan Cat** (Official) and turn it on in the review dialog.

Updates come from the signed catalog of
[ravelon-app/ravelon-plugins](https://github.com/ravelon-app/ravelon-plugins).
To try a change of your own, copy this folder, give the copy an id outside
`app.ravelon.` and use **More → Install from folder…**.

## What it adds

- **Themes** (available in **Settings → Appearance**):
  - **Nyan Space** (dark cosmic navy UI with berry-frosting accent and high-contrast rainbow terminal palette)
  - **Nyan Frosting** (light strawberry-cream UI with high-contrast berry accent and terminal palette)
- **Commands** (command palette under **Plugins** and **Settings → Shortcuts**):
  - **Open Nyan Cat** (`Mod+Alt+Shift+Y`, when free) — opens the Nyan Cat panel in the workspace tool panel
  - **Nyan Cat: go to agents** — switches to the Agents page
- **Panel**: **Nyan Cat** in the workspace tool panel

## Using the panel

- **Pixel stage**: Click the cat (or focus the canvas and press `Space` / `Enter`) to boop it for a happy expression and heart burst; click space to spawn stars.
- **Chiptune audio**: Off by default. Click **Chiptune: Off** to start the locally synthesized Web Audio loop, and adjust the volume slider as needed. Audio pauses automatically when the flight is paused or the panel is hidden.
- **Flavors**: Switch between **Classic**, **Matcha**, **Midnight**, **GB Pocket**, and **Sunrise**.
- **Speed & reduced motion**: Pick **Chill**, **Classic**, or **Turbo** cruise speed. **Motion** defaults to **Auto** (follows your system `prefers-reduced-motion` setting) and can also be switched to **Full** or **Reduced**. In reduced-motion mode, the scene stays still and **Step pose** lets you inspect animation frames manually.
- **Ravelon surfaces**:
  - Shows your open workspace tab count and pane kinds (`workspace:read`).
  - Toggle **Agent composer status** to show live flight stats under the agent composer (`composer:status`).
  - Click **Show break banner** to display a dismissible Nyan break row above the agent composer with a button back to the panel (`composer:band`).
  - Click **Celebrate** to send a short notification (`notifications:show`).
- **Language**: Automatically follows your browser/system language (`English` or `Deutsch`) and can be switched inside the panel. Preferences and flight stats are kept locally in Ravelon's encrypted vault via `storage:own`.

## Permissions & sandbox

This plugin runs with zero native code and zero network requests inside Ravelon's `<iframe sandbox="allow-scripts">` panel sandbox:

- `commands:run` — jumps to Agents when you click **Open Agents**
- `composer:band` — optional break banner above the agent composer
- `composer:status` — optional status line under the agent composer
- `notifications:show` — sends a toast when you click **Celebrate**
- `storage:own` — saves your flavor, speed, motion mode, language, volume and flight log locally in the vault
- `workspace:read` — reads open tab count and pane kinds only

It does not request `sound:play` because chiptune audio starts only after you click the sound button.
