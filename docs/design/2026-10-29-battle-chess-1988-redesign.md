# Battle Chess 1988-style redesign

Status: approved direction (2026-10-29). This doc is the source of truth for the
redesign. Record new decisions here; flag conflicts instead of quietly changing them.

## The goal in one paragraph

The whole screen is the chessboard. No panels, clocks, captured-piece trays,
banners or move lists while you play. The board is seen from a fixed 3/4 angle,
like the 1988 Interplay *Battle Chess*. Pieces are medieval-fantasy soldiers that
walk to their squares. When one piece captures another, the game **cuts away to a
short cinematic fight** between the two units (2–6 seconds), then cuts back to the
board with the result in place. Music and battle sounds play throughout.

Chess rules stay exactly as they are: `chess.js` owns state and legality,
Stockfish only picks moves, and nothing in presentation can change an outcome.

## Decisions (with the user's answers, 2026-10-29)

| # | Topic | Decision |
|---|-------|----------|
| 1 | Who builds | Kimi K3.1 Pro gets the hardest code tasks first (handoff: `docs/handoff/kimi-k3.1-pro.md`). Claude does asset and audio generation and finishes whatever Kimi doesn't. |
| 2 | Art style | Medieval fantasy. |
| 3 | Battles | **Changed by the user on 2026-12-24: fights happen on the board**, on the squares, with the rest of the army looking on. No dark screen, no camera cut. (Was: a cutaway scene for every capture.) See "Fights on the board". |
| 4 | Models | Generate, rig and animate fully locally on this Mac with open models (see "Asset pipeline"). No Mixamo. The current Ivory Kingdom rigged characters are the placeholder cast until generated ones exist. |
| 5 | Base branch | Build from `main` (animated fantasy characters). The sci-fi static pieces on `polish/touch-mobile-board` are parked, not merged. |
| 6 | Play screen | Board fills the screen edge to edge. No clocks, captured pieces, banners, battle report, "Selected", move history, material bar or bot-thinking card. One small corner menu button that fades when idle. |
| 7 | Camera | One fixed 1988-style 3/4 perspective that never changes, not even for fights (2026-12-24). No user zoom, orbit or pan. Flip board still works (it swaps which side is at the bottom). |
| 8 | Surroundings | Nothing that competes with the board. Dark, quiet background (a soft vignette or a very dim floor), no scenery. No arena sets: fights stay on the board (2026-12-24). |
| 9 | Platform | Desktop browser, 60 fps. Mobile is out of scope for now (don't break touch input that already works, but don't design for it). |
| 10 | Audio | Battle sounds and music are in scope, made with the user's local models (see "Audio pipeline"). |

### Things the user didn't decide that this doc decides (flag if wrong)

- **Check, mate and game over without pop-ups.** Check is shown *on the board*: the
  checked king's square glows red. Game over plays a final cutaway (the king falls),
  then fades to a full-screen end card with Rematch / Menu. That end card is the only
  overlay in play.
- **Turn indicator:** none on screen. Against the bot it's obvious. In Human vs Human,
  the side to move gets a faint glow on its back rank edge.
