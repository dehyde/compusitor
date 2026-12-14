# Composition playground

A browser remake of Tom Bar-Gal’s `Memphis_patterns` and `boxMatrixPatterns` Processing sketches. The playground opens on a flat Memphis print. It runs locally in the browser and has no build step or network dependencies.

## Run

From the repository root, run `python3 -m http.server 3000` and visit [localhost:3000](http://localhost:3000/). Any static web server can serve the same files.

## Make a composition

**Flat composition** fills a two-dimensional grid with rectangular tiles. Set the number of columns, maximum tile span, and gutter. Select any mix of arcs, rings, stripes, pills, crosses, and halftone dots.

**Box Matrix** arranges textured cubes on a three-dimensional lattice. Change the cube count, spacing, face textures, and artboard format. Drag the print horizontally or use the rotation slider to orbit the matrix. Each mode keeps its own seed and structure settings. Generate a variation or enter a seed to recall the layout. Both modes share the artboard format and palette. Undo and redo step through edits. The browser remembers the last composition on this device.

**Edit color curve** opens the Color Coordinates mini tool. Pick a preset, drag the endpoints or Bézier handles in the diagram (or focus a point and use the arrow keys), and sample the curve in RGB, HSL, or CIE Lab. Sample shift moves the accent colors toward either endpoint. Accent coverage sets how many tiles or cube faces use a sample. Set coverage to zero for a two-ink study, then use the paper and ink pickers to set its colors.

Export downloads the current artwork as a standalone SVG or a PNG at the dimensions displayed under the artboard.

## Sources

The flat generator draws on the occupied-cell packing in `grid.pde` and the motifs in `Patterns.pde` and `Projects.pde`. It clips each motif to its tile.

The Box Matrix sketch uses an orthographic camera, quarter-turn cube orientations, corner rings, isolated dots, and solid faces on a three-dimensional integer lattice. This version uses seeded lattice sampling and vector face transforms so the patterns stay sharp in exported prints.

The palette engine in `vendor/color-coordinates/model.mjs` is from [Color Coordinates by Tom Bar-Gal](https://github.com/dehyde/Color-coordinates/tree/5363ae12ea38189cd46e61eea46701630abe1914), copyright 2026 Tom Bar-Gal, licensed under Apache 2.0. Its license is included alongside the module. Averia Serif Libre and Nunito Sans are distributed with their OFL licenses in `fonts/`.
