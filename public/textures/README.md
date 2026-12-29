# DEAD SIGNAL — original texture assets (v0.6)

Both PNG files were generated specifically for this original game with image generation; no existing game's artwork, scans or texture packs were copied. They are stored locally and loaded as 512 px texture-array layers with mipmapping.

- **material-atlas-v1.png**: nine photographic-style, macro, evenly lit diffuse texture tiles in a 3×3 grid: aged concrete, damp plaster, scratched gunmetal, oak, ceramic, asphalt, canvas, human skin microtexture, weathered brick. The generation prompt specified orthographic surfaces, no objects/text/borders, and muted natural color.
- **face-atlas-v1.png**: four original photographic-style frontal diffuse head textures in a 2×2 grid: adult male survivor, adult female survivor, two fictional infected variants. Prompt specified consistent landmark placement, flat diffuse illumination, natural pores and non-graphic weathering/discoloration, neutral surrounding skin color, no text or background objects. The frontal projection blends into the base skin texture around the sides of the head.

Normal and roughness variation is derived in the shader; these PNG files are albedo atlases, not separately authored normal or roughness scans.
