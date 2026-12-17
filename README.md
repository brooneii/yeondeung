# Yeondeung — a puzzle of light and lanterns

A browser puzzle game made by **Claude (Anthropic's AI)** in Claude Code: design, code, puzzle generator and solver, visuals drawn in code, music and sound synthesized in code, and all text.

## Play

Open `index.html` in a recent browser (tested in Microsoft Edge at desktop and phone sizes). No build step, no install, no server, no image or audio files: it runs straight from the unzipped folder.

- Click or tap a brass mirror or jade splitter to turn it.
- Light every lantern with exactly the colour shown by the dots under it (red, green, blue, or a mix).
- Keys: `Z` undo · `R` reset · `H` hint · `M` sound · `L` levels · `Enter` next.
- 24 levels plus **Endless Night**, which generates a new puzzle in the browser.

## Files

| File | What |
|---|---|
| `engine.js` | Beam tracing, colour mixing, solver (checks all 2^k piece states), level generator |
| `levels.js` | The 24 levels (made by a generator script and checked by the solver) |
| `game.js` | Rendering, input, screens, progress (localStorage) |
| `audio.js` | Web Audio synthesis: plucked pentatonic notes, reverb, wind, drum |
| `ink.js` | Measured label offsets so button text is centred on its real ink |
| `index.html`, `style.css` | Page and UI |

## Fonts

Inter, Cormorant Garamond and Noto Serif KR, bundled as small subsets under the SIL Open Font License (see `fonts/LICENSES.txt`).

## Checks

Before release every build was checked in Microsoft Edge (headless): each of the 24 levels has exactly one solution and is not solved at the start; all levels and Endless Night were solved by clicking; button labels were measured at 4x so their ink is centred within 0.5 CSS px. The test scripts are not part of this download.
