# Box Matrix Patterns

A browser remake of Tom Bar-Gal’s Processing sketch `boxMatrixPatterns.pde`. The playground opens directly onto a seeded composition. It runs locally in the browser and has no build step or network dependencies.

## Run

From the repository root, run `python3 -m http.server 3000` and visit [localhost:3000](http://localhost:3000/). Any static web server can serve the same files.

## Make a composition

Generate a variation or enter a seed to recall the cube arrangement. Change the cube count, spacing, face textures, and artboard format. Drag the print horizontally or use the rotation slider to orbit the matrix. Undo and redo step through edits. The browser remembers the last composition on this device.

**Edit color curve** opens the Color Coordinates mini tool. Pick a preset, drag the endpoints or Bézier handles in the diagram (or focus a point and use the arrow keys), and sample the curve in RGB, HSL, or CIE Lab. Sample shift moves the accent colors toward either endpoint. Accent coverage sets how many faces use a sample. Set coverage to zero for a two-ink study, then use the paper and ink pickers to set its colors.

Export downloads the current artwork as a standalone SVG or a PNG at the dimensions displayed under the artboard.

## Sources

The original Processing sketch uses an orthographic camera, quarter-turn cube orientations, corner rings, isolated dots, and solid faces on a three-dimensional integer lattice. This version uses seeded lattice sampling and vector face transforms so the patterns stay sharp in exported prints.

The palette engine in `vendor/color-coordinates/model.mjs` is from [Color Coordinates by Tom Bar-Gal](https://github.com/dehyde/Color-coordinates/tree/5363ae12ea38189cd46e61eea46701630abe1914), copyright 2026 Tom Bar-Gal, licensed under Apache 2.0. Its license is included alongside the module. Averia Serif Libre and Nunito Sans are distributed with their OFL licenses in `fonts/`.
