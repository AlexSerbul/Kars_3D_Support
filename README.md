# Kars 3D Support

## Kars 3D Support 0.4.65

Simple token shadows now fade smoothly from a neutral center to a soft edge. The circle size and Dynamic shadows are unchanged.

## Kars 3D Support 0.4.64

Logan from the Curse of Strahd pack now has animated head flames in Core and Grim. The existing miniature works without a pack update.

Grim prepares the fog transition images on joining the world.

When joining a published 3D scene, Support starts preparing static shaders while Foundry loads the board. Players on maps with secret doors wait for the normal visibility check. Tokens and newly arriving materials still finish during scene entry. The animation samples the latest native token position before drawing each 3D frame.

Publishing a 0% weather slider clears that effect even when another slider stays active. Use Scene Editor 0.1.33 for the matching draft fix. Reopen affected scenes in Build and publish the desired values once.

## Kars 3D Support 0.4.63

Movement now respects the Blocks movement checkbox on individual props and railings. Existing placements keep their defaults. Sight and targeting are unchanged. Use Scene Editor 0.1.32 to edit this setting.

Tokens can move out of overlapping tokens and solid props to a clear destination. Bushes, bedrolls and loose ground cover allow movement and stops. Sight and targeting are unchanged.

Melee reach rings and flanking highlights follow uneven ground and stay level on floors and foundations. During movement planning, the teal cone points away from each flanking ally. Its straight sides use the angle available at maximum reach, so some closer positions outside the cone can still qualify. Strike and Off-Guard rules are unchanged.

Targeting and area template previews outline hostile tokens in red, neutral tokens in yellow and allies in blue. Unidentified tokens stay yellow.

Scenes open faster with fewer stalls during loading. Surface textures use a shared CPU canvas, miniature downloads start alongside the model loader, and shader preparation runs in smaller batches. Existing visual settings and scene data stay unchanged.

Token effects and conditions fill from the top with consistent icon size and spacing at every zoom. Extra rows fold into a single arc per side when space allows. Round controls sit against the miniature base. Cover and flank icons show current rulings and include tooltips.

Outdoor mist now affects miniatures and their bases at the same strength as nearby scenery.

Build opens faster by reusing Play shaders. Rapid camera movement skips redundant redraws and shadow updates. Campfires cast softer shadows around the stone ring. Compatible with Scene Editor 0.1.31.

Each player can choose **3D token shadows** in Kars 3D Support settings. **Simple** (default) draws soft circles beneath tokens. **Dynamic** restores directional miniature shadows and self-shadowing. Changes take effect immediately. The **3D shadows** switch disables both token and scenery shadows.

Pair with Scene Editor 0.1.31 for weather controls, grass density, broken walls, barred gates, fitted pillars and cellars. The optional environment pack supplies additional scenery and winter materials. Players can use published scenes with the Editor disabled.

In Build, open **Weather** on the left toolbar. Adjust **Outdoor mist**, **Outdoor rain** and **Mud & puddles** independently. Set any to 0% to turn it off. Mud darkens exposed terrain and roads. Puddles spread across gentler ground and collect in wheel ruts. The pattern stays in place when you adjust the slider, even with rain off. Rain stops at roofs and upper floors, including balconies. Authoring rain requires the paired Scene Editor with the Weather tab. Players only need the updated Support module. Mist is lighter near the camera and reaches its usual density at 48 feet. Mist follows open air under balconies and walkways. Enclosed rooms stay clear. At zero, Grim still softens terrain edges. Generated grass follows the ground pattern and leaves road crossings clear. Changing density preserves the seed. Winter hides the blades while the winter textures are installed.

In Play, the camera stays near the map. Below an overhead floor or roof you can see its underside and the upper exterior walls while upstairs contents remain hidden by the floor cutaway.

### World shaders and scene changes

The GM selects **3D shader style** in the Kars 3D Support settings. Core is the default. Grim adds cool shadows, warm firelight and pale blue fog around terrain edges. The world choice applies in Play and Build. It does not modify the scene.

