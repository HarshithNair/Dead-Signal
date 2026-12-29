# DEAD SIGNAL — The Genesis Protocol

Original browser-based survival-horror FPS. Pre-alpha v0.4, featuring the playable Day Zero vertical slice.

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
- R: reload; E: interact
- Shift: sprint; C: crouch; Space: jump
- F: flashlight; H: heal; G: grenade; Q: weapon switch
- Esc: pause

## Current scope

Day Zero has a residential-complex objective, exploration, infected AI, weapons, loot and star-based progression. Includes character customization, procedural audio, a room-based WebSocket co-op server, and WebGL 2 material and atmospheric effects. High is the default graphics preset, with beveled prop and weapon geometry, Cook–Torrance PBR materials, procedural scratches, oxidation, roughness and normal variation, HDR environment irradiance, approximate diffuse bounce lighting, contact shadows, integrated volumetric flashlight scattering and depth-buffer-based depth of field. The weapon is rendered after the world focus pass to preserve readability. Depth of field, PBR and material wear remain enabled on lower graphics presets, while High enables planar wet-floor reflections. Indirect illumination and skin scattering are real-time approximations, not ray-traced global illumination. Later campaign missions and production-quality assets are planned; production multiplayer and the final high-quality rendering adjustments still require broader testing.

## Graphics update 0.4

The original procedural art has been rebuilt with anatomically proportioned lofted character meshes, articulated limbs, detailed first-person weapon and hand models, material-specific floorboards, ceiling panels, damp plaster, wall fixtures, fluorescent tubes and environmental clutter. Lighting now uses baked multi-sampled wall visibility per lamp and a separate real-time depth shadow map with five-tap soft filtering for the flashlight on Medium/High. Screen-space contact occlusion, a more neutral grade and reduced lens blur preserve detail. These are hand-built procedural game assets, not photogrammetry or AAA scanned meshes; the existing campaign mechanics and controls are unchanged.

## Third-party component

The vendored `ws` library is distributed under its included MIT license in `vendor/ws/LICENSE`.
