# ⚔️ Battle Chess

Real chess underneath. A cinematic war game on top.

Battle Chess is a full rules-legal chess game for the browser, inspired by
Interplay's 1988 *Battle Chess*. Two medieval fantasy armies walk across a
wooden 3D board, and when one piece takes another they fight it out right there
on the squares. Play a friend at the same computer, play the computer, or watch it
play itself.

**[Play it in your browser](https://harper2045-ops.github.io/battle-chess/)**

![The full board at the start of a game: the ivory army in front, the dark steel army at the back](./docs/images/board.jpg)

| The rook eats the queen | A knight takes another apart | The queen casts a spell |
|---|---|---|
| ![A stone golem holds the enemy queen in the air](./docs/images/rook-eats-queen.jpg) | ![Two knights duel; one has already lost his shield arm and sword arm](./docs/images/knight-duel.jpg) | ![A queen strikes a pawn with a bright bolt from her staff](./docs/images/queen-spell.jpg) |

## Features

- **Full-screen board** in maple and walnut, seen from one fixed angle. The only
  control on screen is a small menu button that fades when you leave it alone.
- **Two animated armies:** ivory with blue against dark steel with red. The
  pieces walk to their squares, and the rooks are stone golems.
- **Fights on the board for every capture.** Each kind of piece has its own way
  of winning, and checkmate ends with a fight against the king.
- **Eight special fights.** Four come from the 1988 game: the rook eats the queen,
  the rook smashes the pawn, a knight takes another knight apart, and the king
  shoots the bishop. Four are new: the bishop knights a knight, then hammers him
  into the board, the queen shrinks the rook and putts him off the board, a
  pawn's shield bounces the queen's spell back and turns her to stone, and two
  queens duel with magic until one of them is a frog.
- **Promotion on the board:** the pawn reaches the last row, kneels in a column of
  light and rises as the piece you chose.
- **Battle speeds:** Normal, Fast, Fastest or Off. You can also skip any fight.
- **Human vs Human or Human vs Bot**, playing either side, with six levels of
  [Stockfish](https://stockfishchess.org/) from Beginner to Master.
- **Hints:** press H, or choose Hint in the menu, and the piece to move and its square
  light up blue.
- **Computer vs Computer:** sit back and watch the two armies fight a whole game. The
  menu pauses it.
- **Sound and music**, each with its own switch.
- **Undo, redo, flip board**, and copy or download the game as PGN (the standard
  text format for chess games).
- **Your game is kept:** refresh or close the tab, and the game in progress is there
  when you come back in the same browser.
- **Reduced motion:** if your system asks for it, fights stay off.
- **Keeps going when something can't load:** a missing figure becomes a plain
  chess piece, and a missing computer opponent offers a Try again button.

It is designed for desktop browsers. Touch input works, but there is no phone
layout yet. Games have no clock.

## Getting started

You need [Node.js](https://nodejs.org/) 20.19 or later in the 20 series, or
22.12 or later.

```bash
npm install
npm run dev
```

Then open the address it prints, usually <http://localhost:5173>.

## Controls

Click a piece, then click where it should go. Everything else is in the menu.

| Key | What it does |
|---|---|
| Ctrl or ⌘ + Z | Undo |
| Ctrl or ⌘ + Y | Redo |
| F | Flip the board |
| Esc | Clear the selected piece |
| Space, Esc or double-click | Skip a fight |

## Architecture

- `chess.js` is the single source of truth for chess state and legality.
- Stockfish (`src/engine/stockfishEngine.js`) only selects moves. It never owns
  game state, and its reply waits until the fight on the board is over.
- Moves become structured events (`src/battle/battleEvents.js`). The 3D side
  reacts to them and never decides a chess outcome.
- Each fight is a timetable worked out by plain, tested functions in
  `src/battle/`. The components in `src/components/` play it on the board, using
  [react-three-fiber](https://github.com/pmndrs/react-three-fiber) and
  [drei](https://github.com/pmndrs/drei).
- `BoardFight.jsx` picks the fight: a special one if the pair has one, otherwise
  the attacker's own. `FightGuard.jsx` falls back to a simpler fight, or none,
  if one breaks.
- Game logic such as history, settings, sound and PGN lives in small modules
  under `src/game/`, with thin hooks under `src/hooks/`.

The [design document](./docs/design/2026-10-29-battle-chess-1988-redesign.md)
records the decisions and how each part was built. [`AGENTS.md`](./AGENTS.md)
has the project rules for contributors, human or agent.

## Scripts

- `npm run dev` — start the Vite dev server.
- `npm run build` — production build.
- `npm run preview` — preview the production build locally.
- `npm run lint` — lint with oxlint.
- `npm run test` — run the test suite with Vitest.

Every change merged into `main` is checked, built and put online by
[`publish.yml`](./.github/workflows/publish.yml).

Before finishing any change, run lint, build, and test, and fix any
failures.

The Python scripts in `scripts/assets/` made the models, moves, sounds and
music. You don't need them to play or to work on the game: the finished files
are in `public/`.

## Credits and licences

The armies, sounds and music were generated for this game. See
[`CREDITS.md`](./CREDITS.md) for the tools behind them.

The black army and all the weapons were made with Tencent Hunyuan3D 2.1. Its
community licence does not cover the European Union, the United Kingdom or South
Korea, so check it before publishing the game there.
