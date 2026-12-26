# Dominoes — Double-Six (HD Tabletop Edition)

A complete, production-ready Dominoes game built with **pure HTML5, CSS3, and Vanilla JavaScript**.
Zero frameworks, zero libraries, zero CDN dependencies, zero external assets. Runs offline from a single folder.

## Features

- 🎲 **Full Double-Six rules** — 28 tiles, 7 dealt per player, 14 in the boneyard.
- 🧠 **Two AI difficulties** — Casual (any valid move) and Strategic (high-pip/double priority, end-flexibility tracking, defensive play).
- 👥 **Local 2-Player Pass & Play** — privacy curtain between turns so hands stay secret.
- 📏 **Draw Mode & Block Mode** — toggle rule variant in New Game.
- 🏆 **Scoring & Match Tracking** — 50 pts / 100 pts / Endless, persisted in localStorage.
- 🎨 **Tournament-colored pips** — 1 Red, 2 Blue, 3 Green, 4 Amber, 5 Purple, 6 Black/Gold — instant readability on tiny screens. Toggle to Classic Black in Settings.
- 🔊 **Web Audio SFX** — synthesized tile clack, select, draw, shuffle, victory chime. Mute toggle in header.
- ✨ **Animations** — tile hover lift, placement pop-in, drop-zone pulse, winning confetti.
- 📱 **270px → 4K responsive** — zero horizontal overflow, serpentine board wrapping, zoom/fit/pan board controls, full-width scrollable modals.
- ⌨️ **Keyboard shortcuts** — `Esc` cancel selection, `D` draw, `Enter` confirm.

## Game Rules (Double-Six)

1. Shuffle 28 unique tiles (0|0 … 6|6) with Fisher-Yates.
2. Deal 7 tiles each; 14 go to the boneyard.
3. **Starter:** holder of the highest double (6|6 → 0|0). If no doubles, highest total pips.
4. On your turn, match one half of a tile to either open end (Left or Right).
5. If a tile matches **both** ends, two glowing target zones appear — choose where to place it.
6. **Draw Mode:** no match → draw from boneyard until playable (or empty → pass).
   **Block Mode:** no match → turn auto-passes.
7. **Round ends** when a player empties their hand (**DOMINO!**) → scores opponent's remaining pips.
8. **Blocked board** → lower remaining pip total wins the round; tie = draw (0 pts).
9. First to target score wins the match (or play Endless).

## Responsive Spec

| Width | Layout |
|-------|--------|
| 270–359px | Compact HUD, wrapped multi-row rack, full-width modals, serpentine board, zoom controls |
| 360–599px | Stacked layout, 40px+ touch targets |
| 600–1023px | Balanced proportions, larger tiles |
| 1024px+ | Centered tabletop, max-width 1400px, full vector scaling |

- `border-box` globally, `min-width: 0` on all flex/grid children, `overflow-x: hidden` on app shell.
- Board chain serpentine-wraps and auto-scales; **never** causes page-level horizontal scroll.
- Fits `100dvh` on desktop; scrolls cleanly on very small screens.

## File Structure

dominoes/
├── index.html # Semantic markup & modals
├── style.css # HD styling & responsive rules
├── script.js # Game engine, AI, audio, persistence
└── README.md # This file


## How to Run

1. Download all four files into one folder.
2. Open `index.html` in any modern browser (Chrome, Firefox, Safari, Edge).
3. No build step, no server required — works from `file://`.

## Keyboard Shortcuts

- `Esc` — cancel tile selection / close modal
- `D` — draw from boneyard (when allowed)
- `Enter` — confirm placement when both ends match

## License

MIT — free to use, modify, and distribute.