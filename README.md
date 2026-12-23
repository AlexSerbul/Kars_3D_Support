# Kars 3D Support

Development build 0.1.2 for Foundry VTT 14.371 and Pathfinder Second Edition 8.7.2. Use a disposable world for this first multiplayer and actor-drop test. Other versions have not been verified. The runtime checks this exact pair. This build does not complete the M1 tavern walkthrough.

## Install

1. In Foundry Setup, open Add-on Modules, then Install Module. Paste the [manifest URL](https://raw.githubusercontent.com/AlexSerbul/Kars_3D_Support/main/module.json) and install.
2. Start a test PF2e world. Enable Kars 3D Support in Manage Modules and reload.
3. Create a blank scene. Right-click it in the Scenes directory, select Import Data and import the separately provided Foundry scene JSON. Activate the imported scene. Only gridless scenes with a Kars recipe open in 3D.
4. As GM, open an Actor compendium. Drag an actor onto the ground or a floor. Foundry handles import, permissions and actor linkage. PF2e provides the token footprint. A Medium miniature is 3 feet across in a 5-foot space.
5. Double-click a miniature for its native sheet. Grant players ownership through the world Actors directory. Keep rolls and damage in the native sheet and Chat.

## Play

Drag to orbit, right-drag to pan, wheel to zoom. Click to select. Hover and use T to target. Hold Alt to inspect visible rings. Right-click an owned miniature to pin its ring. Click the HP bar and enter -6 for damage, +6 for healing or =20 for a direct edit. During combat, click the pinned diamonds or reaction arrow to spend or restore them manually. With a single owned token selected, try right-clicking the ground outside combat or choose Stride or Step and left-click. Ctrl-click adds waypoints. Right-click undoes a pin. Escape clears planning. Movement is experimental. Use a GM to review movement and operate doors.

In Foundry keybindings look for Kars 3D Support. On the 3D board, Up and Down change the viewed floor for your client. They take priority over native arrow movement here. Use the two-level JSON for native Ground floor and Balcony support. Drop actors on the floor you are viewing. Switch to the balcony from the stairs before planning the final ascent. Ctrl+Shift+3 switches to the native canvas. Ctrl+Shift+F centers, Ctrl+Shift+U toggles the upper floor, Ctrl+Shift+R toggles the roof and Ctrl+Shift+B switches resolution. Rebind browser-reserved shortcuts as needed. The 2D fallback restores native token handling. The 3D geometry has no separate 2D background.

## Limits and rollback

Use trusted participants. The test scene has token vision disabled. Custom discovery, full navigation, reaction windows, 3D targeting templates and flanking integration are unfinished. Native PF2e rolls still use native measurements. No editor, asset pack or music add-on is required. The scene and game content are excluded from this repository.

Disable the module in Manage Modules and reload to return to native Foundry. Delete only disposable test scenes and actors if desired. Back up worlds before updates. Three.js 0.181.2 and OrbitControls are included under [MIT](three-license.txt).
