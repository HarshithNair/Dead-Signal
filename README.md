# DEAD SIGNAL — The Genesis Protocol

Original browser-based survival-horror FPS. Pre-alpha v0.12, featuring all fifteen playable campaign missions.

## Start

Requires Node.js 18 or newer. No dependency installation needed (the WebSocket library is bundled with its MIT license).

```sh
npm start
```

Open http://localhost:4173 in Chrome or another WebGL 2 browser.

## Controls

- WASD: move
- Trackpad/mouse: camera aim (pointer lock or cursor movement)
- Left click: fire; right click: aim down sights
- X: toggle first-person / over-the-shoulder third-person view
- R: reload; E: interact
- Shift: sprint; C: crouch; Space: jump
- F: flashlight; H: heal; G: grenade; Q: weapon switch
- Esc: pause

## Current scope

All fifteen campaign maps have their own layouts, staged primary objectives, extraction, intel, supplies, infected encounters and star-based progression. Includes character customization, procedural weapon/footstep audio and original infected vocal effects, a room-based WebSocket co-op server, and WebGL 2 material and atmospheric effects. High is the default graphics preset, with beveled prop and weapon geometry, Cook–Torrance PBR materials, procedural scratches, oxidation, roughness and normal variation, HDR environment irradiance, approximate diffuse bounce lighting, contact shadows, integrated volumetric flashlight scattering and depth-buffer-based depth of field. The weapon is rendered after the world focus pass to preserve readability. PBR and material wear remain in the standard rendering path, while adaptive quality simplifies shading when necessary. Subtle depth focus is restricted to aiming and can be disabled; planar wet-floor reflections are reserved for higher rendering tiers. Indirect illumination and skin scattering are real-time approximations, not ray-traced global illumination. Production-quality assets, unique mission scripting beyond the current objective stages, and broader multiplayer playtesting remain planned.

## Infected voice update 0.12

Original generated creature vocalizations are triggered by each infected's idle/search and chase state, actual attack events, and deaths. Sound direction follows the infected's position relative to the player's view; distance attenuates the sound, and map walls muffle it. Individual pitch and timing variation prevents perfectly synchronized enemies. The 8.33-second mono sprite is decoded once and shares a maximum of four simultaneous voice sources; close attack/death events take priority over ambient groans. The same local audio system works for solo and server-hosted co-op without extra network messages. Infected Volume in Settings defaults to 0.75 and works independently of the master volume. See [audio asset notes](public/audio/README.md).

## Perspective update 0.11

Press **X** during gameplay to toggle first-person and over-the-shoulder third-person. Right-click zooms closer in either mode. Third-person shows the customized survivor with a world-space weapon, animated movement, crouching, jumping, and aiming. The camera retracts against walls and tall props, temporarily returning to an unobstructed first-person view where the corridor leaves too little room. The projected reticle follows the same survivor-origin aim ray used by combat, and the flashlight points from the survivor rather than the camera. The view selection is client-only, so it does not change authoritative shooting, movement or campaign progression and can differ for each co-op player. First person remains the initial view on page load.

## Performance and clarity update 0.10

Motion blur is disabled by default (an optional Low setting adds a very small turning effect, never while aiming). Depth focus is limited to aiming and can also be disabled. Settings includes an optional live FPS display. All maps use adaptive rendering budgets: the renderer lowers effect complexity and resolution during sustained slow frames, then gradually restores them. Static geometry is split into visible chunks, directional shadows are reused, and character and weapon meshes are cached rather than rebuilt every frame. Character pose geometry updates are staggered; positions and camera movement still update every rendered frame. Dense foliage and particles use lighter geometry, while higher tiers retain the detailed PBR lighting and textures. Heavy scenes may temporarily lose planar reflections, dynamic flashlight shadows, or some shading detail. Actual frame rate depends on the device, browser, map and encounter.

## Survivor customization update 0.9

The female survivor now has distinct sculpted facial anatomy, narrower shoulders and neck, proportioned hips, waist and limbs, fitted clothing, and a long layered hairstyle selected by default when first switching to Female. Long hair, ponytail and braids are independently modeled with continuous tapered locks that move subtly with the survivor, and use a dedicated hair material. Short and bald options remain available. Separate remembered hair choices keep switching reversible, and the male beard controls remain available on the male survivor. The preview has full-body, portrait and back views with more even studio-style lighting. These are procedurally modeled characters using the existing original face textures, not scanned characters; the same meshes are used for the other survivors visible in the co-op game, and collision, stats and progression are unchanged.

