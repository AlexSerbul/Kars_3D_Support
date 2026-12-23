# Runtime contract v1

Get `game.modules.get("kars-3d-support").api` after Foundry ready. Supported builds expose version 1. Other builds leave the native board in place. No editor or asset module is needed. All authoring changes should start with a copy. Keep native documents outside the recipe.

## Scene coordinates

Use a gridless Scene with feet as units, 5 ft per grid unit and native levels ordered by elevation. `coordinates(canvas.dimensions.sceneRect, canvas.grid, recipe.origin)` returns `fromBoard(px,py,elevation)` and `toBoard({x,y,z})`. The scene rectangle center maps to the origin in feet. East is +X, height is +Y, and north is +Z. Board Y increases south. The Three.js renderer negates world Z. Token x and y in Foundry refer to the top left. Use the document's center helper before conversion.

## Stored recipe

The Scene flag `kars-3d-support.scene` is plain JSON. `example()` returns a new minimal, terrain-free landing. Set `nativeLevels` to true for the two-storey adapter. Use native Level IDs in Token documents, never array indices. Configure upper Level visibility to include the lower Level for an open balcony. Keep Foundry version metadata on Scene export to prevent legacy level migration.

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
