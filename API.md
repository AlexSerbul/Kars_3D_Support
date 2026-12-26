# Runtime contract v1

Get `game.modules.get("kars-3d-support").api` after Foundry ready. Supported builds expose version 1. Other builds leave the native board in place. No editor or asset module is needed. All authoring changes should start with a copy. Keep native documents outside the recipe.

The optional v1 recipe field `underground` defaults to false. When true the renderer masks unassigned areas for players and treats room tops as sight barriers, respecting connected volumes and authored openings. Room groups with remembered exploration remain grey. The camera can pass through the logical ceilings.

## Scene coordinates

Use a gridless Scene with feet as units, 5 ft per grid unit and native levels ordered by elevation. `coordinates(canvas.dimensions.sceneRect, canvas.grid, recipe.origin)` returns `fromBoard(px,py,elevation)` and `toBoard({x,y,z})`. The scene rectangle center maps to the origin in feet. East is +X, height is +Y, and north is +Z. Board Y increases south. The Three.js renderer negates world Z. Token x and y in Foundry refer to the top left. Use the document's center helper before conversion.

## Stored recipe

The Scene flag `kars-3d-support.scene` is plain JSON. `example()` returns a new minimal, terrain-free landing. Play uses physical floor and foundation elevations for local cutaways. Token movement preserves its Foundry level. Keep Foundry version metadata on Scene export to prevent legacy level migration.

| Field | Contract |
| --- | --- |
| version, revision | Schema version 1 and a positive, increasing integer |
| origin, camera | Required center {x,z} and optional camera focus {x,y,z} |
| terrain | Optional flat {west,south,w,h} in feet |
| objects | Ordered shapes with unique string id, kind, base y and points. Shape points are plan pairs {x,y} where the second coordinate means north. Other positions are XYZ. |
| Floor, Foundation | Simple perimeter. Optional foundation depth. FloorCut uses floorOwner to subtract a polygon. |
| Wall | Ordered polyline, optional closed, rise, openings array. Each opening supplies distance along wall centerline, width, height, window and arch. |
| Stairs | stairs.steps with center x,y,z, width and depth. Pair with ordered stops in XYZ. Supply slab id, cuts as west/east/south/north rectangles and filled. |
| Gable, Flat, Shed, Patch | Supply roof data, direction, overhang and rise. Preserved patches carry roof gradient, intercept and eaves. |
| fixtures | Asset string with mount center XYZ, heading in radians and uniform scale, or rail data. Keep host, local and authoring fields on round trip. |
| doors | Unique id, hinge, closed and swung XYZ endpoints, open boolean, height, arch and double. Each leaf is independent. Only closed leaves block. |

## Read, edit and publish

`snapshot(scene)` returns a detached recipe or null. `validate(recipe)` returns structural errors. The editor remains responsible for polygon topology, dimensions, supported stair cuts and asset compatibility. Retain unrecognized fields. On a new scene pass 0 as the expected revision. Call `await publish(scene, draft, expectedRevision)` from the active GM. It checks the current revision, rejects concurrent local writes and returns the new revision. Refresh the draft on any conflict. It never activates the Scene. Native level creation and configuration are separate Foundry operations.

Listen to `Hooks.on("kars3dReady", ({sceneId,revision}) => ...)` for a rebuilt board. `visible` reflects the local 3D view. `point(tokenId)` returns screen pixels or null. `spatial` exposes cylinder metrics, area samples, inclusion and flank geometry. Never infer native permissions from scene geometry.

## Assets

Read `slots` for wood, plaster, glass, metal, fabric and light. Call `registerAssets(packId,{key:"models/prop.glb"})` with lowercase identifiers, relative packaged GLB or WebP paths and no parent traversal. `resolveAsset("pack-id:key")` returns the module path or null. Registration is a lookup contract. The private preview uses built-in placeholders and does not load external art.

## Private M2 extension · Support 0.2.2

Version 1 remains in place. Check capabilities after ready. The active GM can call await authoring.open(viewedScene,detachedRecipe), authoring.preview(next), authoring.level(base,showRoof), authoring.focus(xyz), and await authoring.close(). Open and close switch input ownership. A scene teardown also closes the preview. These calls keep the shared renderer, controls and scene. Use kars3dInput for board pointer events during Build. authoring.overlay(fn) subscribes to redraw and returns an unsubscribe callback. authoring.project(xyz) returns [screenX,screenY]. authoring.plane(event,y) and authoring.pick(event) return an XYZ point or null. await authoring.roofFaces(object) yields editable planes. diagnostics() exposes renderer counts, floor, roof and camera state.

