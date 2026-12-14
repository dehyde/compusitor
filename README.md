# Composition playground

A browser remake of Tom Bar-Gal’s `Memphis_patterns` and `boxMatrixPatterns` Processing sketches. The playground opens on a flat Memphis print. It runs locally in the browser and has no build step or network dependencies.

## Run

From the repository root, run `python3 -m http.server 3000` and visit [localhost:3000](http://localhost:3000/). Any static web server can serve the same files.

## Make a composition

**Flat composition** fills a two-dimensional grid with rectangular tiles. Set the number of columns, maximum tile span, and gutter. Select any mix of arcs, rings, stripes, pills, crosses, dots, checkerboards, grids, steps, and waves. Stripes use equal bands fitted to each tile. Checkerboards, dots, grids and waves use square modules centered within the tile. The step silhouette uses equal risers and treads.

**Box Matrix** arranges textured cubes on a three-dimensional lattice. Change the cube count, spacing, face textures, and artboard format. Drag the print horizontally or use the rotation slider to orbit the matrix. Each mode keeps its own seed and structure settings. Generate a variation or enter a seed to recall the layout. Both modes share the artboard format and palette. Undo and redo step through edits. The browser remembers the last composition on this device.

On mobile, the bottom toolbar opens structure and color sheets while the composition remains visible. The desktop layout keeps the controls beside the artboard.

**Color Coordinates** provides a rotatable color space. Drag its endpoints and Bézier handles, including outside the space, to shape the palette. Use the RGB, HSL, or Lab buttons to choose the drawing space. Pinch or use the zoom buttons to inspect the curve. The sample count and weight control determine the colors used by both generators.

Light and dark can be pure black and white, the curve endpoints, a deterministic pair of sampled colors, or the darkest and brightest sampled colors by relative luminance. Random palette colors change with the composition seed. Existing saved custom ink and paper colors remain available as Saved custom colors.

Export downloads the current artwork as a standalone SVG or a PNG at the dimensions displayed under the artboard.

## Sources

The flat generator draws on the occupied-cell packing in `grid.pde` and the motifs in `Patterns.pde` and `Projects.pde`. It clips each motif to its tile.

The Box Matrix sketch uses an orthographic camera, quarter-turn cube orientations, corner rings, isolated dots, and solid faces on a three-dimensional integer lattice. This version uses seeded lattice sampling and vector face transforms so the patterns stay sharp in exported prints.

The palette engine and camera in `vendor/color-coordinates/` are from [Color Coordinates by Tom Bar-Gal](https://github.com/dehyde/Color-coordinates/tree/5363ae12ea38189cd46e61eea46701630abe1914), copyright 2026 Tom Bar-Gal, licensed under Apache 2.0. Its license is included alongside the module. Averia Serif Libre and Nunito Sans are distributed with their OFL licenses in `fonts/`.
