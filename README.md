# Kars 3D Support

M1 playtest build 0.2.0 for **Foundry 14.371 with Pathfinder Second Edition 8.7.2**. The adapter checks this exact pair. Install in a disposable world with trusted players. The runtime includes Three.js locally. No editor, asset pack or music module is required.

## Install and set up

1. From Setup → Add-on Modules → Install Module, paste the [versioned manifest URL](https://raw.githubusercontent.com/AlexSerbul/Kars_3D_Support/v0.2.0/module.json).
2. Enable Kars 3D Support in Manage Modules and reload. Leave PF2e flanking automation enabled.
3. Create a **new** blank scene. Right-click it in the Scenes directory, choose Import Data and import the separate two-level Scene JSON. Activate it. Do not overwrite a campaign scene.
4. Drag a creature from an Actor compendium onto a clear floor on the viewed level. Foundry imports it. Its PF2e token footprint determines its space. Cylinders are 60% of that diameter for readability. A Medium cylinder is 3 ft across in a 5 ft space. If a custom prototype has size linkage disabled, its own dimensions win.
5. Set PC ownership in the Actors directory, assign player characters and unpause. Open native sheets by double-clicking a miniature. Use native Chat and the encounter tracker for rules and rolls.

## Controls

| Input | Result |
| --- | --- |
| Middle drag, wheel | Orbit, zoom |
| WASD or right drag, Q/E | Pan, rotate |
| F, O | Follow the selected token, toggle overhead view |
| Up / Down | View an adjacent available level without moving tokens |
| Left-click, Shift-click | Select an owned miniature, change multiple selection |
| Hover, Alt, right-click miniature | Inspect, show all visible rings, pin your ring |
| T, Shift+T | Target under pointer, add or remove one. T on empty ground clears targets. |
| Left-click a door | Toggle. Players need a nearby owned token, an active GM viewing the same 3D scene and unpaused play. |
| Right-click a destination outside combat | Start walking immediately |
| Stride or Step in combat | Preview, then left-click to move. Ctrl-click for a waypoint, right-click to undo, Esc to cancel. Change movement type at a pin. |
| Ctrl+Shift+A | Place a manual area with one owned caster selected |
| Ctrl+wheel during placement | Adjust origin or aim height. Click to commit, Shift-click to override a red warning. |
| Ctrl+Shift+3 | Toggle native 2D and 3D |
| Ctrl+Shift+U, Ctrl+Shift+R, Ctrl+Shift+B | Cycle floors, toggle roofs, change resolution |

Rebind shortcuts in Configure Controls if the browser reserves one. For narrow stairs use O and zoom in. Switch to the balcony view before choosing a destination on the upper floor. Turn O off to restore perspective.

## Encounter walkthrough

Select an owned miniature. On its pinned ring click the HP bar and enter -6 for final damage, +6 for healing or =20 for a direct edit. Signed damage uses native PF2e handling and consumes temporary HP first. In combat, click diamonds or the reaction arrow to spend and restore them. Walking charges completed actions. Other expenditure is manual. A gold ring identifies the active turn.

Use two allies on opposite sides of a defender. The turquoise area shows legal flanking positions during route planning. Actual rolls check 3D positions, obstruction and reach. With an attacker selected the GM can pin the defender and cycle Auto, Flank and No flank. Reset it to Auto after adjudication. PF2e supplies contextual Off-Guard.

An exclamation marks a possible movement reaction. Step is exempt. Use reaction spends it and opens the native sheet. Pass or GM dismissal spends nothing. Resolve attacks manually. For a spell, use its native Chat placement button. Confirm the white outlines, then use the appropriate owned tokens and native Chat buttons for saves, damage and undo.

## Scope and rollback

The supplied playtest uses token vision off. This is a trusted-table preview. Do not rely on geometry to protect secret information. The floor art has no separate 2D background. Switch to 2D for native repositioning and unsupported workflows. Disabling the module and reloading removes the 3D runtime. Native token, Actor and encounter changes persist. Restore a pre-test backup to undo world changes.

The [runtime contract](API.md) documents the scene recipe. Private scenes and game content stay outside the repository. Three.js 0.181.2 and OrbitControls are included under [MIT](three-license.txt).