geometry(recipe) returns surface, walk, plan, clear, landings and edges from the same navigation builder as Play. terrainHeight(terrain,point) samples the rendered triangle grid. roomAt(recipe,point) returns a group ID or null. portalGraph(recipe) resolves overrides, endpoints, ambiguity and light transmission. zonesAt(recipe,point) returns containing volumes. None grants movement or vision by itself.

Additional optional recipe data includes rooms with y/top, plan points, group and override, portals with opening and side references, zones with shape, rise and target, editable cubic knots with in/out offsets, sampled terrain and rotated treads. Grade samples run west to east by rows from south to north at 1 ft. Stair cuts may be plan rings. Stairs and closed leaves use the same XYZ positions for rendering and navigation. A secret closed leaf is withheld from player picking and concealed with wall geometry. Flag data is still accessible in a trusted world.

Publishing ignores legacy nativeLevels and leaves existing Foundry levels untouched. Publish with an expected revision through the active GM. This is an optimistic client check, not a server transaction across competing sessions.

Support 0.2.2 adds authoring.stairRim(stair, elevation), returning the path used by the renderer for a stair opening. Public cliff and slope queries take terrain, east and north in feet. Roof.cone is represented by the cone boolean on a Gable's roof record. Furniture roll is measured in degrees, local before yaw. Secret leaf records may specify secretSide as both, from or to and revealed as an array of native User IDs. The side is evaluated from owned visible tokens at the opening elevation. GM views keep all leaves.

authoring.roofClear(roof) checks the aperture width and crown at each infill strip against both faces of the sloping roof. Support emits the solid and glass sections, keeping the doorway void and both halves of an opening across the ridge. Use the same opening distances as a closed wall on a Gable or Shed. Clear apertures before replacing the roof with trimmed patches.

## Support 0.2.5 additions

The v1 Play and authoring contract is backward compatible. `authoring.pick(event, {preferStairs:true})` prioritizes treads over their own linked upper slab only. Shift on a pointer event selects the same mode by default. Explicit false opts out. Near a projected tread center, the closest intersected center within 9 CSS pixels wins. An unrelated intervening slab still wins over stairs. Use the normal picker for choosing the floor itself.

A Patch may carry `roof.openingPath`, an ordered array of at least three original plan points. Station distances reference this closed path, independent of the trim contour. Replicate the same opening ID and dimensions across the participating faces. Keep one editable host and one door per physical leaf. `authoring.roofClear(objectOrArray)` accepts the previous single object or all participating faces of one roof. It checks the union of surviving intervals per opening ID. A duplicate span cannot make up missing coverage.

On terrain with one-foot samples, an entry in `terrain.faces` with mode Cliff can specify profile 0–0.45, bandScale 0.1–200, bandAngle in degrees and shade 0, 1 or 2. Nonzero profiles subdivide a cell into 8 by 8 quads with original heights on every perimeter edge. Terrain height queries interpolate the same triangles. Navigation rejects cliffs. The detailed mesh guard is 1,250,000 total quads counting 64 per profiled cell. Default flat or unprofiled terrain needs no new fields.

Diagnostics also include moving and pixelRatio. Balanced rendering lowers pixel count only while the camera changes. All projected input and overlays stay in CSS pixels. Full resolution remains available through the existing binding.

## Support 0.3.0 · client integration

No migration required. Published v1 rooms keep their ordered footprints, y inclusive, top exclusive and group identity. Multiple volumes may share one group. Portal links use live room IDs or outside, with explicit endpoint overrides first. Geometry must allow the same continuous ray. A disabled, orphaned or ambiguous portal does not grant discovery. Closed leaves obstruct their own spans only. Polygon vertices narrow a rectangular aperture.

Listen with Hooks.on after initialization. These local signals describe observations from a client. They must never authorize operations, trigger duplicate rule changes or be treated as a secure server feed. Filter by sceneId. Rebuild from the current snapshot after reconnect.

