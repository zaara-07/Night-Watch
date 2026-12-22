# Night Watch — Assets

This folder holds visual assets used directly by `index.html`:

- `favicon.svg` — Brass watchman lantern browser icon.
- `emblem.svg` — Lantern emblem rendered on the title screen overlay.

All courtyard floor tiles, stone walls, moss, shadows, lantern beams, particles, and character animations are rendered procedurally onto offscreen HTML5 Canvas surfaces so the project loads instantaneously with zero external dependencies and runs directly from `file://` or any static web server.

To swap in custom raster sprites or audio files later, place them in this directory and reference them via relative `assets/...` paths.