Grim prepares the two fog images in the background when you join with 3D enabled. Scene changes reuse them for both closing and opening. Core skips this download.

Use Foundry's **Preload Scene** before moving the group. Foundry handles the broadcast and its usual sounds and textures. Each client with 3D enabled also prepares scenery, surface maps and eligible figures from the published 3D scene in the background. Players only preload their own non-hidden figures. Other figures wait for normal Play visibility. The cache is local and bounded, so a large scene or a changed asset can still require loading on entry. Preloading does not open the map or run a fog transition.

When leaving Grim Play for a different scene, mist gathers over the old view for about one second. A new 3D view stays covered until its visibility check and first rendered frame are ready. Reduced motion skips the animated transition. Redrawing the same scene does not trigger the closing effect.

## Kars 3D Support 0.4.47

Camera movement now fades roofs during adaptive rendering. Trees up to 40 feet tall retain their crowns in close views. Slow loads use the Foundry progress bar alone. Recovery links appear if loading is interrupted.

## Kars 3D Support 0.4.43

Scene Editor 0.1.23 remains compatible. Faster Build and Play transitions reuse unchanged scenery and lighting resources. Native loading progress and upper floor preparation reduce surprises on first access. Double doors share a control. Walking supports longer outdoor approaches and teammate transit with clear destinations. Switching selection protects the active route. Outdoor flying tokens respect sight and tree crowns follow camera height in Play.

## 0.4.42

Install Support first, then Scene Editor 0.1.23. Exploration allies can pass each other but must end on free ground. This update improves terrain and stair routes, restores furniture collisions, corrects roof color and camera cutaways, follows elevation changes, reveals the next floor at eye level, softens fire shadows and reuses scene resources during GM mode changes.

## 0.4.41

Model and surface downloads now track progress and retry transient network errors.

## 0.4.40

Update 3D Support first, then Scene Editor 0.1.22.

- Choose solid stone stairs or timber treads on supporting beams. Existing flights retain their look until edited.
- Rails leave stair entrances clear. Movement uses miniature base clearance, including beside a wall. Combat reach and rules distances are unchanged.
- Hold Shift with WASD to pan twice as fast. Held keys stay with the 3D camera. Solid floors block hover, clicks and drops on tokens underneath.
- Camera cutaways fade roofs. A floor cut trims the chimney and hides smoke above it. Local lights respect the nearest solid floors above and below their source.
- Build updates lights and rails without rebuilding unrelated geometry. Returning to Play can reuse linked shaders and has a shorter fade after the complete scene is drawn.

## Earlier updates

Scene Builder now updates only the affected props when moving, deleting or undoing ordinary furniture edits. Meadow grass returns where objects move away and stays hidden under overlapping furniture. Changes to light sources, rails and structures still use a full rebuild. Works with Scene Editor 0.1.20.

Pair with Scene Editor 0.1.20. Build reuses prop previews and unchanged scenery. Surface picking skips distant terrain. Seats allow movement, floor decorations lie flat, and sheltered fires cast stronger light in daylight. Floor controls now stay in 3D. Publishing preserves existing Foundry levels. No token or furniture scaling changes.

## Roads and Workshop selection

Use Scene Editor 0.1.20 with this version. In Workshop, choose Roads and click the centerline on existing terrain. Set the dirt path width in feet and adjust flattening. Zero follows the original relief. Higher values level the cross slope while preserving the climbing path. Place an endpoint near another road to snap to it. Hold Alt to bypass snapping. Preview and confirm, then use Reshape to edit the road. Connections are geometric. Check adjoining endpoints after rerouting a branch. Ends at terrain boundaries continue at full width. Interior ends fade. Painted roads share the terrain draw and leave cliff faces untreated.

In Build, manual floor assignments control cutaways without moving objects or changing Play elevations. Select an elevation to work under its roof and upper stories. Use Show all floors to restore the building. Shift-click or Ctrl-click to toggle additional objects. Each visible selected mesh gets a highlight independent of its shared material.


## Miniature bases

