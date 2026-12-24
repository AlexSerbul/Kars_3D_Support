# Kars 3D Support

Preview runtime 0.2.4 for **Foundry 14.371 with Pathfinder Second Edition 8.7.2**. The adapter checks this exact pair. Install in a disposable world with trusted players. The runtime includes Three.js locally. No editor, asset pack or music module is required.

Foundry manifest URL

https://github.com/AlexSerbul/Kars_3D_Support/releases/latest/download/module.json

## Install and set up

1. In Foundry Setup, choose Add-on Modules, Install Module and paste the manifest URL below. For manual installation, stop Foundry and extract the release ZIP under Data/modules. The resulting folder must be named kars-3d-support.
2. Enable Kars 3D Support in Manage Modules and reload. Leave PF2e flanking automation enabled.
3. Create a **new** blank scene. Right-click it in the Scenes directory, choose Import Data and import your compatible gridless Scene JSON with a Kars v1 recipe. Activate it. The release includes no worlds or maps. You can also use a compatible Kars Scene Editor to create the scene.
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
| Ctrl+wheel during placement | Adjust origin or aim height. Click to commit. Red indicates blocked or excessive range. Click to override. |
| Ctrl+Shift+3 | Toggle native 2D and 3D |
| Ctrl+Shift+U, Ctrl+Shift+R, Ctrl+Shift+B | Cycle floors, toggle roofs, change resolution |

Rebind shortcuts in Configure Controls if the browser reserves one. For narrow stairs use O and zoom in. Switch to the balcony view before choosing a destination on the upper floor. Turn O off to restore perspective.

## Encounter walkthrough

Select an owned miniature. On its pinned ring click the HP bar and enter -6 for final damage, +6 for healing or =20 for a direct edit. Signed damage uses native PF2e handling and consumes temporary HP first. In combat, click diamonds or the reaction arrow to spend and restore them. Walking charges completed actions. Other expenditure is manual. A gold ring identifies the active turn.

Use two allies on opposite sides of a defender. Turquoise sectors show the approach to valid flanking positions. The fill extends to the miniature base. Your token center still needs full clearance. Actual rolls check 3D positions, obstruction and reach. With an attacker selected the GM can pin the defender and cycle Auto, Flank and No flank. Reset it to Auto after adjudication. PF2e supplies contextual Off-Guard.

An exclamation marks a possible movement reaction. Step is exempt. Use reaction spends it and opens the native sheet. Pass or GM dismissal spends nothing. Resolve attacks manually. For a spell, use its native Chat placement button. Confirm the white outlines, then use the appropriate owned tokens and native Chat buttons for saves, damage and undo.

## Local player sessions

Player routes and area shapes appear on the other connected tables. Preview shapes carry no target list. They expire after 15 seconds without new input. Move the pointer to renew. GM plans stay local. Aim through a doorway to see the overhead roof cut away at the aim point. A red line and volume warn of a blocked or out-of-range placement. A normal click still commits it. Emanations stay centered on their caster.

PF2e Undetected and Unnoticed conditions suppress the miniature for non-owners. A route into an otherwise visible undetected creature stops at contact. Resolve individual awareness manually. Foundry-hidden tokens remain out of play. Redraw the route after geometry changes. Spent reactions and undetected movers do not pause travel.

## Scope and rollback

The local test used token vision off. This is a trusted-table preview. Do not rely on geometry to protect secret information. The floor art has no separate 2D background. Switch to 2D for native repositioning and unsupported workflows. Disabling the module and reloading removes the 3D runtime. Native token, Actor and encounter changes persist. Restore a pre-test backup to undo world changes.

The [runtime contract](API.md) documents the scene recipe. Private scenes and game content stay outside the repository. Three.js 0.181.2 and OrbitControls are included under [MIT](three-license.txt).

## Release notes

### Upgrade and rollback
Back up your world and old module before updating. Return all users to Setup and update via the manifest. For manual upgrades stop Foundry and move the old module outside Data/modules before extracting the new folder. Check that only one kars-3d-support folder is installed. Enable the module and reload. Test a copy of an existing scene first. To roll back, stop Foundry and restore the previous module and world backup. Ctrl+Shift+3 switches to native 2D.

### Known issues
- Immediately switching scenes during floating condition text can produce Pixi position or texture errors. Wait for status text to finish. Reload an affected client if needed.
- Use Up and Down to inspect levels on stairs. Camera cutaways and targeting do not guarantee line of sight. Cover and per-observer stealth still need GM adjudication.
- Reaction attacks are manual. Reloading during a pause does not resume a route. The remote preview expires after 15 seconds without input.
- Performance depends on hardware and scene complexity. The local integrated GPU test sometimes fell below 30 fps.
