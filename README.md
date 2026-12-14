# Composition playground

A browser remake of Tom Bar-Gal’s `Memphis_patterns` and `boxMatrixPatterns` Processing sketches. The playground opens on a flat Memphis print. It runs locally in the browser and has no build step or network dependencies.

## Run

From the repository root, run `python3 -m http.server 3000` and visit [localhost:3000](http://localhost:3000/). Any static web server can serve the same files.

## Make a composition

**Flat composition** fills a two-dimensional grid with rectangular tiles. Set the number of columns, maximum tile span, and gutter. Mix arcs, spreading arcs, rings, stripes, diagonals, pills, crosses, dots, checkerboards, grids, and four types of waves. On mobile, choose motifs under **Structure**. The bottom row lets you select each wave pattern independently. Saved compositions keep their existing motifs except for Steps. If Steps was the only selection, the playground switches to Round waves.

Under **Structure → Stroke weights**, select one weight or mix Fine, Light, Regular, Bold and Heavy. The seed picks a weight for each tile from the selected set. Changing the set keeps the layout, motifs and palette in place. Solid pills retain their shape. New gallery entries and editable SVGs remember the selection. Older saved prints keep their original weights.

Under **Structure**, turn on **Solid gutter & frame** to add a continuous field of ink behind the tiles. Pick a palette swatch to change its color. The **Gutter** slider sets the same width between tiles and around the entire grid. A separate paper margin surrounds the frame. If the chosen sample becomes the paper color, the frame uses ink.

**Box Matrix** arranges textured cubes on a three-dimensional lattice. Change the cube count, spacing, face textures, and artboard format. Drag the print horizontally or use the rotation slider to orbit the matrix. Each mode keeps its own seed and structure settings. Generate a variation or enter a seed to recall the layout. Both modes share the artboard format and palette. Undo and redo step through edits. The browser remembers the last composition on this device.

On mobile, the bottom toolbar opens structure and color sheets while the composition remains visible. The desktop layout keeps the controls beside the artboard.

**Color Coordinates** provides a rotatable color space. Drag its endpoints and Bézier handles, including outside the space, to shape the palette. Use the RGB, HSL, or Lab buttons to choose the drawing space. Pinch or use the zoom buttons to inspect the curve. The sample count and weight control determine the colors used by both generators.

Light and dark can be pure black and white, the curve endpoints, a deterministic pair of sampled colors, or the darkest and brightest sampled colors by relative luminance. Random palette colors change with the composition seed. Existing saved custom ink and paper colors remain available as Saved custom colors.

## Save a flat composition

Open **Save** in the top bar on desktop or the bottom toolbar on mobile.

- Give the composition a name or use its seed. Select **Save** to add a new snapshot to the gallery in this browser. Select a thumbnail to reopen it. You can undo opening a composition.
- Use **Save SVG** to keep an editable copy outside this browser. On any device, choose **Open SVG** in the same panel. The playground reads the settings embedded in new Memphis SVGs and redraws the seed, tiles, frame and palette. Older SVGs without settings remain usable as vector images.
- Use **Save PNG** for an image at the artboard dimensions. Phones that support file sharing offer **Save or share**. You can also touch and hold the preview while the panel is open.

The gallery is local to this site and browser. Clearing site data removes it. **Export** also downloads PNGs and SVGs, including editable settings in flat SVGs.

## How the patterns fit

The flat artboard centers a grid of square cells. Each cell measures 120 drawing units. A tile spanning `w` by `h` cells has dimensions `120w − gutter` by `120h − gutter`. Their difference is always a multiple of 120. Any repeat that divides 120 therefore leaves the same remainder on both axes. Splitting that remainder equally gives all four edges the same padding.

The solid frame follows `wireFillGrid` and `grid.pde` in the original Memphis sketch. A framed grid of N columns occupies N cell pitches plus one gutter. Each tile starts one gutter inside the field and ends on a cell boundary. A merged tile covers the gutters inside its span.

- Dots, grids and **Waves** use stroke weights or dot radii of 1, 2, 3, 5 and 8 units. Their repeat lengths are 10, 12, 20, 30 and 40 units. Heavy grids and waves step down to a 30-unit repeat when needed to fit two rows. Dot grids reserve at least one radius beyond the outermost dots. Checker squares use sides of 6, 8, 12, 20 or 30 units. Each divides the 120-unit cell exactly.
- **Waves** use the original quadratic curves.
- **Round waves** align crests with crests and troughs with troughs. The rise equals one ninth of the tile’s short side, or one fifth for Heavy. Heavy uses a longer bend to keep the rows overlapping. The steepest tangent stays below 28°. Peaks and valleys are mirrored circular arcs with the same radius in every row. Each boundary is a copy shifted by one band width along the short axis, giving both colors equal thickness when measured in that direction. Gallery entries and editable SVGs retain their original curves. Generate a variation or reselect Round waves to switch to the new shape.
- **Cropped waves** use the same mirrored curves, with extra rows and half a bend drawn beyond each end. The tile clips the artwork on all four sides. At each end the cut falls midway through a bend, leaving a whole number of equal bands across the short side. The gutter and frame stay outside the clip.
- **1:1 waves** follow the long side of the tile. Each bend uses concentric arcs whose radii differ by two stroke widths. That leaves exactly one stroke width of clear space between neighboring lines, even through the turns. The outer margin is also one stroke wide.
- Stripes, diagonals and spreading arcs start with target weights of 5, 8, 13, 21 or 34 units. The final weight adjusts to fit complete repeats. Straight stripes divide the tile into alternating full gaps and bands.
- **Arcs** stop at the short side. **Spread arcs** use the full corner-to-corner distance. Each band and gap measures the diagonal divided by twice the number of rings. A complete band and a complete gap occupy opposite ends.
- **Diagonals** fit a whole number of periods to each edge. Each stripe covers half a period. The color changes exactly at each corner, so the first and last bands each take a full stripe width along the edge. The stripes run at 45° in square tiles and can tilt slightly in rectangles.

Run `node --test tests/*.test.mjs` to check the geometry, color controls and saved compositions.

## Sources

The flat generator draws on the occupied-cell packing in `grid.pde` and the motifs in `Patterns.pde` and `Projects.pde`. It clips each motif to its tile.

The Box Matrix sketch uses an orthographic camera, quarter-turn cube orientations, corner rings, isolated dots, and solid faces on a three-dimensional integer lattice. This version uses seeded lattice sampling and vector face transforms so the patterns stay sharp in exported prints.

The palette engine and camera in `vendor/color-coordinates/` are from [Color Coordinates by Tom Bar-Gal](https://github.com/dehyde/Color-coordinates/tree/5363ae12ea38189cd46e61eea46701630abe1914), copyright 2026 Tom Bar-Gal, licensed under Apache 2.0. Its license is included alongside the module. Averia Serif Libre and Nunito Sans are distributed with their OFL licenses in `fonts/`.
