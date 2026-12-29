# DEAD SIGNAL — The Genesis Protocol

Original browser-based survival-horror FPS. Pre-alpha v0.2, featuring the playable Day Zero vertical slice.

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

Day Zero has a residential-complex objective, exploration, infected AI, weapons, loot and star-based progression. Includes character customization, procedural audio, a room-based WebSocket co-op server, and WebGL 2 material and atmospheric effects. Select High for wet floor reflections. HDR environment lighting, skin scattering, soft contact shadows and volumetric haze are procedural approximations. Later campaign missions and production-quality assets are planned; production multiplayer and the final high-quality rendering adjustments still require broader testing.

## Third-party component

The vendored `ws` library is distributed under its included MIT license in `vendor/ws/LICENSE`.