In Configure Settings, choose **3D token base** under Kars 3D Support. Round is the default. Hexagonal and Square use the same slate, iron and brass finish. Changes apply to the whole world. In 3D Play, open a token or prototype's Appearance tab and choose **Base shape** to override the world setting or select **World default** to follow it again. Existing explicit choices are preserved. Show token base still controls visibility independently of shape and model scale.

## Architectural finishes and color

Install Kars Scene Editor 0.1.17 alongside Support for its surface library and Build color wheel. Play can load the textures with Editor disabled as long as the module files are installed. If a texture pair is unavailable, Support uses the underlying material. Untagged floors with an existing tint retain their older appearance.

In Build, select a material on a fixture or surface, choose a color and apply. The change belongs to that object and material. Clearing a color restores the authored finish. Painted details can be edited separately where the model defines a mask. Opposite wall faces, corner stones or beams, opening surrounds, door leaves, hardware, glazing, roofs, fascia and gables support independent colors.

Roof choices include pantile, slate, cedar, thatch and copper. Grass and earth vary continuously in world space. The optional stone hearth chimney extends 1–100 local feet above the mantel and scales with the prop. Smoke follows the existing fireplace light switch. Choose enough height to clear your roof.

In Scene Editor, a raised Foundation can extend past the walls and accept exterior entry stairs. The default projection is 3 inches beyond the wall face, with a narrow beveled lip on uncut foundations. Its top remains walkable. The sides block ordinary travel through the masonry, and entry stairs still check clearance, doors and other obstacles.

Normal and roughness maps supply relief on the existing surfaces. The decorative opening frames, leadwork, ironwork and roof edging do not change pathfinding or token sight. Roof and wall cutaways still follow their parent sections.


## Existing props

Install Support 0.4.31 and Scene Editor 0.1.17 together before publishing a scene. Table, Chair, Bed, Chest, Shelf, Torch, Round pillar and Square pillar use the corresponding Core models automatically. Old records can be opened without saving. Republished fixtures retain the original dimensions, roll, pillar height, collision and light keys through the legacyAsset field. Per-material colors override the original tint. New decorative props without this marker keep their own size and behavior.

Keep the Editor files installed even if the module is disabled. If a replacement model is unavailable, a stand-in keeps the old obstacle visible. Railings retain their authored guides and gaps and use the structural timber finish.

## Outdoor scenes and lights

Install the matching Kars Scene Editor package on the server for scenes that use its Core props. It supplies the model files under modules/kars-scene-editor/Core. Keep that package installed for Play even when the editor is disabled. Support remains usable without it for scenes that do not use those assets.

Camera-driven roof cutaways fade even during adaptive rendering. Explicit floor and roof selections remain immediate. Trees up to 40 feet tall at their placed scale keep their crowns at every camera height. Taller trees hide their crowns below mid-height.

Outdoor props share geometry where possible. Camera culling preserves offscreen shadow casters. The sun reuses a static shadow snapshot when miniatures move. With shadows enabled this can use about 32 MiB of extra GPU memory at 2048². Full canopy views can still miss the frame cap on integrated graphics.

For scenes published with linked lights, the active GM synchronizes tagged AmbientLight documents to the light fixtures. Moving or deleting a fixture updates or removes its linked lights. Use the Lighting tool in Play as GM to toggle an unlocked light. Light controls remain centered on each source when the camera moves. Zoom in to separate nearby controls. Flames have animated three-dimensional silhouettes. Ordinary unrelated native lights are left alone.

## Miniature position and facing

Token Configuration → Appearance adjusts model scale and local offsets in feet. X moves the model sideways, Y forward and Z up. Offsets turn with the miniature. Reset returns to 1× and zero offsets without changing the model or its base. Grid size, collision, sight, elevation and movement distances are unchanged.

In Play the final direction of travel is saved with movement. A supported public attack can also save a visual heading when an authorized GM is in Play. Without a GM, an eligible active owner can save it. Manual rotation overrides the saved heading until the next action. Entering combat no longer adds an automatic lean.

