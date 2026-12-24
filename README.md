# Kars 3D Support

Preview runtime 0.4.2 for **Foundry 14.371 with Pathfinder Second Edition 8.7.2**. The adapter checks this exact pair. Install in a disposable world with trusted players. The runtime includes Three.js locally. No editor, asset pack or music module is required.

Foundry manifest URL

https://github.com/AlexSerbul/Kars_3D_Support/releases/latest/download/module.json

## Install and set up

1. In Foundry Setup, choose Add-on Modules, Install Module and paste the manifest URL above. For manual installation, stop Foundry and extract the release ZIP under Data/modules. The resulting folder must be named kars-3d-support.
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
| Shift + right-click outside combat, Shift + left-click while planning | Prefer an obscured stair tread over its own linked upper floor |
| Up / Down | View an adjacent available level without moving tokens |
| Left-click, Shift-click | Select an owned miniature, change multiple selection |
| Hover, Alt, right-click miniature | Inspect, show all visible rings, pin your ring |
| T, Shift+T | Target under pointer, add or remove one. T on empty ground clears targets. |
| Left-click a door | Toggle. Players need a nearby owned token, an active GM viewing the same 3D scene and unpaused play. |
| Right-click a destination outside combat | Start walking immediately |
| Stride, Step or Fly in combat | Preview, then left-click to move. Ctrl-click for a waypoint, right-click to undo, Esc to cancel. Change movement type at a pin. |
| Ctrl+Shift+A | Place a manual area with one owned caster selected |
| Fly with Ctrl+wheel | Raise or lower the next waypoint one foot per notch. Fly requires a positive native PF2e Fly speed. Keep rolling across levels. The 3D cutaway follows the aim. |
| Ctrl+wheel during placement | Adjust origin or aim height. Click to commit. Red indicates blocked or excessive range. Click to override. |
| Hold left mouse | Ping a visible location. GM Shift-hold also aligns cameras of eligible players. |
| Ctrl+Shift+D | Ruler. Click two floors or miniatures. Ctrl-wheel changes elevation. Esc clears. |
| GM left drag / Ctrl-wheel over a token | Place without path or action limits / rotate by 15°. Ctrl-wheel during drag adjusts elevation. |
| Ctrl+Shift+M | GM miniature configuration for one selected token |
| Ctrl+Shift+X / V | GM exploration controls / toggle selected-token sight preview |
| Ctrl+Shift+Z | Retarget occupants of a committed area or remove one |
| Ctrl+Shift+J | Export local performance counters |
| Ctrl+Shift+3 | Toggle native 2D and 3D |
| Ctrl+Shift+U, Ctrl+Shift+R, Ctrl+Shift+B | Cycle floors, toggle roofs, toggle adaptive resolution |

Rebind shortcuts in Configure Controls if the browser reserves one. For narrow stairs use O and zoom in. Switch to the balcony view before choosing a destination on the upper floor. Turn O off to restore perspective.

## Encounter walkthrough

Select an owned miniature. On its pinned ring click the HP bar and enter -6 for final damage, +6 for healing or =20 for a direct edit. Signed damage uses native PF2e handling and consumes temporary HP first. In combat, click diamonds or the reaction arrow to spend and restore them. Each encounter move spends its action when it starts. Other expenditure is manual. A gold ring identifies the active turn.

Use two allies on opposite sides of a defender. Turquoise sectors show the approach to valid flanking positions. The fill extends to the miniature base. Your token center still needs full clearance. Actual rolls check 3D positions, obstruction and reach. With an attacker selected the GM can pin the defender and cycle Auto, Flank and No flank. Reset it to Auto after adjudication. PF2e supplies contextual Off-Guard.

An exclamation marks a possible movement reaction. Step is exempt. Use reaction spends it and opens the native sheet. Pass or GM dismissal spends nothing. Resolve attacks manually. For a spell, use its native Chat placement button. Confirm the white outlines, then use the appropriate owned tokens and native Chat buttons for saves, damage and undo.

## Local player sessions

Player routes and area shapes appear on the other connected tables. Preview shapes carry no target list. An active preview refreshes while you hold the pointer still. Abandoned previews time out after 15 seconds without an update. GM plans stay local. Aim through a doorway to see the overhead roof cut away at the aim point. A red line and volume warn of a blocked or out-of-range placement. A normal click still commits it. During placement, emanations are centered on their caster.

PF2e Undetected and Unnoticed conditions suppress the miniature for non-owners. A route into an otherwise visible undetected creature stops at contact. Resolve individual awareness manually. Foundry-hidden tokens remain out of play. Redraw the route after geometry changes. Spent reactions and undetected movers do not pause travel.

## Scope and rollback

The local test used token vision off. This is a trusted-table preview. Do not rely on geometry to protect secret information. The floor art has no separate 2D background. Use native 2D for unsupported workflows. Disabling the module and reloading removes the 3D runtime. Native token, Actor and encounter changes persist. Restore a pre-test backup to undo world changes.