- **Clocks:** the clock code stays (don't delete working systems) but timed games
  move off the play screen. The menu defaults to Untimed and the time-control picker
  is hidden until there's a non-intrusive way to show time. Conflicts with the
  earlier clock work (PRs 1, 17), so this is flagged here.
- **Pawn promotion:** the picker stays but is restyled as four unit portraits over
  the board, then disappears.
- **Battles are real-time 3D in the same Three.js scene, not pre-rendered video.**
  The user described it as a "video type thing"; it will look like one (letterboxed,
  cinematic camera) but it's rendered live so every attacker × defender pair works
  without 36+ video files, and it stays sharp at any screen size.
- **Skippable:** click, Space or Esc skips a cutaway. Settings menu: Battles = Full /
  Short / Off. `prefers-reduced-motion` defaults to Off (falls back to the current
  on-board capture animation).

## Architecture

The chess layer already emits structured events (`src/battle/battleEvents.js`):
`createCaptureEvent(move)` and `createQuietMoveEvent(move)`. `App.jsx` holds
`activeCapture` / `activeMove` and waits for `onCaptureComplete` /
`onMoveComplete` before the next turn. That handshake is the seam, and it stays.

### New deep module: the battle theater

> **Replaced on 2026-12-24** by "Fights on the board" below. Kept as history.

One module owns everything about a cutaway fight. Callers learn two things:

```js
// Pure, testable: what the fight looks like, as data.
planBattle(captureEvent, { mode: 'full' | 'short', seed }) -> BattleScript

// React/Three: plays a script, calls onComplete exactly once (also on skip/unmount).
<BattleTheater script={script} onComplete={fn} />
```

`BattleScript` is plain data:

```js
{
  duration: 4.2,                      // seconds
  arena: 'courtyard',                 // which arena set
  actors: {
    attacker: { type: 'n', color: 'w', mark: 'A' },
    defender: { type: 'b', color: 'b', mark: 'B' },
  },
  beats: [                            // sorted by t; nothing outside duration
    { t: 0.0, shot: 'wide-two-shot' },
    { t: 0.0, actor: 'attacker', clip: 'walk', to: 'engage' },
    { t: 1.1, actor: 'attacker', clip: 'attack' },
    { t: 1.5, sound: 'sword-hit' },
    { t: 1.5, actor: 'defender', clip: 'hit' },
    { t: 2.0, shot: 'close-defender' },
    { t: 2.0, actor: 'defender', clip: 'death' },
    { t: 3.6, shot: 'fade-out' },
  ],
}
```

Why this shape:

- **Depth.** All choreography, camera shots, sound timing and per-matchup flavour
  live behind `planBattle`. The board and `App.jsx` never learn about any of it.
- **Testable without WebGL.** `planBattle` is a pure function. Tests check: every
  pair of the 36 type pairs (×2 colours) gets a valid script; beats are sorted; the
  defender always dies; durations respect the mode; en passant and promotion
  captures work; same seed → same script.
- **Signature fights as data.** A table of matchup overrides (e.g. queen vs anything
  = spell; rook golem = smash; pawn vs pawn = spear duel) keeps the 1988 feeling of
  unique fights without code per pair. Unlisted pairs fall back to generic
  attack → hit → death.
- **Two adapters at the seam, so the seam is real:** `BattleTheater` (cutaway) and
  the existing on-board `CaptureActors` (reduced motion / Battles = Off). The
  current `ChessBoard3D` picks one based on the battle setting.
- **Swappable art.** Clip names (`idle`, `walk`, `attack`, `hit`, `death`, plus
  optional `attack2`, `cast`, `block`) are the contract with the models. New
  generated characters drop in by matching clip names in a unit manifest.

### Unit manifest

`src/battle/units.js` (data only) maps each piece type to its model and clips:

```js
export const UNITS = {
  p: { name: 'Spearman', model: '/models/army/p/rigged.glb',
       clips: { idle: '/models/army/p/idle.glb', attack: '...', death: '...', walk: '...' },
       height: 0.78, sounds: { attack: 'spear-thrust', death: 'grunt-fall' } },
  // n: Knight, b: Bishop (staff + sword), r: Stone golem tower, q: Sorceress, k: Old king
}
```

`FantasyPiece.jsx` reads this instead of hard-coding paths. Team colour stays a
material tint (ivory vs. obsidian) so one model per type serves both sides.

### Play-screen layout

- `<main className="play-screen">` holds the canvas at 100vw × 100vh, no frame or
  border, and one absolutely-positioned corner menu button.
- Everything currently in the play screen except `ChessBoard3D`, `PromotionPicker`
  and the hidden keyboard-shortcut text moves out of it. Components stay in the repo
  (menu can show history/PGN later).
- Camera: the fixed 1988 view (low 3/4 angle from the player's side, around 50–55°
  from horizontal). The board is fitted to the viewport so its corners touch the
  screen edges at 16:9 and 16:10, computed from aspect ratio (extend the existing
  `getBoardCameraPosition`).
- Accessibility: keep the existing hidden square buttons and keyboard input; add
  `aria-live` text for check/mate/captures in a visually hidden element (replaces
  the visible banners for screen readers).

## Asset pipeline (second research sweep, official docs, 2026-10-29)

**Everything runs locally on this Mac. No Mixamo, no cloud services** (user
decision, 2026-10-29). Machine: Apple M5 Max, 64 GB unified memory, 561 GB free,
Xcode and Blender 5.2.1 installed. That is twice the memory AssetFurnace recommends
and well above every model's stated minimum, so use the high-quality settings by
default.

What the official repos say (and why we don't run them directly):

| Model | Job | Official platform | Licence |
|---|---|---|---|
| [TRELLIS.2](https://github.com/microsoft/TRELLIS.2) (`microsoft/TRELLIS.2-4B`) | image → PBR mesh | Linux + NVIDIA 24 GB only | MIT |
| [Hunyuan3D 2.1](https://huggingface.co/tencent/Hunyuan3D-2.1) | image → mesh + PBR paint | NVIDIA; Mac via community forks | Tencent community (fine for the user's country) |
| [SkinTokens](https://github.com/VAST-AI-Research/SkinTokens) (`VAST-AI/SkinTokens`, successor to UniRig) | mesh → skeleton + skin weights | NVIDIA 14 GB (official) | MIT |
| [HY-Motion 1.0](https://huggingface.co/tencent/HY-Motion-1.0) | text → body motion | macOS, Windows, Linux (official) | see repo |
| [UniMate](https://github.com/Friedrich-M/UniMate) | text → motion on *any* rigged GLB | not stated | code MIT, weights CC BY-NC |

The official mesh and rig repos assume NVIDIA. The tool that already ports them to
Apple Silicon and joins them up is
**[AssetFurnace / image-to-3dlab](https://github.com/Bingeljell/image-to-3dlab)**
(Apache-2.0, about 1,000 stars, updated today). Its Mac routes:

- **Pixal3D** (MIT): about 6 min per model on a base M5. Default.
- **TRELLIS.2 Apple Silicon port**: 15–35 min, about 2× faster with the `mlx`
  attention backend. Highest detail; use it for the hero units (king, queen).
- **Hunyuan3D-MLX**: about 9 min.
- **SkinTokens auto-rig** in pure PyTorch, then a bind step in Blender.
- **Built-in motion clips** made with NVIDIA Kimodo, retargeted to the rig.
  They already include the battle basics: `idle`, `walk`, `fight_stance`,
  `sword_swing`, `punch`, `kick`, `hit_react`, `death` (two takes each).
- An MCP server, so Claude can drive it (`claude mcp add assetfurnace -- ~/image-to-3dlab/lab mcp`).

Pipeline per unit:

1. **Concept image**: front-facing A-pose, plain background, medieval fantasy,
   readable silhouette. Generated locally (ComfyUI image models or AssetFurnace's
   Qwen-Image).
2. **Image → mesh** with Pixal3D (TRELLIS.2 for king and queen).
3. **Auto-rig** with SkinTokens, then apply the AssetFurnace clips.
4. **Extra moves the presets lack** (spear thrust, spell cast, golem smash, king
   falling): generate with **HY-Motion 1.0** (officially supports macOS; the 26 GB
   model fits easily) and retarget in Blender. UniMate is the backup if HY-Motion's
   output is hard to retarget.
5. **Blender cleanup** (scripted, headless): decimate to about 20–40k triangles per
   unit, scale to 1 board square = 1 unit, origin at the feet, and export each clip as
   its own GLB to match the existing Ivory Kingdom layout. Then run `gltfpack` for
   smaller files.

### First test unit (2026-10-29)

- Installed: AssetFurnace v0.5.3 in `~/image-to-3dlab` with Pixal3D (built with
  Metal; needed `brew install ninja`) and SkinTokens auto-rig.
- Concept: `scripts/assets/concept_images.py` (Qwen-Image 2.1 + Lightning in the
  local ComfyUI, about 10 s per image). Pawn spearman, seed 4.
- Pixal3D: picture → model → 40k-triangle finish → skeleton (27 bones) →
  `sword_swing`, **3 min 40 s in total** on the M5 Max. Output 9 MB GLB with 2048²
  textures. The model itself looks excellent from all four sides.
- **Problem found:** held items get skinned to the body, so the spear bends like rubber
  and the shield crumples when the unit moves.
  **Decision:** generate units **empty-handed**. Generate weapons and shields as
  separate props (AssetFurnace prop mode), then attach them rigidly to the hand bones
  in Three.js. This is standard game practice, and it lets the battle theater swap or
  drop weapons.
### Pixal3D vs Hunyuan3D 2.1 (same picture, 2026-10-29)

Hunyuan3D 2.1 was installed through the Mac port in `~/hunyuan3d-2.1-mac` and run
with `scripts/assets/hunyuan21_generate.py` (50 steps, octree 384). Both were rendered
with `scripts/assets/render_compare.py`, using the same angles and lights. The sheet is
`docs/design/pawn-pixal3d-vs-hunyuan21.png`.

| | Pixal3D | Hunyuan3D 2.1 |
|---|---|---|
| Time | 3 min 40 s (includes clean-up, rig and a move) | 2 min 48 s (shape 2:15, paint 0:32) |
| Shape | crisp face, spear tip, armour edges | clean and solid but softer; blobby spear tip, flatter face |
| Paint | matches the picture closely on all sides | muddy and wrong colours; the Mac port only allows its lowest paint setting (6 views at 256 px), because the higher ones need flash attention, which Macs don't have |
| Problems | none besides the held-item rigging issue above | its GLB export scrambles the paint (the OBJ copy is fine); stray floating specks |

#### Second try: Hunyuan3D 2.1 at the official settings

The first run used the Mac port's default, which caps painting at 6 views × 256 px. The
port refuses the official settings because Macs have no flash attention, but its own
chunked-attention patch computes the same result exactly in slices.
`scripts/assets/hunyuan21_generate.py` now applies the official app's guidance (7.5),
Tencent's `FloaterRemover` and `DegenerateFaceRemover` clean-up, and the README's paint
setting with that patch allowed.

- **6 views × 512 px (the README setting):** worked. Shape 1:53, paint 1:05, 2:58 in
  total. The paint is clean steel with gold trim and real metallic and roughness maps.
  Sheet: `docs/design/pawn-pixal3d-vs-hunyuan21-official.png`.
- **8 views × 768 px (the official app setting), first attempt:** **kernel-panicked the
  64 GB M5 Max**. Memory compression hit 100% of its segment limit with 87 swap files,
  and the watchdog restarted the machine.
- **Why:** the multiview attention grows with the square of views × patches. 768 px with
  8 views is about 9× the work of 512 px with 6 views, with a 607 GiB full score matrix.
  The port also turns off PyTorch's memory cap (`PYTORCH_MPS_HIGH_WATERMARK_RATIO=0.0`),
  so instead of raising an error it pushed macOS into swap until it froze.
- **Fixed, in `hunyuan21_generate.py`:** memory cap back on (70%), a memory watchdog,
  feed-forward chunking (the UNet blocks already support it), and plain sliced attention
  (matmul → softmax → matmul) in place of MPS SDPA. MPS SDPA was holding 21.8 GiB of
  scratch memory outside PyTorch's allocator. The plain version matches PyTorch's own
  attention to within fp16 rounding. Above 6 × 512 these switch on automatically.
- **8 × 768 result:** paint took **10 min 45 s**, the lowest free memory was 14.4 GiB,
  and nothing swapped. It is the best Hunyuan output: visible chainmail, crisp gold trim,
  a sharper face, and a correct blue tabard on the back.
  Sheet: `docs/design/pawn-pixal3d-vs-hunyuan21-768.png` (rows: Pixal3D, Hunyuan 512,
  Hunyuan 768).

Result: Hunyuan at 768 has the richest material detail: real steel, chainmail and
proper PBR maps. Pixal3D is still the closest to the concept picture: ivory rather than
dark steel, and a crisper shield. It's a style choice more than a quality gap now.
Per unit, Pixal3D takes about 4 minutes and Hunyuan 768 about 13 minutes (shape 2 min,
paint 11 min).

#### Faster Hunyuan attention through MLX (built, 2026-10-29)

**Result:** the 8 × 768 paint went from **10 min 45 s to 3 min 55 s (2.7× faster)**.
The lowest free memory rose from 14.4 to 22.8 GiB, with no swap, and the render matches
the plain run. `hunyuan21_generate.py` turns MLX on automatically above 6 × 512 when
`mlx` is installed (it is now: `mlx==0.32.4` in `~/hunyuan3d-2.1-mac/venv`).

Gotcha found on the way: MLX's fused kernel needs equal query/value head dims of 64, 80
or 128, and otherwise *silently* builds the full score matrix. The paint UNet's
reference attention has 64-dim queries and 128-dim values, which cost 19.5 GiB and ran
PyTorch out of memory. The fix splits the value into 64-wide column blocks, which is
exact. Unsupported query dims (the VAE's 512) go to plain sliced attention, and MLX's
cache is cleared after every call.

Original benchmark:

Apple's MLX has a fused, memory-efficient attention kernel
(`mx.fast.scaled_dot_product_attention`), the Mac counterpart of NVIDIA's flash
attention. Benchmark: one attention call with 12 heads × 64 dims, fp16, on the M5 Max.

| Size | Our plain sliced attention (PyTorch) | MLX fused | Copying torch ↔ numpy |
|---|---|---|---|
| 6 × 512 (24,576 tokens) | 0.20 s | 0.03 s | ~0 s |
| 8 × 768 (73,728 tokens) | 2.20 s | 0.30 s (**7.3× faster**) | 0.01 s |

MLX's output matches PyTorch's to within 6e-5. Routing the paint UNet's attention through
MLX (an `F.scaled_dot_product_attention` replacement that hands q/k/v to MLX and back)
should cut the 8 × 768 paint well below its current 10 min 45 s. How much depends on how
much of the run is attention, which hasn't been measured. It needs `pip install mlx` in
`~/hunyuan3d-2.1-mac/venv`.

#### Army split idea

#### Pixal3D at its official settings (2026-10-29)

AssetFurnace ran Pixal3D below the official `TencentARC/Pixal3D` `inference.py` defaults:
**8 sampling steps** (its "auto" fast mode) instead of 12, and **1024** instead of the
official default **1536** cascade. Its texture flow also ran on "auto", which drops to a
512 PBR volume. Same pawn and seed: 12 steps adds chainmail and crisper trim (about +10 s),
and 1536 adds the finest detail (about 4¾ min instead of 2). Guidance stays at
AssetFurnace's 10, not the official 7.5, because 7.5 drops thin parts.

- pixal3d.cpp refused 1536 for single-view (`--sv-image`) only because it hadn't been
  tested (its design note D10); multi-view already runs 1536 through the same cascade.
  The one-line guard is lifted: `scripts/assets/patches/pixal3d-cpp-sv-1536.patch`.
- AssetFurnace now defaults to res 1536, 12 steps and `--tex-res 1024`:
  `scripts/assets/patches/assetfurnace-official-pixal3d.patch`. AssetFurnace's updater
  refuses to run over local edits, so re-apply both patches after an update.
- No MLX bridge is needed here: pixal3d.cpp already runs GGML's Metal flash-attention
  kernel (`kernel_flash_attn_ext_bf16`) for its big flows.

#### Building the 12 units (`scripts/assets/build_armies.py`)

Concepts: `concept_images.py` with per-army looks and empty hands (`w_*` ivory/gold/blue,
`b_*` dark steel/bronze/crimson). Picks are in `PICKS`. Results (AssetFurnace asset ids)
are in `scripts/assets/armies.json`.

- White army: about 6½–8 min per unit (39k triangles, 34 bones, 2048 textures).
- **Rook golem rig failed:** the model is excellent, but SkinTokens fitted 43 bones and the
  idle folds it up, with its arms through its legs. Retry the rig only.
- **King:** good overall, but the cloak edge near the right elbow stretches into a spike
  (skin weights). Fix with the golem.
- Black army: about 6½–7½ min per unit.
- **All 12 built and rigged (2026-10-30).** Finals (`{unit}_rigged.glb`, `{unit}_idle.glb`,
  8–11 MB each) are in `~/image-to-3dlab/output/armies-final/`. Lineups:
  `docs/design/army-white-lineup.png`, `docs/design/army-black-lineup.png`.
- **Re-rigging:** `scripts/assets/rerig.py` re-rolls SkinTokens with AssetFurnace's own
  rig, check and retarget steps until the skeleton is humanoid with at most 34 bones
  (extra bones meant a broken rig; fewer were fine). It fixed the white golem (34),
  black golem (28, idles and walks cleanly) and white king (34, the arm and cloak spikes
  are gone). The black king's floor-length cloak hid his legs: 1 of 6 tries passed, with
  37 bones, which idles cleanly and walks without tearing the cloak (accepted).
- **Black queen:** two Hunyuan seeds fused a floor slab out of her pooled train. Fixed at
  the concept stage: the queen prompt now asks for a mid-calf cloak with feet visible
  (concept seed 12). Lesson: **no trailing cloth touching the ground in concepts for
  Hunyuan.**
- Known small issues: the black army's faces render orange-tan, the black knight's plume
  is stringy, the black pawn's tabard has two small dark holes, and the white queen leans
  a little in her idle. None of these matter at board scale; revisit for close-up battle
  shots.
- Compression and game loading are done (see "Into the game" below), as are weapons.

#### Weapons and shields (2026-10-30)

The user chose weapons before compression. Loadout (decided here; flag if wrong):

| Unit | Right hand | Left hand |
|---|---|---|
| Pawn | spear | round shield |
| Knight | longsword | kite shield (white: gold lion, black: bronze dragon) |
| Bishop | flanged mace | — |
| Rook golem | none: it fights with its stone fists | — |
| Queen | crystal staff (white: pale blue orb, black: red orb) | — |
| King | jewelled greatsword | — |

- Pictures: `concept_images.py w_spear` etc. (`PROP_ROLES` × `PROP_ARMY`), with a prop
  style of "a single game prop, alone, upright, plain background".
- **3D: Hunyuan3D 2.1 at 8 × 768 for both armies** (`scripts/assets/build_props.py`, about
  5 min a prop, 1024² texture). Pixal3D was tried first: the spear looked right from the
  front but from the side its head flared into a hatchet blade with a ghost second shaft.
  Thin objects need depth that one picture doesn't give, and Hunyuan guessed it right.
- Two rebuilds: the first white staff lost its thin pale shaft (the prompt now asks for a
  thick gold shaft; seed 3). The white longsword came out lying along the view direction
  twice (seeds 1 and 2), and the new staff leaned 30°. So the attach step now **stands
  every long prop upright itself**: long axis vertical, wide end (crossguard, mace head,
  orb, spearhead) up, flat side to the front. Any later tilted build is fixed the same way.
  The white longsword's blade is thin; it may be worth a sturdier rebuild for close-ups.
- Hands: `scripts/assets/hand_bones.py` uses AssetFurnace's own body mapper to find each
  rig's hand bones (SkinTokens names them `bone_N`) → `scripts/assets/hands.json`.
- Attaching: `scripts/assets/attach_props.py` (Blender). Each prop is scaled to the unit's
  height (white units are 0.89 tall in their files, black ones 2.0), held at its grip
  point at the palm **on the idle's first frame** (not the rest pose: the white queen's
  idle turns her hand 36° from rest, which tilted her staff across her body), faced to the
  unit's front, and parented to the hand bone. Shields and the kings' greatswords sit a little in front of the palm (the swords
  were hidden inside the royal cloaks). The palm ignores far-off child bones: the black
  king's hand carries a long extra bone that pulled it down his leg.
- Output: armed preview copies `armies-final/armed/<unit>_armed_idle.glb`, and
  **`scripts/assets/loadout.json` for the game**: per unit, the prop, the hand bone and a
  matrix (glTF axes, column-major) placing the loaded prop scene in model space at the bind
  pose. In three.js: `offset = inverse(bone bind world) × matrix`, then `bone.add(prop)`.
  The battle theater can drop or swap props per beat.
- Lineups: `docs/design/army-white-armed.png`, `docs/design/army-black-armed.png`.

#### Into the game (2026-10-30)

- **Moves:** `scripts/assets/make_moves.py` gives every unit the clips the board's
  captures play, through AssetFurnace's retarget (3 s for all four moves of a unit):
  `attack` = sword swing at 1.3× (golems: punch combo at 1.2×), `hit` = hit react,
  `death`, `walk`. Idle came from the build.
- **One file per unit:** `scripts/assets/pack_units.py` (Blender) packs the mesh,
  skeleton and the five clips into `public/models/armies/<unit>.glb`, with textures
  shrunk to 1024 px WebP and Draco mesh compression. `pack_props.py` cuts each prop to
  6k triangles with 512 px textures into `public/models/armies/props/`. **All 12 units
  with five moves plus 14 props: 23 MB** (was about 120 MB for the idle files alone).
  Meshes stay at about 40k triangles for the close-up battle shots.
- Compression runs in Blender, not glTF Transform: running `npx @gltf-transform/cli`
  was refused by the agent's permission check (it downloads and runs outside code).
  Draco's decoder is three.js's own, copied to `public/draco/` so nothing loads from a
  CDN.
- **Game code:** `src/battle/units.js` is the unit manifest (model per colour and type,
  props from `src/battle/loadout.json`). `src/battle/propAttach.js` puts each prop
  under its hand bone: offset = inverse(bindMatrix × inverse(boneInverse)) × placement.
  `FantasyPiece.jsx` loads the unit GLB and all props in one call each (so a promoting
  pawn doesn't change the hook count), sizes the body with the existing
  `TARGET_HEIGHT`s, then attaches props. The generated models' front is the opposite
  side from Ivory's (the user saw both armies facing the back of the board; the
  feet-based "forward" check had said both face +Z), so `MODEL_TURN` (a half-turn in
  `units.js`) is applied under the board's yaw, leaving idle, move and capture yaw as
  they were. The Ivory Kingdom files stayed in `public/models/`, unused, until they
  and the older Quaternius models were deleted on 2026-12-25 (they are in the git history).
- **Checked:** in the browser, all five clips load for each unit and props land on
  their hands at the planned sizes; no console errors; 132 tests, lint and build pass.
  The user then played a capture in their own browser and confirmed it looks and runs
  right (2026-10-30). No fps number has been measured yet (the Browser pane throttles
  a page that isn't being watched).

**Decision (user, 2026-10-29): split the armies.**

- **White / ivory army: Pixal3D** (about 4 min per unit, including the rig and a move).
  It's closest to the painted ivory concept.
- **Black army: Hunyuan3D 2.1 at 8 views × 768 px with MLX attention** (about 6 min per
  unit: shape 2 min, paint 4 min). Its darker, real-metal look suits a steel/obsidian
  side. Concept pictures for this army should ask for dark steel, not ivory.
- Both armies go through the same AssetFurnace rig and moves (`create` with
  `model_path` takes any GLB), so animations match across sides.
- All units are generated empty-handed, with weapons and shields as separate props
  (see "First test unit").
5. *(Dropped 2026-12-24, fights are on the board.)* **Arena sets** for cutaways: 1–3 small sets (castle courtyard, stone bridge,
   throne room for king deaths). Build in Blender from a few generated props, or a
   single generated panorama behind a simple floor. Not decided; keep it cheap.

Until generated units exist, the Ivory Kingdom models on `main` are the cast.

### MotionBricks trial (2026-11-06)

[NVlabs/motionbricks](https://github.com/NVlabs/motionbricks) (NVIDIA, SIGGRAPH 2026)
generates motion between four "context" poses and one to four "target" poses on the
SOMA skeleton, the same 77-joint skeleton Kimodo writes. Its engines need an NVIDIA GPU
(TensorRT); the repo's official ONNX route runs on the Mac's CPU with ONNX Runtime.
`scripts/assets/motionbricks_walkin.py` ports the engine's encode/decode kernels to
numpy and writes a packed Kimodo clip, so AssetFurnace's `animate_command` puts it on a
unit like any Kimodo move.

- Checked: Kimodo's world rotations are turns away from the T-pose; MotionBricks' include
  each joint's rest orientation from its USD skeleton (R_mb = R_kimodo @ W_rest). Without
  that conversion the start pose is 70° off on average, with it 12°. T-poses match to
  4.6 cm.
- First result: idle → 2 m approach → fight stance, 1.9 s, made in about 5 s on the CPU.
  It looks natural on the white pawn (side-view render, without props).
- Not in MotionBricks: attacks, hits, deaths. Kimodo keeps those.
- Licences: code Apache 2.0, model NVIDIA Open Model Agreement (commercial use allowed).
  The sample BVH clips are evaluation-only; the script never uses them.
- The walk-in hops: ending in the low fight stance after 2 m in 1.9 s, both feet leave the
  ground by ~10 cm for a third of a second. Aim at a standing pose or give it more time.
- Fight test (2026-11-12, `scripts/assets/motionbricks_fight.py`): three chained
  generations through Kimodo sword-swing key poses: walk 1.2 m in and raise the sword
  (1.9 s), strike (0.6 s, the part MotionBricks has to invent), recover to fight stance
  (1.0 s). The sword hand goes 1.58 m → 0.79 m, the same path as Kimodo's swing
  (1.61 → 0.79), but slower at the peak (3.0 m/s vs 4.7). Watched as side-view video
  (`scripts/assets/render_motion.py`): it reads as one continuous approach, overhead
  strike and guard, with no hop at 1.2 m; the strike is softer than Kimodo's and the
  raised arm looks a little loose.
- Recommendation: MotionBricks for the approach and the joins (walk in → wind-up,
  follow-through → guard), Kimodo's own clip for the strike itself, so the hit keeps its
  speed.
- The mix (2026-11-12, now the script's default, `--strike kimodo`): MotionBricks walk-in
  and wind-up (1.9 s) → Kimodo's own swing frames 10–25 unchanged (0.5 s) → MotionBricks
  recovery to fight stance (1.0 s); 3.4 s in all. The hand keeps Kimodo's 4.7 m/s. The
  joins turn about 10° per frame (walk-in → strike) and 16–24° (strike → recovery, with a
  quick wrist turn up to 42°); the big per-frame jumps (right upper arm 79°, a 167° wrist
  spin) are inside Kimodo's own swing and already play in today's game attack.
- Previews: the AssetFurnace GLBs are 24 fps; earlier previews played at 30 fps, about 25%
  fast (both sides of each comparison equally). `render_motion.py` now keeps 24 fps and
  aims the camera across the direction of travel.
- All 12 units (2026-11-12, `scripts/assets/make_fight_clips.py`): each unit's own attack
  and speed, as in `make_moves.py`. Swords: walk 1.2 m + `sword_swing` frames 10–25 at
  1.3× + recovery = 3.3 s. Rook golems: walk 0.5 m + the whole `punch_combo` (frames
  12–79, steps ~1.3 m on its own) at 1.2× + recovery = 4.7 s. One SOMA clip per attack,
  retargeted to every unit in 13 s; output
  `~/image-to-3dlab/output/armies-final/moves/<unit>_fight.glb`. All 12 checked in a
  side-view grid video: no broken poses. The golem walk-in is slow (1.9 s for 0.5 m)
  because MotionBricks picked the longest length allowed.
- Own attack per piece (2026-11-16, user: "they need different motions not all the same"):
  `scripts/assets/make_unit_attacks.py` makes six new Kimodo attacks, two takes each (take
  0 white, take 1 black), so no two units share a motion. Prompts: pawn two-handed spear
  thrusts; knight shield bash then sword slash; bishop one-handed mace smash; queen staff
  raised then thrust forward to cast; king two-handed overhead cleave; rook golem two-fist
  slam. Kimodo-SOMA-RP-v1.2, seed 1, 3–3.5 s; prompts and takes in
  `armies-final/attacks/attacks.json`. Different pieces' attacks differ by 50–100° per
  joint on average, the two takes of a piece by 22–52°.
  `make_fight_clips.py` now uses each unit's own clip whole as the strike at 1.2×, with a
  walk-in that makes up 1.6 m of approach (`--shared` keeps the earlier sword/punch
  version). Clips are 5.4–5.8 s, longer than before, because Kimodo's clips start and end
  in a short stand.
- Kimodo on this Mac (`~/kimodo`): CPU only, ~50 s per 3 s clip, ~7 min for all twelve
  takes. Kimodo only uses NVIDIA GPUs or the CPU; the text encoder (Llama 3 8B via
  LLM2Vec) is forced to the CPU too. Its foot-slide cleanup (MotionCorrection, C++) is
  written for Intel SSE/AVX and does not build on Apple Silicon, so clips are made with
  `--no-postprocess`; Kimodo runs from its folder with its PyPI dependencies. A port
  needs the sse2neon header (not installed). `render_motion.py` now renders with Cycles on
  the CPU, since EEVEE always uses the GPU.
- In the game (2026-11-16, user: "do all four steps"):
  - Trim: `motionbricks_fight.py --clip` cuts each Kimodo attack's stand before and after
    the motion (smoothed joint turning under 20% of its peak, 6 frames lead, 8 tail,
    always keeping the hit). Clips are now 4.0–5.6 s (were 5.4–5.8); several attacks
    move almost to their last frame, so little was cut there.
  - Root motion (decided): the fight clip moves the attacker. The theater no longer slides
    it; it places the attacker once, measured on a throwaway mixer, so the clip's hips
    reach striking distance exactly when the blow lands. Units without a fight clip keep
    the old walk loop + slide + attack.
  - Packed: `pack_units.py` adds a `fight` clip to every unit GLB (+~1 MB in all).
  - Hit timing: `make_fight_clips.py` writes `src/battle/fightTiming.json` (clip length,
    blow time, hips travel). Thrusts (pawn spear, queen cast) land at the hand's furthest
    reach; swings (knight, bishop, king, golem) two frames after the fastest hand.
    `planBattle` plays `fight` from t = 0, puts the defender's hit on the blow and the
    close-up 0.8 s before it; Short battles play the clip 1.8× (`SHORT_FIGHT_SPEED`).
    Full battles may now run to 8 s (was 6) because the walk-in is part of the clip; the
    queen's slow raise puts her blow at 4.4 s (white) and 3.6 s (black).
  - Checked in the browser: white pawn ×d5 and black queen ×d5 walk in, and the spear and
    the staff meet the defender as it reacts.
- Golem walk-in (2026-11-23): no longer slow. Measured on today's clips, every unit's
  walk-in covers 1.44–1.58 m in 1.93 s (0.75–0.82 m/s), the golems included; the slow one
  (0.5 m in 1.9 s) was the old shared `punch_combo` clip, gone since each piece got its
  own attack.
- Queen's wind-up (2026-11-23): her attacks wait ~45 frames, raise the staff in 6 and hold
  ~30 before the thrust. `make_fight_clips.py` caps the queens' wind-up at 50 source
  frames before the blow (`--max-windup`), keeping the raise and a short hold. Both
  queens' blows now land at 3.3 s (were 4.4 s white, 3.6 s black).
- Own hit and death per piece (2026-11-23): `make_unit_attacks.py --moves hit,death` makes
  them like the attacks (two takes, white 0, black 1; prompts in the script, all in
  `attacks.json`), trims the opening stand (hits start moving at once; deaths had up to
  0.7 s), and `make_moves.py` puts each piece's own clips on its units.
  - Hits: pawn clutches the chest, knight knocked back on the shield arm, bishop reels
    sideways, queen shields the face, king staggers but stands, golem doubles over.
  - Deaths must fall away from the attacker, who stands ~1 m off facing the defender. The
    first prompts fell forward 1–2.3 m (10 of 12 takes), into the attacker; the game
    showed the pawn falling inside the queen. All deaths now fall back: pawn knocked off
    its feet, knight staggers and falls flat, bishop clutches the chest and collapses,
    queen sinks to her knees and slumps back, king drops to one knee then falls back,
    golem sits down hard then falls back. The script prints how far each head ends toward
    the attacker (all now −0.7 to −1.8 m) and flags anything over 0.4 m.
  - Every death is on the ground by 1.7 s (a Full battle shows 2.5 s from the fall).
    Different pieces' moves differ by 18–93° per joint (closest: black king and black
    queen deaths); the golem's first hit and death prompts came out 7–15° from the others
    and were replaced.
  - Checked in the game: black queen ×d5, the white pawn doubles over, then is knocked
    backward, away from the queen.
- Not done: Short battles play the defender's clips at normal speed, so some deaths are
  still falling at the fade; the queen's spell has no visual effect yet (added 2026-12-24).

### Turn hand-over and idle armies (2026-12-24)

- **The bot waits for the animation.** It used to reply about 0.1–1 s into the player's
  capture and its move replaced the fight. It still thinks during the fight, but
  `src/game/presentationGate.js` holds its move until the fight (or walk) is over, plus
  0.3 s so the board is seen in between. Reset, undo and mode changes release the gate,
  and the existing stale-reply guard then drops the old move.
- **Clocks stop while pieces move or fight** (decided here; flag if wrong). Otherwise the
  bot, which now waits, would lose several seconds on every capture.
- **The board redraws all the time**, so the idle animations play between moves. With
  reduced motion on it still redraws only when something changes. This keeps the graphics
  chip busy for as long as the game is visible; the frame rate is still unmeasured.

### Play screen (built 2026-12-24)

Decisions 6–8 are now in the game:

- **Board edge to edge**, one corner menu button that fades to 12% after 2.5 s without
  input and hides during cutaways. Styles: `src/play-screen.css`.
- **Fixed camera** (`src/game/boardCamera.js`): 52° above the horizon, 32° field of view,
  pulled back just far enough that the frame and the back row's heads fit any window.
  Zoom, orbit and pan are gone. On a wide screen the board fills the height, so there is
  dark tabletop left and right: a square board can't touch all four edges.
- **Board signals** (`BoardGlows.jsx`, `boardSignals.js`): red glow under a king in check,
  faint light along the back rank of the side to move in Human vs Human. A hidden
  `aria-live` line speaks every move, capture, check and result.
- **Checkmate:** the mating piece walks up and defeats the king on the board (see "Fights
  on the board"), then a result plate with Rematch / Menu appears along the bottom.
  Draws, Battles = Off and reduced motion go straight to the plate.
- **Menu:** new game, undo, redo, flip, opponent, side, difficulty, battles, sound, moves,
  PGN and credits. Choosing the option already in use does nothing (it used to restart).
- **Promotion:** four portraits (`public/portraits/`), cut from the unarmed lineup sheets.
- **Clocks:** every game is untimed; the clock code and components stay, unused on screen.
- **Saved game** (2026-12-25, `src/game/savedGame.js`): every move, undo and new game is
  kept in the browser, and a reload carries on from there. Only the moves are stored;
  chess.js replays them, so undo and draws by repetition still work, and a damaged save
  starts a fresh game. A fight cut off by a reload is not shown again, but its move counts.
  Redo does not survive a reload. One game is kept per browser.
- Frame rate: about 62 per second in a 1024 × 768 window on the user's Mac.

### Fights on the board (2026-12-24)

The user tested the cutaway and rejected it: "I want the battle to be on the board", as
close to the 1988 game as possible.

**What the original did** (sources: [Wikipedia](https://en.wikipedia.org/wiki/Battle_Chess),
[ChessBase](https://en.chessbase.com/post/battle-chess),
[3DO manual](https://archive.org/download/Panasonic3DOManuals/Battle%20Chess%20%28USA%29_text.pdf),
[NES manual](https://archive.org/download/NESManuals/Battle%20Chess%20%28USA%29_text.pdf)):

| 1988 | Ours |
|---|---|
| Fights on the board; only the NES version cut to a separate "Battle Zone" | Now the same |
| Pieces walk to their square | Now the same (they used to slide, and knights hopped) |
| The checkmating piece fights and defeats the king | Now the same |
| A bell rings on check (NES) | Now the same |
| 35 different fights, many of them jokes | A short story per attacker (see "Everyday fights"), plus signature fights: rook eats queen, rook smashes pawn, knight dismembers knight, king shoots bishop, and our own bishop knights knight, queen putts rook, pawn turns queen to stone and queen turns queen into a frog |
| Rook is a tower that turns into a rock monster | Always a golem |
| Digitised battle sounds | One simple synthetic sound at the blow |
| Red and blue armies | Ivory with blue, dark steel with red |
| Suggest Move, Force Move, Replay, computer vs computer, 2D board, set up board, 10 levels | Undo, redo, hints (Suggest Move), six levels, two players, bot, or computer vs computer |

Not confirmed by any source read: whether pieces stepped aside for knights, the original's
board colours, and how plain check was animated.

**How it works:**

- `planBattle(event, { mode, fight, path, reactions })` makes a timetable and
  `battlePose(plan, time)` says where both fighters are. Pure maths, tested without WebGL.
- `BoardFight.jsx` plays it inside the normal board scene. The fight clip's own forward
  walk is measured from the model, so feet and body move together. From far away the piece
  marches first; from the next square the clip starts part-way through its walk-in.
- The defender turns to face the attacker, falls, lies a moment and sinks into the board.
  The winner then steps onto the square. En passant works the same way.
- Double-click, Space or Esc skips. Not a single click, and no click in the first second:
  double-clicking the target square used to skip the fight it had just started. Full / Short / Off and reduced motion work as before.
- Battle speeds in the menu (asked for by the user, 2026-12-24): Normal (1×), Fast (1.8×, was called
  Short), Fastest (3×) and Off. Full and Short were renamed because nobody could tell that Short was a speed.
- Checkmate is shown as one extra fight (`getMateEvent`). chess.js never sees it.
- Pieces beside a knight's path step aside (`stepAside`).
- The coloured rings under pieces and over kings and queens are gone, as in the original.
- The sound plays when the blow lands. Check and game-over sounds wait for the fight.
- The old cutaway code (`BattleTheater.jsx` and its styles) is deleted.

**Weapons repaired.** Shields and weapons looked speckled because their triangles were
loose and shrinking the model deleted some, leaving holes. `pack_props.py` now joins them
first, and takes the full-detail props from the armed units, since the originals are gone.

### Signature fights (started 2026-12-24)

One-off fights for one attacker and one victim, as in 1988. `signatureFor(event)` in
`src/battle/signatures.js` picks one; every other pair keeps its ordinary fight.

**1. The rook golem eats the queen** (both colours, 6.5 s after the walk; Short is 1.8×).
The golem swells to 1.25× (else it is no bigger than its dinner), spreads its arms, grabs
her by the waist, holds her up kicking, tips her upside down, eats her head first in three
bites and pats its belly. Her staff falls and stays on the square until the golem steps in.

- 1988 fact: the rook picks up the queen and eats her. The swelling, the three bites, the
  staff and the belly pat are ours.
- Motions: `scripts/assets/make_signature_moves.py`. Hand-made key poses on Kimodo's
  skeleton, CPU only, 15 s for all four models. Not Kimodo, because the fists must close at
  a known place and time. Also, Kimodo's text encoder (Llama 3 8B, about 16 GB) is no
  longer in the Hugging Face cache, so new prompts need it downloaded again.
- `QueenMeal.jsx` keeps her waist in the golem's real fists and hides whatever is past its
  mouth, so nothing needs to be cut from the models.
- The blow sound plays at each bite.
- `pack_units.py` now cuts the few faces that joined the golems' wrists to their hips.
  They pulled a sheet between arm and hip whenever the arms went up, in the slam too.

Signature fights play at 0.8× (`PACE`), after the user found the first one too fast to see.

**A broken fight can't crash the game (2026-12-24).** The user's game went blank when a rook
took a queen. Reproduced with a page left open while the models changed: new code, old golem
without its `eat` clip, one uncaught error. `FightGuard.jsx` now falls back from a signature
fight to the ordinary fight, and from that to simply finishing the move.

**2. The knight who loses his limbs** (knight takes knight, both colours, about 13 s after
the walk; Short is 1.8×). The blades meet, the loser's shield arm goes, he glances at the
stump and attacks again; his sword arm goes, he kicks; one leg goes, he hops and butts with
his helmet; the last leg goes and he rocks on the board until he is pushed over.

- 1988 fact: the fight parodies Monty Python's Black Knight, who loses his limbs. The order
  is the film's. The final push is ours. No blood: the cut ends are plain dark red discs.
- Motions: `duel` and `limbless` in `make_signature_moves.py`, on one shared clock.
- `limbs.js` sorts the model's triangles into body and limbs when a duel starts, so the
  model files need no cutting. `flyingLimb.js` throws each limb and lays it flat on the
  board. Sword and shield go with the arm that holds them.

**3. The rook golem smashes the pawn's head** (both colours, about 9.5 s after the walk; Short
is 1.8×). The pawn pokes the golem twice, to no effect. The golem hammers the pawn's helmet down
into his chest, leans over to look while he reels about, then flattens him with both fists
and claps the dust off its hands.

- 1988 fact: the rook smashes the pawn's head. The pokes, the reeling, the flattening and
  the dusting are ours. No blood.
- Motions: `smash` and `poke` in `make_signature_moves.py`, on one shared clock.
- `PawnSmash.jsx` pushes the head bone down and then squashes the whole pawn. Spear and
  shield are thrown clear with `flyingLimb.js`.

**4. The king shoots the bishop** (king takes bishop, both colours, about 10 s plus a short
walk; Short is 1.8×). The bishop twirls his mace, spins on his heel and beckons. The king
leans on his sword, sighs, draws a brass pistol and fires from his own square. The bishop
looks down at himself and topples; the king blows the smoke off the muzzle.

- 1988 fact: the bishop swings his staff in a flourish, the king draws a gun and shoots
  him ([MobyGames](https://www.mobygames.com/game/1950)), after Indiana Jones and the
  swordsman. The spin, the beckoning and the blown-off smoke are ours. No blood.
- Motions: `shoot` and `flourish` in `make_signature_moves.py`, on one shared clock.
- `pistol.js` builds the pistol, flash and smoke from simple shapes, so there is no new
  model. The gunshot is one of the battle recordings.

These four are all the one-off fights the sources describe. Any more are our own jokes.

**5. The bishop knights the knight** (bishop takes knight, both colours, about 12.5 s after the
walk; Fast is 1.8×; added 2026-12-25). The knight charges, the bishop holds up a hand and waves him
down on one knee, blesses him and taps both shoulders with his mace. The knight beams and bows
his head. The bishop looks left and right, then hammers him into the board like a tent peg in
three blows, blesses the spot and walks onto it.

- Entirely our joke; no source describes the 1988 one. No blood.
- Motions: `dub` and `kneel` in `make_signature_moves.py`, on one shared clock.
- `Knighting.jsx` lowers him into the board a step per blow (`DRIVEN`), and the mace follows his
  helmet down. Sword and shield are thrown clear with `flyingLimb.js`.
- Sounds are existing ones: one quiet tap, two bonks and a slam, plus the bishop's blessing and one
  grunt. It is the first signature fight with voices.

**6. The queen putts the rook golem off the board** (queen takes rook, both colours, about 12 s
after the walk; Fast is 1.8×; added 2026-12-25). The golem swells and reaches for her, as when he
eats her. Her spell shrinks him to two thirds; he wonders at his hands and reaches again, and a
second spell leaves him knee-high. He hops up to her feet in a rage. She laughs, turns her staff
over, takes aim and swings it like a golf club. He sails off the board, and she shades her eyes
to see where he lands.

- Entirely our joke; the sources only say that the 1988 queen casts spells. No blood.
- Motions: `putt` and `shrunk` in `make_signature_moves.py`, on one shared clock. During the swing
  `QueenPutt.jsx` turns the staff in her hands, since her wrists can't follow that far, and
  measures where the crystal meets the board, so the golem stands exactly there.
- He always flies to her left. When she attacks straight along a file she comes at him from an
  angle, or her back would hide the little golem from the player.
- Sounds are existing ones: a grumble, two spells, a laugh, one bonk and distant rubble. No metal.

**7. The pawn turns the queen to stone** (pawn takes queen, both colours, about 12 s; Fast is
1.8×; added 2026-12-25). He shakes his spear at her; she laughs behind her hand and casts. He
cowers behind his shield, the spell bounces off it, and she turns to stone from her feet up. He
peeks, creeps closer and gives her one careful poke. She rocks, and falls to bits. He jumps, then
cheers.

- Entirely our joke. No blood.
- She breaks up on her own square rather than toppling over, which would put her through the
  piece behind her.
- Motions: `mirror` and `petrify` in `make_signature_moves.py`, on one shared clock.
  `StoneQueen.jsx` measures how far his spear reaches and stands him there for the poke.
- `src/components/stone.js` makes the stone (her own colours turned grey below a rising line) and
  the rubble (what she looks like at that moment, cut into 18 lumps). Cutting her up costs one
  frame of about 0.05-0.07 s, just as she breaks.
- A pawn that promotes by taking the queen plays it too, then becomes the new piece.
- Sounds are existing ones: a laugh, a whoosh, the spell, a gasp, one quiet tap, rubble and a chuckle.

**8. The queens' duel** (queen takes queen, both colours, about 12 s; Fast is 1.8×; added
2026-12-25). Both cast at once and their magic meets in the middle, blue against red. The attacker
is pushed back and nearly beaten, then turns it round. The loser becomes a frog with a little
crown, which croaks. The winner bends down for a look, laughs behind her hand and stamps her
staff; the frog leaps up in fright and is gone in a puff.

- Entirely our joke. No blood.
- They stand 1.3 squares apart, or 1 when they start next to each other.
- Motions: `hex` (winner) and `hexed` (loser) in `make_signature_moves.py`, on one shared clock.
  `duelLight.js` draws the magic, `frog.js` builds the frog from simple shapes (no model file).
- Two new sounds made on the spot, a throb while they push and a croak; the rest are existing ones.

### Hints and six levels (2026-12-25)

- **Hint:** H, or Hint in the menu, so the play screen keeps its single button. Stockfish at Hard
  strength picks a move for whoever's turn it is; both squares glow blue until a move is made, and
  screen readers hear it. It never moves a piece. Not offered in Computer vs Computer.
- **Levels:** Easy, Medium and Hard are unchanged (they look 5, 10 and 15 moves deep). Easy was too
  strong for beginners, so there are two below it and one above, in `src/game/levels.js`:
  - Beginner: Stockfish's lowest skill, one move deep, and 3 moves in 10 picked at random.
  - Novice: skill 2 of 20, two moves deep.
  - Master: 22 deep, at most 5 s a move.
- Quick simulated games: Beginner beat a player making random moves nearly always and lost 1,174 of
  1,187 to Novice; Novice lost 765 of 790 to Easy. Master against Hard was not measured: only one
  game was played, with a slightly weaker setting, and it was a draw. How the levels feel to people
  is untested.

### Computer vs Computer (2026-12-25)

A third choice under "Players" in the menu (was "Opponent"), as in the 1988 game. Stockfish plays
both sides at the chosen level, and every move waits for the walk or fight before it.

- Stockfish answers the same position the same way each time, so `src/game/watchGame.js` starts
  each game with a random known opening and varies the search depth a little per move.
- Opening the menu pauses the game; closing it carries on, also after a reload. The board can't
  be clicked and undo is off, since the computer would just move again.
- In simulated games, Easy ended in checkmate in 43 of 69; Medium in 10 of 27; all four on Hard
  were draws. A game is usually 80 to 170 single moves with about 20 to 30 captures.

### Promotion on the board (2026-12-25)

The pawn used to walk to the last row already looking like the new piece. Now he walks or fights
his way there as a pawn, turns round to his own army, kneels and looks up into a column of golden
light; the piece he becomes rises out of it and turns to face the enemy. About 4 s.

- `src/battle/crowning.js` is the timetable, `Crowning.jsx` and `crownLight.js` play it; motion:
  `oath` in `make_signature_moves.py`. It follows the battle speed and is skipped like a fight.
- With battles off or reduced motion there is no ceremony: he changes on arrival.
- The bot waits for it, and a check bell or the fight with a mated king comes after the change.
- Sounds are made on the spot like the check bell: a few soft climbing notes, then a chord.
- Our own idea; how the 1988 game showed promotion is not confirmed by any source read.

### The queen's spell (2026-12-24)

- She stops 0.95 of a square away (was 0.6) and casts: light gathers at the staff's crystal
  for a second, a bolt flies for 0.28 s and bursts on the victim, who reacts then. Pale blue
  for the white queen, red for the black, like their crystals. `src/components/spell.js`.
- Fixed on the way: her attack clips were made without a staff, so she raised it upside down
  and thrust the wrong end forward. While she casts, the game now turns the staff in her
  hand: crystal up, then tipped at the victim. The clips are unchanged.

### Everyday fights (2026-12-24)

The user found all fights but the queen's dull: walk up, one blow, fall. Each attacker now
has a story of 5 to 6 seconds, and the victim plays along. These jokes are ours, not 1988's.

| Attacker | Story |
|---|---|
| Pawn | Two jabs are swatted away and laughed at. He ducks the answer, stabs a foot, trips the hopping victim and cheers |
| Knight | Three clashes, blades locked, a shove and a spinning slash. He turns his back; only then does the victim topple |
| Bishop | Sidesteps, blocks, bonks the head, blesses the dizzy victim and pushes it over with a finger |
| Rook golem | Ignores two blows, wags a finger, slaps the victim into a spin and dusts off his hands |
| King | Parries while yawning, kicks the victim away and straightens his crown |

- Key poses like the signature fights: `scripts/assets/make_brawls.py`. Every unit holds its
  own `brawl` clip and one `vs_<attacker>` clip per way to lose (models +4 MB in all). Kings have
  losing clips too, because checkmate is shown as a fight.
- `src/battle/brawls.js` is the timetable, `Brawl.jsx` plays it. The queen keeps her spell, and
  the old one-blow fight stays as the fallback if a story can't be played.
- **Pieces walked too far and jumped back.** The walk clip still carried its own 2-3 squares
  of travel, on top of the game's. The white queen's also drifted 2 squares sideways.
  `pack_units.py` now takes that travel out, and a fight never steps back.

### When something can't load (2026-12-25)

- **Computer opponent:** if Stockfish can't load, crashes, or says nothing for a minute, a small card
  offers Try again and Menu, instead of a board that waits for ever. A missing data file
  makes Stockfish go silent rather than report an error, so the game checks for that file itself.
- **Piece models:** a piece whose model or props can't load stands as a plain chess piece, and the
  game goes on. Its fights are skipped. Reloading the page tries again.

### Online (2026-12-26)

The game is on GitHub Pages at https://harper2045-ops.github.io/battle-chess/ (user, 2026-12-26).
`.github/workflows/publish.yml` runs lint, tests and the build on every change to `main`, then
publishes; if a check fails, the old version stays up. The built game uses relative paths
(`base: './'` in `vite.config.js`), so files in `public/` must be addressed through
`import.meta.env.BASE_URL`, never with a leading `/`. This puts the game itself online; playing
another person over the internet is still out of scope.

## Audio pipeline (from the user's local setup)

- **Music: Stable Audio 3 medium**, on the processor (changed from YuE2-3B in ComfyUI, which
  needs the graphics chip). `scripts/assets/make_music.py` makes three takes of each track
  and `pick_music.py` picks, fades and levels them into `public/audio/music/`.
  - Tracks: menu theme, two quiet tracks that take turns during play, victory, defeat.
    There is no separate battle music: the play music drops during a fight instead.
  - `src/game/music.js` fades between scenes and starts at the first click, as browsers
    require. Defeat plays only when the computer wins; a draw ends in silence.
  - The menu has its own Music On/Off beside Sound. Music starts on, except for players who
    had already turned sound off.
- **Voices: Stable Audio 3 medium**, on the processor (changed 2026-12-24 from Fish Audio
  Drama 3, whose files are no longer on this Mac). Wordless and small: grunts,
  chuckles and sighs, plus the bishop's blessing, the golem's grumble and the king's yawn. Two per
  fight, one joke and one reaction, well under the blows (the user found a first version with
  shouts and death screams too much). Every piece has its own voice, shared by both armies. Only the everyday
  fights, the knighting, the putt, the stone queen and the queens' duel use them. `scripts/assets/make_voices.py` makes five takes each, `pick_voices.py` picks and
  levels them. Cues are written as `winner:hurt` / `loser:die` in `make_brawls.py`.
- **SFX: Stable Audio 3 medium** (`~/stable-audio-3/src/.venv`), run on the processor, not
  the graphics chip: 18 sounds, four takes each, about 20 minutes.
  `scripts/assets/make_sounds.py` makes the takes; `pick_sounds.py` picks, trims and
  levels them. `CHOSEN` in that file overrules its pick.
- Little metal (user, 2026-12-24: "too many clanking sounds"): at most one quiet clash or tap per fight
  before the finishing blow, and bodies land with a soft thud. `fall.mp3` (clattering armour) is
  no longer used.
- Delivered as `.mp3` in `public/audio/battle/` (changed from `.ogg`, which older Safari
  can't play). `src/battle/battleSounds.js` says which sound goes with which piece; each
  fight plan lists its `cues`, and a sound starts early by its own run-up so the impact
  lands on the blow. Mute goes through `src/game/sound.js`. If a file is missing or still
  loading, the old made-up blow plays instead.

## Out of scope

Mobile layout, online play, new chess rules, replacing Stockfish, cloud rendering.