## Static miniatures

In a Kars 3D scene open Token Configuration → Appearance, or edit an actor’s prototype token. Normal Foundry token configuration and file browsing permissions apply. Saving a prototype changes future placements. Edit a placed token to change that instance.

- **Select Model** opens the GLB picker. Leave it blank for the neutral, untextured humanoid at modules/kars-3d-support/minis/Humanoid.glb. Previously bundled model paths now resolve to this miniature without rewriting your scene. Custom files elsewhere keep their own appearance. Invalid custom models retain the cylinder fallback.
- **Select Model Folder** in Prototype Token → Appearance saves a local folder with a trailing slash. Drag the world actor onto the native 2D board or into 3D Play to choose a GLB from that folder. Each placement samples independently, so repeats can occur. Subfolders are ignored. Empty, unavailable or inaccessible folders use Humanoid. The placed token stores one file and keeps it through reloads. Use Select Model on that token to override just its miniature.
- **Select Texture** overrides the base color map for that token. Use a local PNG, JPEG or WebP matching the model’s UV layout, up to 4096 pixels per side and 16 MiB. Clearing restores the embedded appearance. Invalid overrides fall back to the embedded map. Paths must be in modules, worlds or assets.
- **Show token base** defaults to on. The miniature rests on the ground when off. Team colors are disabled. Selection and targeting remain available. Appearance does not change collision, vision or movement size.

For PF2e Small creatures the miniature is two-thirds normal height. On a 5 ft square its visible base is 2 ft across and the selection ring follows it. Medium keeps a 3 ft base. This affects presentation only. Manual scale multiplies the new height and local offsets stay in feet.

Static GLBs may set `scenes[scene].extras.karsMiniature` to `{"version":1,"nominalHeight":1.2,"center":[0,0]}`. Use metres in the final glTF scene after node transforms. The height is the reference standing height shared between poses. The center is the horizontal X and Z foot pivot within the geometry bounds. Invalid or absent hints keep the original bounding-box fit. The mesh minimum determines grounding.

To preserve differences between characters on equal-sized tokens, set the same optional `referenceHeight` in metres on every member of the group. For example, use `{"version":1,"nominalHeight":2.07,"referenceHeight":1.76,"center":[0,0]}` for a 2.07 m character alongside a 1.76 m character. Give each pose and equipment variant the same reference. Keep each character's own standing height in `nominalHeight`. A helmet adds height naturally. The reference must be a finite number between one quarter and four times the nominal height. Otherwise the nominal fit still applies. The model scale control remains a multiplier. Base dimensions, reach, sight and collision stay tied to the token.

Native 2D appearance is retained. Imported models are static and must be self-contained GLB files up to 32 MiB. The bundled humanoid requires no optional pack and ignores texture overrides.

## Optional performance setting

In Game Settings → Configure Settings → Kars 3D Support, leave **Skip covered 2D drawing in 3D** enabled and turn on **Also skip 2D drawing with token vision**. Save changes on each client. This new option defaults to off. Switching either setting off restores native drawing in vision-enabled Play.

This applies only while a Kars 3D scene covers the board in Play with individual fog exploration. Foundry continues computing sight and saving exploration. Shared fog and disabled exploration keep their previous behavior. Return to 2D to draw the native board normally. Leave the option off for modules that sample the live native board image. Existing choices for Build and scenes without token vision are unchanged.

For Foundry VTT generation 14. Tested core version 14.371. The module bundles Three.js and requires no particular game system, editor, asset pack or rules provider. Use a disposable world with trusted players.