The [runtime contract](API.md) documents the scene recipe. Private scenes and game content stay outside the repository. Three.js 0.181.2, OrbitControls, GLTFLoader, SkeletonUtils and BufferGeometryUtils are included under [MIT](three-license.txt).

## Release notes

### Changes in 0.3.0

The v1 scene format remains compatible with Editor 0.1.4. With published room volumes, players see a dark shroud over unexplored rooms. Previously explored interiors are grey. Entering a room or seeing through a clear portal reveals its group. Windows require the same eye to be within 10 feet. Select one owned observer to inspect its creature vision. Deselect to combine owned observers. The GM can reveal, force shroud, clear an override or reset knowledge for one player or the party. A reset permits immediate rediscovery. Confirming **Reset Fog of War** under Foundry’s Lighting controls also clears the viewed scene’s 3D room memory for all players, including offline users. Current sight repopulates immediately. Explicit GM reveal and shroud overrides remain. Cancel leaves memory untouched. The active GM needs the module enabled. Keep ordinary native permissions in place. These are display rules for trusted players.

Moving observers check sight from the central eye every 5 feet along the actual path. Reached waypoints and stops use five eyes, including after short movement. Stationary observers keep five. An observer can see more at a corner when stopped. New rooms and miniatures fade in over one second. Selection, visibility and rules do not wait for the animation.

The shield on another miniature explains the directional cover suggestion. The GM can pin that defender and cycle the cover ruling. Use the native PF2e cover effect or roll adjustment once. Kars never adds its own AC modifier. A transparent window can permit sight while blocking a spell.

For a model use a self-contained GLB 2.0 up to 32 MiB, for example assets/figures/scout.glb under Data. Use simple names with letters, digits, underscores and hyphens. Set scale, orientation and a round, square or hex base. Clips containing idle, combat or prone supply static poses at their midpoint. Otherwise the model leans or lies down as needed. Missing assets leave the normal cylinder. Models are optional and no figure art is included.

The ruler shows horizontal, vertical and direct distances. Range uses creature volumes. Walk cost estimates a path around terrain using the first token's dimensions or Medium for a point. It excludes other creatures. The movement planner checks actual blockers. Area records live on the source token. Unlinked areas remain at their placed coordinates. Select current occupants with Ctrl+Shift+Z. The owner or GM can remove an area there. Deleting its source removes the area.

Adjust shadow, resolution, antialiasing, draw distance and frame cap in Configure Settings. Reload after changing antialiasing. Ctrl+Shift+J exports active frame intervals, render time, heap where available, geometry, asset and query counts. It excludes user, scene and token data.

### Changes in 0.4.2

Select your caster and use Ctrl+Shift+A or the PF2e spell template button. For an emanation, check **Link to token** before clicking to place. Enter the reach beyond the body. A 10 ft emanation has radius 12.5 ft on a Medium creature and 15 ft on a Large creature. The linked sphere follows the center of the current token volume, including changes in elevation and PF2e size. Existing and unchecked areas stay fixed. **Include self** is independent of the link.

Moving or resizing does not change your targets or apply damage. Use Ctrl+Shift+Z and **Target current occupants** to refresh them. Visibility, obstruction and the world's minimum coverage still apply. The chat record describes placement. Remove linked areas before downgrading if you do not want older clients to show the placement snapshot.

The light on the ground, walls and scenery is a visual guide. The renderer caches six depth views per origin and prioritizes your preview, then shared previews, then saved areas, up to ten volumes at once. Other records remain available in Ctrl+Shift+Z. Fine trim, very large areas and grazing edges can show small sampling errors. Creature targeting uses volume samples and collision geometry separately.

For a 30 FPS cap, open **Game Settings → Configure Settings** on each client. Set Foundry's **Maximum Framerate** and the module's **3D FPS cap** to 30 and save. On the first enabled 3D scene load, the module initializes Foundry’s browser-wide cap to 30 only if no value has been saved. Explicit choices, including 60, are preserved. This native preference also applies to other boards on the same browser and origin. You can change it at any time. **Skip covered 2D drawing in 3D** reduces work on boards without native token vision. Disable it if another module needs to draw the underlying board. The native ticker and document updates remain active. Frame rate depends on hardware and scene complexity.