## Field-note main menu update 0.8

The title screen is now an interactive, weathered paper dossier on a cinematic emergency communications desk. The original seven actions and campaign star display stay functional, with keyboard focus, responsive layout, printed ink typography, an animated lamp glow (respecting reduced-motion preferences), and a marked campaign choice. The background and paper are original generated photographic-style assets; the actual gameplay renderer and mechanics remain unchanged. World rendering pauses while the main menu is visible. See [menu art notes](public/textures/menu/README.md).

## Infected appearance update 0.7

Four original infected appearance profiles replace the generic zombie mesh throughout the campaign and co-op. Each has its own sculpted face, photographic-style head albedo, body proportions, hair, clothing, darkened eye sockets, mottled skin, irregular red-brown staining, asymmetric posture and moving / reaching / attacking poses. The Wasted is emaciated and shirtless; The Turned wears a damaged suit and tie; The Hollow has long ragged hair and a distressed top; The Ravaged is a broader worker in damaged clothing. The infected are visual variants, not separate gameplay classes: existing walker and runner behavior, damage, collision and progression are unchanged.

The main menu now includes **Infected Field Guide**, which renders the same live 3D models used in game, with close-up/full-body views and idle, shamble, runner and lunge motion options. Close models retain higher-detail surfaces; distant meshes are simplified. New original face albedos blend into the geometry, with the prior atlas and procedural shading as loading fallbacks. These remain procedural browser-game models with projected textures, not motion-captured or scanned AAA characters.

## Cinematic graphics update 0.6

The default renderer now applies original photo-derived-style diffuse atlases and layered surface materials across all fifteen missions: worn concrete, plaster, steel, wood, ceramic, asphalt, canvas, skin and brick. Material variation, dirt, undercoat, oxidized metal, photo-derived micro-normal detail and roughness are combined in the PBR shader. The game includes a low-angle warm sun and analytic sky on outdoor maps, a 1536px directional depth-shadow map on Medium/High, and height-dependent fog everywhere. Interior maps retain the horror-focused practical lights and flashlights.

Close-range character meshes use subdivided smooth geometry with sculpted heads, variable cross-section limbs, fitted cloth, cuffs and asymmetrical infected motion. Four original face textures are projected onto the actual 3D surfaces; customization and multiplayer survivor appearances are preserved. Nearby crates and first-person weapons receive smoothly rounded, tessellated bevels. The Flood additionally has brick joints, window frames, cornices, drainage pipes and climbing vegetation. Far character meshes remain lower-density for performance; dynamic resolution is retained. The face and material atlases have procedural loading/error fallbacks.

These textures are original AI-generated photographic-style images, not scanned assets. Meshes are procedural, and the lighting is a real-time approximation rather than ray tracing. Two survivor and two infected face textures are the initial set; the male face has faint baked stubble even when beard style is set to None. See [texture asset notes](public/textures/README.md).

## Campaign update 0.5

All fifteen maps now load through the same simulation and renderer in solo and hosted co-op. Select an unlocked mission to earn stars and unlock the next mission. **Recon / Explore** allows immediate access to every locked location without awarding campaign progression. The host can select a mission before opening a multiplayer room. Objectives and extraction positions are mission-specific. Each level has a themed procedural environment including station platforms and trains, hospital wards, floodwater, vehicles, manufacturing equipment, outdoor skylines, pipe tunnels and scientific lab equipment. The common combat, scavenging and extraction loop is preserved.

`npm test` validates all map layouts, connectivity and finite mesh generation, correct mission-specific objective sequences, independent world state, and progression. This is the first playable pass of all maps; the larger campaign still needs detailed art and full playtesting.

## Graphics update 0.4

The original procedural art has been rebuilt with anatomically proportioned lofted character meshes, articulated limbs, detailed first-person weapon and hand models, material-specific floorboards, ceiling panels, damp plaster, wall fixtures, fluorescent tubes and environmental clutter. Lighting now uses baked multi-sampled wall visibility per lamp and a separate real-time depth shadow map with five-tap soft filtering for the flashlight on Medium/High. Screen-space contact occlusion, a more neutral grade and reduced lens blur preserve detail. These are hand-built procedural game assets, not photogrammetry or AAA scanned meshes; the existing campaign mechanics and controls are unchanged.

## Third-party component

The vendored `ws` library is distributed under its included MIT license in `vendor/ws/LICENSE`.
