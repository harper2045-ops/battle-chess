# Credits

## The two armies — made for Battle Chess

The units under `public/models/armies/` (ivory army, dark-steel army, their
weapons and shields, and their moves) were generated for this game on a local
Mac through AssetFurnace:

- Pictures: Qwen-Image 2.1 in ComfyUI
- White army 3D: [TencentARC/Pixal3D](https://github.com/TencentARC/Pixal3D)
- Black army and all weapons 3D: [Tencent Hunyuan3D 2.1](https://github.com/Tencent-Hunyuan/Hunyuan3D-2.1)
  (Tencent Hunyuan 3D 2.1 Community License)
- Skeletons: SkinTokens; moves: Kimodo presets
- Battle sounds and music (`public/audio/`): Stable Audio 3 by Stability AI

How they were made: `docs/design/2026-10-29-battle-chess-1988-redesign.md` and
`scripts/assets/`.

## King’s Gambit — piece sizing

The code that sizes and centres the pieces on the board
(`src/components/ivoryNormalize.js`) follows **King’s Gambit** (medieval 3D
chess) by [ainan9274](https://github.com/ainan9274):

- Repository: [ainan9274/rork-medieval-3d-chess](https://github.com/ainan9274/rork-medieval-3d-chess)
- License: **MIT** (see the upstream repository)

Earlier builds also used its Ivory Kingdom models, and before that the CC0
Quaternius RPG Character Pack. Neither is in the project any more.