Back up the world, stop it, update the module in Setup and reload all clients. To roll back, reinstall the [0.4.1 manifest](https://github.com/AlexSerbul/Kars_3D_Support/releases/download/v0.4.1/module.json).

### Changes in 0.4.1

While a controlled miniature crosses levels, its visible 3D body follows accepted Fly waypoints, even if the native token leaves the current canvas. The route planner checks the committed native waypoint and waits for the current token on the destination level before resuming a mixed route. An interrupted move is never replayed. A level handoff that cannot settle within 15 seconds stops the route. Check the token and remaining actions before continuing.

Update in Foundry Setup with the world stopped. Reload all browsers. To roll back, reinstall the [0.4.0 manifest](https://github.com/AlexSerbul/Kars_3D_Support/releases/download/v0.4.0/module.json).

### Changes in 0.4.0

- Cylinder bodies follow the effective disposition, with blue for friendly, red for hostile and yellow for neutral. PF2e sets this from actor alliance. The selection ring stays independent. Portraits and GLB materials are unchanged.
- Link ground and airborne legs at Ctrl-click pins. Fly starts on the last pin’s horizontal plane. The altitude readout uses scene elevation in feet. One Fly destination can cross multiple levels. Pin at the deck elevation before switching to Stride. The 3D cutaway changes without reloading the native canvas. Native token levels update on movement. Foundry can automatically switch its underlying 2D level after the last owned token leaves. The 3D planner retains the camera during this handoff. Changing mode spends the rest of the current action.
- The path readout separates geometric distance from movement spent. Upward flight including diagonals costs double. Straight down costs half. Other flight costs normal speed. The planner carries fractions across pins and rounds the charge up once per action. Search uses one-foot steps and retains exact geometry for contact, treads, action boundaries and destinations.
- Movement plays at 1.5 grid units per second before native modifiers. Flight checks body clearance against architecture, terrain and miniatures. Open door leaves stay passable. The bounded search can miss long detours. Use intermediate pins. Terrain height uses center samples. Resolve falling, hovering, conditions and extra actions manually. Flight planning is encounter-only.
- The editor interface and saved scene format are unchanged. Back up your world, stop it, install the latest manifest from Setup and reload all clients. To roll back use the [0.3.3 manifest](https://github.com/AlexSerbul/Kars_3D_Support/releases/download/v0.3.3/module.json).

### Changes in 0.3.3

Walls between two undiscovered rooms stay under the shroud. The renderer omits their trim, door leaves, mounted torches and shadows too. A known side restores that section. Remembered rooms retain their boundaries until exploration is reset. Exterior walls remain visible. This requires published room volumes. The editor API, collision and visibility rules are unchanged.

### Changes in 0.3.2

Fog softens exposed ground at open boundaries. Walls, window sills and physical door leaves interrupt that gradient. Enclosed rooms can have a hard edge along their walls. Fog no longer uses an elevated translucent sheet or shades the near side of furniture with the edge gradient.

World-space route strokes, markers, targeting outlines and template guides respect depth. Labels, action costs, reaction warnings, leader lines, token HUD and pings stay in the interface. The native camera cutaway can intentionally reveal your miniature. Spell previews still describe the requested volume, while the separate obstruction check determines affected targets.

### Changes in 0.3.1

Under Configure Settings, adjust **3D fog softness (ft)** for this browser. The default is 2.5 ft on the visible side of undiscovered rooms. Set it to zero for hard edges or increase it to 5 ft. The stationary contour follows the scene. Hidden rooms retain an opaque core. The setting affects appearance only. Discovery, targeting, remembered rooms and the one-second reveal keep their existing rules.

### Changes in 0.2.5
- On a supported 3D board, clean up a pending native status-text scroll when changing scenes. The module uses Foundry’s animation API during canvas teardown. It leaves the core installation and scrolling preference unchanged.
- **3D resolution (%)** sets your scale from 40 to 100, default 100. **Adaptive 3D resolution** defaults on. At 16:9, it caps the 3D buffer at 1920 × 1080 at rest and about 1066 × 600 in motion before applying your scale. Turn it off to use the chosen percentage of the viewport throughout. At 2560 × 1440, 100% gives the full viewport and 75% gives 1920 × 1080. Ctrl+Shift+B toggles the adaptive setting for this client. Native sheets, token labels and route text keep their normal resolution.
- Prefer stairs with Shift when the linked upper floor or a neighboring step intercepts a click. Ordinary clicks still work for selecting that floor. Use O to separate tightly overlapping projections.
- Render profiled cliff cells and validate a roof opening across trimmed panels using the original roof outline. See API.md for editor details.

### Upgrade and rollback
Back up your world and old module before updating. Return all users to Setup and update via the manifest. For manual upgrades stop Foundry and move the old module outside Data/modules before extracting the new folder. Check that only one kars-3d-support folder is installed. Enable the module and reload. Test a copy of an existing scene first. To roll back, stop Foundry and restore the previous module and world backup. Ctrl+Shift+3 switches to native 2D.

### Known issues
- Foundry 14.371 can still report Pixi errors during a rapid change outside an active 3D scene. Wait for floating text to finish on native 2D boards. Reload an affected client if needed.
- Use Up and Down to inspect levels on stairs. Camera cutaways and targeting do not guarantee line of sight. Cover and per-observer stealth still need GM adjudication.
- Reaction attacks are manual. Reloading during a pause does not resume a route. Resolve the pending prompt or allow two minutes for expiry. Replan from the saved position. Check the action ring before resuming. The interruption may have spent an action without moving. GM and player should agree who answers.
- Performance depends on hardware and scene complexity. Loading a large scene or running several clients on one GPU may cause stalls. Frame times varied and larger scenes can be slower.