| Hook | Additional payload |
| --- | --- |
| kars3dReady | revision after recipe load or publication |
| kars3dMove | tokenId and point in world feet from a native token update |
| kars3dTarget | userId, tokenId, on boolean |
| kars3dCombat | action create/update/delete, combatId, round, turn |
| kars3dDoor | doorId and open boolean when a visible leaf changes |
| kars3dExploration | states keyed by group, 0 concealed, 1 remembered, 2 bright |

Token flags in the module namespace include miniature {asset,scale,yaw,base}, directional cover and flank by attacker ID, committed areas, current turn budget and interruption markers. Use registerAssets(pack,entries) with a local GLB and set miniature.asset to pack:key. Distinct instances share source model geometry and textures. Do not edit transient travel or answer records from other modules.

The worker builds a spatial index from a snapshot and reuses unchanged observer queries. A leaf-only revision updates dynamic edges and invalidates intersecting sightlines. Replies are accepted only for the current request. A browser denying worker startup uses local computation. api.performance() returns aggregate counters without camera coordinates. api.diagnostics() remains available locally and includes camera state. Use the performance report for sharing.

## Optional rules provider v1

The API object is created in the init hook. A provider calls game.modules.get("kars-3d-support")?.api?.registerRules(adapter) once during setup. Registration returns true for one supported v1 provider and is idempotent for that same object. The remaining scene and authoring functions are installed on the same object at ready. No package lookup or system selection occurs in Support.

See rules.mjs for the required synchronous functions and configuration fields. editHP may return a promise. attach(token, context) receives body, allowed, clear, center, distance, flankGeometry, tolerance and id. It returns a cleanup callback invoked when the token or board leaves play. A provider must restore any methods it installs. All tokens are local placeables. Never transmit a provider, private actor data or item text over sockets. Only the normal preview geometry is shared.

Without a provider, the module renders tokens, native sheets, movement, collision, visibility, targeting and manual templates. It does not install token overrides or charge actions.

## Open tops and sight

A room may set openTop to true. The opening follows the interior of its points polygon at top. The default is closed. Physical floor and roof geometry still obstruct sight. Room knowledge is distinct from identifying individual occupants.

For live Token placeables, api.cover(from, to) returns a frozen geometry report or null if unavailable or denied. api.sight(from, to) is GM-only and returns a cached frozen {sees} or null without initiating new queries. Treat null as unavailable. Recheck after movement and scene edits. Optional rules providers may restrict the presentation of otherwise visible tokens through identifiable and located.

### Token measurements and presentation

In 0.4.22, `api.spatial.distance(a, b)` returns whole feet for two token bodies. It combines the horizontal and vertical gaps before rounding to the nearest foot, with halves up. Point measurements, template inclusion, movement, contact and occlusion still use the original geometry.

`api.faceTarget(fromToken, toToken)` accepts current identified Token placeables in Play. It returns false for unavailable, hidden or stale participants and during GM player preview. Call once locally for a newly witnessed public attack, never during history replay. Turning affects only the rendered miniature. It writes no document, broadcasts no message and does not affect sight.

An optional rules provider may implement `dropItem(token, data, modifiers, valid)` for a native Item drag onto a visible owned miniature. The modifiers contain altKey and shiftKey. Recheck `valid()` after async resolution before delegating to the native sheet. Return true when handled. No second canvas drop is dispatched. Actor placement remains independent.

### Camera checks for new props

- Register physical dimensions, mount and tags in the catalog. Verify collision separately from camera cutaway. A passable seat can still obscure a miniature. Reserve `floor` and `floor-decor` for flat decals.
- In Play, assign one reveal ID per placement across all its physical mesh parts. Apply the camera shader to the color pass and any depth prepass. Keep effects, placement previews and flat decals out of the obstruction pass. Preserve shadows.
- When batching, carry IDs with transforms through sorting, frustum culling and crown cuts. Test two identical assets with only one in front of a selected miniature. Orbit past both, change floors and deselect. The actual obstruction should fade around the miniature and restore when clear. Its neighbor should remain opaque.
- Repeat with a painted copy and the unmodified batch. Check a dense forest with at least 12 batches to exercise the depth prepass. Verify that the cutaway reveals the area around the figure and that fog still hides unexplored rooms.