**Upgrading from 0.4.2 in a PF2e world?** Install and enable [Kars PF2ePlus](https://github.com/AlexSerbul/Kars_PF2ePlus) alongside Support to retain system-specific movement costs, flanking, HP, reaction prompts and spell card integration. Plus requires Pathfinder Second Edition 8 or later. Support runs independently for manual play. The scene format and editor API remain at version 1.

## Areas and wall faces in 0.4.19

In Play, choose **Manage Areas** in the token or Regions tools, or press Ctrl+Shift+Z. Hover a row to highlight its area. Use **Target** to refresh targets, or **Remove** to delete a placement you control. A placed spell stays on its caster token. Moving a linked emanation updates the area. Removing a placement leaves the original chat card and other placements alone.

To create a native Foundry Region, choose a rectangle or circle and click two points, or click the vertices of a polygon in order. **Save** closes the polygon. Set the bottom and top in feet. Check **Visibility** before saving. New GM drawings start as GM only. Player drawings are visible to everyone with access to the area. Players need native create permission and an unpaused game. Use the native sheet for permissions, behaviors and complex shapes. Redrawing in 3D is limited to simple custom Regions. The renderer withholds a custom volume if part of it crosses unknown space. A native visibility setting controls presentation and is not a guarantee of data secrecy.

Manual areas support bursts, emanations, lines, cones, cubes, cylinders, rings and squares. When an effect omits height for a cylinder, ring or square, enter it in the placement panel. Ctrl+wheel adjusts elevation. Escape cancels. To use compatible sheet and inline prompts in PF2e, enable Plus 0.1.6 or later.

Integrations may check the Support v1 API's playing flag, listen for kars3dPlay(boolean) and check supportsArea(spec). Call beginArea(tokenPlaceable, spec, validate) synchronously and claim the click only on true. The optional validation callback must return true at start and commit. Supply kind and size in feet, with optional range, line width and applicable height. Size is radius for round shapes, side for square and cube, and length for line and cone. Rings require size as outer radius and innerRadius for the excluded center.

Painted wall sections retain independent inner and outer faces in Play. Stone uses masonry, stone corners and opening trim. Existing walls keep their default finish. Use a compatible Editor for painting. Scene format v1 is unchanged.

## Underground by floor in 0.4.18

An editor can mark a cellar Underground and leave the outdoor floor above it open. Use Up and Down to inspect floors. The observer's actual position determines discovery. Unassigned space is dark on an Underground floor. Create rooms and cut a physical stairwell through the floor for access between stories. Underground applies to the entire elevation interval, so it cannot distinguish unassigned caves and outdoor terrain side by side. Ordinary enclosed rooms can still have independent exploration.

Existing scenes without a floor list retain their original scene setting. New scenes default to open air. Scene format v1 accepts undergroundFloors as an ascending list of {y, underground} records. Each base applies up to the next base. The lowest and highest extend outward. The renderer accepts up to 64 switches between modes. Editors should set the old scene flag true whenever any floor is Underground to keep older versions conservative. The API exposes undergroundAt(map, y). No native levels are created by this setting.

## Changes in 0.4.17

Foundry controls remain available as the protected board loads. Explored rooms gradually turn grey when sight is lost. Returning to Play rebuilds the wall cutaways used by the selected miniature.

On an authored stair flight a token can use one full square between parallel wall centers. Click a tread partway up to see through a real stairwell before continuing to an unexplored landing. Solid obstructions and GM visibility restrictions still apply.

## Door state and visibility in 0.4.15

During exploration you can click the round door icon while walking to redirect the current token. Escape, a different door or a new destination supersedes the queued interaction. A stationary GM retains direct door controls. When a foreground wall or prop blocks the selected miniature, the camera opens a soft viewing area on that blocker. Trim follows its wall section. Nearby furniture and walls behind the miniature remain solid. Rings and reach do not trigger the effect. Very narrow overlaps may receive only a silhouette cutout. Camera fading leaves game sight and targeting unchanged.

When the active GM enters a Kars scene in 3D Play, Support prepares tagged, nonblocking native Wall doors outside the map for ordinary unlocked doors between two unambiguous rooms. Without a GM, players connected to an unpaused server can use these doors with an owned token and Foundry’s **Open and Close Doors** permission. Both rooms must already be explored by that player. Unknown, ambiguous, exterior, locked and secret doors require a GM. Changes persist for everyone through native door state. The active GM synchronizes them into the 3D scene on return.

Use trusted clients. Foundry enforces door permission and locks. Support checks ownership, proximity, obstruction and room knowledge in the client. A modified client with native door permission can bypass these extra checks. Support never grants players Scene editing rights.

**Removal** — Back up the world. Visit each affected scene in 3D Play as the active GM to synchronize changes. Disable Support before removing generated walls. A GM can identify them by the kars-3d-support.playDoor flag with version 1. Remove only those generated walls. Leaving them in place does not block movement, sight, light or sound.

## Installation

In Foundry Setup, open Add-on Modules and choose Install Module. Paste the [latest manifest URL](https://github.com/AlexSerbul/Kars_3D_Support/releases/latest/download/module.json). For a manual installation, use the ZIP on the [release page](https://github.com/AlexSerbul/Kars_3D_Support/releases/tag/v0.4.13).

1. Back up the world before installing. For manual installation with Foundry stopped, place the module folder at Data/modules/kars-3d-support. Move earlier copies outside Data/modules.
2. Start Foundry. Enable Kars 3D Support in Manage Modules and reload all clients.
3. Import a compatible gridless scene with a v1 Kars recipe into a blank scene. Use feet and a grid distance of 5. No maps or actors are bundled.
4. Drag actors onto clear ground. Token dimensions come from Foundry. Set ownership, unpause and double-click a miniature for its native sheet.

## Changes in 0.4.13

- During loading, the board stays black while Foundry’s sidebar, Chat and windows remain available. The board fades in over one second after the first protected frame. Reduced motion skips this fade. Foundry’s progress bar handles slow loads. Reload and Return to join appear only if loading is interrupted.
- Select Underground in a compatible editor to use invisible room ceilings and dark unassigned space. Assign rooms around all playable floors and define openings. GM overview and Build remain unrestricted.
- In 3D Play, the GM can right-click a miniature and choose **Ghost token** beside the encounter controls. The miniature is replaced by a translucent GM-only ghost icon. Click it to **Restore token**. A token hidden before ghosting stays hidden after restoration. Other copies of the same actor are unaffected.
- Ghosting removes this token from Kars movement, targeting, sight, area effects and cover. It suppresses native light and vision while Support is enabled. It preserves the actor, saved token settings and initiative slot. Restore ghosts before disabling Support. The button does not revoke actor permissions or erase prior chat, explored terrain or already applied effects. Other modules that query scene documents directly should skip tokens for which `game.modules.get('kars-3d-support').api.isGhost(token)` returns true.
- The token ring scales down at a distance. Add to Encounter uses native permissions. Initiative and encounter start are separate actions.
- In Build, select a prop or railing and toggle **Blocks movement** in its inspector. This affects that placement only. Existing scenes use the usual defaults until edited. Sight and targeting stay unchanged.
- Tokens can move out of overlapping tokens and solid props to a clear stop. A token centered inside a wall can leave that segment. Other obstacles, closed doors and locked rooms still apply. Bushes, bedrolls and loose ground cover allow movement and stops without changing sight.
- During exploration the destination circle shows occupied space. Right-click again to redirect or press Escape to interrupt. A nearby legal stop may replace a blocked destination.
- The GM can set **Token Movement Animation Speed** from 5 to 100 feet per second in increments of 5. The default is 20. Movement costs and action allowances are unchanged.
- When the GM is offline, players can move around unexplored rooms through known space. Native pause, permissions and connection requirements still apply.

## Changes in 0.4.12

- Use Open top in the Editor for a courtyard. To discover it from outside, an observer needs a clear view through the opening to the interior. Orbiting the camera and hiding a roof do not change sight. Very narrow gaps may fall between sight samples.
- The default soft fog edge remains 2.5 feet. Repeated reveals reuse edge textures and update changed floor bands. Choose zero softness for hard edges.
- Travel updates follow animated progress. Adaptive resolution waits for a quiet interval before restoring detail. Scenes with many torches prioritize nearby dynamic lights.
- Optional rules providers can request cover on demand and restrict identification by observer.
- Hover over a door or its empty frame in Play to outline the visible leaf and show a round door control. Only the round icon operates the door. Right-click shows two inactive placeholders for locks and tools. Escape dismisses the controls.

## Controls

| Input | Result |
| --- | --- |
| Middle drag, wheel | Orbit, zoom |
| WASD or right drag, Q/E | Pan, rotate. Hold Shift with WASD for double pan speed. |
| F, O | Follow the selected token, toggle overhead view |
| Shift + right-click outside combat, Shift + left-click while planning | Prefer an obscured stair tread over its own linked upper floor |
| Up / Down | View an adjacent available level without moving tokens |
| Left-click, Shift-click | Select an owned miniature, change multiple selection |
| Hover, Alt, right-click miniature | Inspect, show all visible rings, pin your ring |
| T, Shift+T | Target under pointer, add or remove one. T on empty ground clears targets. |
| Left-click the round door icon | Open or close. During exploration one selected owned token can walk into reach before acting. Keep the threshold clear for closing. Players need an owned token, an active GM viewing the same 3D scene and unpaused play. |
| Right-click a destination outside combat | Start walking immediately |
| Walk or Fly in combat | Preview, then left-click to move. Ctrl-click for a waypoint, right-click to undo, Esc to cancel. Change movement type at a pin. |
| Ctrl+Shift+A | Place a manual area with one owned caster selected |
| Fly with Ctrl+wheel | Raise or lower the next waypoint one foot per notch. Keep rolling across levels. The 3D cutaway follows the aim. |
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

## Manual play

Movement follows the selected route with collision checks. Manual paths have no speed allowance, action cost or automatic interruptions. Manual areas use sampled volumes and obstruction checks. Check **Link to token** for an emanation to follow the token and retain its reach beyond the token body. Existing placements stay fixed. Movement and resizing never retarget or apply damage. Ctrl+Shift+Z retargets visible occupants. A source owner or GM may remove an area. Deleting the source removes its areas.

An optional system provider may supply movement types and costs, attack and reaction checks, action counters, sheet resources, status icons and chat template integration. Use the same module configuration at every seat. An unavailable or incompatible provider leaves manual play available. Existing session records stay in place. Only resume an interrupted encounter after checking its native documents.

The v1 scene format remains compatible with published scenes. Editor 0.1.6 adds open-top rooms. With published room volumes, players see a dark shroud over unexplored rooms. Previously explored interiors are grey. Entering a room or seeing through a clear portal reveals its group. Windows require the same eye to be within 10 feet. Select one owned observer to inspect its creature vision. Deselect to combine owned observers. The GM can reveal, force shroud, clear an override or reset knowledge for one player or the party. A reset permits immediate rediscovery. Confirming **Reset Fog of War** under Foundry’s Lighting controls also clears the viewed scene’s 3D room memory for all players, including offline users. Current sight repopulates immediately. Explicit GM reveal and shroud overrides remain. Cancel leaves memory untouched. The active GM needs the module enabled. Keep ordinary native permissions in place. These are display rules for trusted players.

The light on the ground, walls and scenery is a visual guide. The renderer caches six depth views per origin and prioritizes your preview, then shared previews, then saved areas, up to ten volumes at once. Other records remain available in Ctrl+Shift+Z. Fine trim, very large areas and grazing edges can show small sampling errors. Creature targeting uses volume samples and collision geometry separately.

For a 30 FPS cap, open **Game Settings → Configure Settings** on each client. Set Foundry's **Maximum Framerate** and the module's **3D FPS cap** to 30 and save. On the first enabled 3D scene load, the module initializes Foundry’s browser-wide cap to 30 only if no value has been saved. Explicit choices, including 60, are preserved. This native preference also applies to other boards on the same browser and origin. You can change it at any time. **Skip covered 2D drawing in 3D** reduces work on boards without native token vision. Disable it if another module needs to draw the underlying board. The native ticker and document updates remain active. Frame rate depends on hardware and scene complexity.

Under Configure Settings, adjust **3D fog softness (ft)** for this browser. The default is 2.5 ft on the visible side of undiscovered rooms. Set it to zero for hard edges or increase it to 5 ft. Explored room surfaces turn grey over one second when sight is lost. Creatures and targets lose visibility immediately, and unexplored rooms stay black. The stationary contour follows the scene. Hidden rooms retain an opaque core. The setting affects appearance only. Discovery, targeting, remembered rooms and the one-second reveal keep their existing rules.

- **3D resolution (%)** sets your scale from 40 to 100, default 100. **Adaptive 3D resolution** defaults on. At 16:9, it caps the 3D buffer at 1920 × 1080 at rest and about 1066 × 600 in motion before applying your scale. Turn it off to use the chosen percentage of the viewport throughout. At 2560 × 1440, 100% gives the full viewport and 75% gives 1920 × 1080. Ctrl+Shift+B toggles the adaptive setting for this client. Native sheets, token labels and route text keep their normal resolution.

## Limitations and rollback

Each client draws the scene. Large maps and full pixel resolution can reduce frame rate. Keep adaptive resolution enabled if movement stalls. Wait for native floating text to finish before rapidly switching scenes. Use Ctrl+Shift+3 for native 2D. To roll back, stop the world and restore the previous compatible module and world backup.

### Invidiak

Select the Invidiak GLB in Kars Asset Pack 0.1.4 or later. The embedded emissive texture lights the eyes and spectral markings. An optional local particle layer follows the figure's facing, scale and offsets. It casts no shadows, adds no scene light and has no hit target. Other miniatures retain their existing appearance.

GM placement in 3D shows the miniature and its facing before the drop. A model folder skips the last choice in that scene if at least two distinct GLB paths are available. Reach and reaction guides are limited to a started encounter on the viewed scene. Adaptive resolution eases during sustained camera movement.

## Lighting and camera

Daylight follows scene darkness. Newly linked blazes give 20 feet of bright light and dim light out to 40 feet. Publishing updates old generated radii when both still match their previous defaults. Keep custom light radii and smaller wick sources.

When shadows are enabled, up to two fixed blazes use 256-pixel cube faces and four filtered samples. The filter widens from 4 to 32 feet from the emitter, independent of the camera. The sun keeps its 2048-pixel map. Scenes with more than 18 emitters use pooled lighting without local shadow maps. The renderer reuses static scenery shadows and redraws moving doors and miniatures into the sun and fire maps. The two point-light snapshots together use about 8 MiB of extra GPU memory.

Set **3D camera vignette (%)** in the client module settings. The default is 8%, the maximum is 20%, and zero disables it.

### Dynamic models

In 3D Play open Token Configuration → Appearance → Dynamic models. GMs and Trusted Players with token configuration and update rights can add named GLB rules and reorder them. Save with Update Token. Prototype rules copy to new placements. Each placed token keeps its own selection.

The first matching rule wins. Select an active condition, choose an effect or drop an accessible effect item, set a strict HP threshold (fixed or percent, excluding temporary HP), or choose Dropdown. For a manual override put Dropdown first. On a character's Actions tab choose a named model or Automatic to clear the manual choice. A higher priority automatic rule can temporarily supersede a choice.

For **Active effect**, choose **Any stage** (default), **Exactly**, **At least** or **At most**. For a six-stage transformation, choose **Exactly** and enter **6**. The rule stops matching when the counter drops to 5 or the effect ends. Numeric comparisons use the current counter, never the effect level, maximum or duration. Affliction stages can also be matched when the system provides them. Onset does not match a numeric stage.

Turning off **Show token icon** hides that effect on the 3D ring for everyone, including owners and GMs. Its model rule still works, so the visible transformation can give away the effect.

Each authorized viewer loads the base and candidate GLBs into the shared model cache. Use local GLBs with embedded textures. A missing replacement falls back to the base. Blank scale and local offsets inherit the base. Its optional texture returns with the base. Swaps are instant and do not modify native 2D art, movement, facing, or rules. Existing 2D image rules stay separate.
