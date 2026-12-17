# Composition playground

A browser remake of Tom Bar-Gal’s `Memphis_patterns` and `boxMatrixPatterns` Processing sketches. The playground opens on a flat Memphis print. The editor runs without a build step. Product photos use Fourthwall’s CDN. Account saves use the [private hosted playground](https://compusitor.atommic.chatgpt.site/).

## Run

From the repository root, run `python3 -m http.server 3000` and visit [localhost:3000](http://localhost:3000/). Any static web server can serve the same files.

## Make a composition

Above **Structure**, choose **Lock all** to pin the current settings, including the layout seed, output, motifs, stroke weights and palette. Unpin just the controls you want to vary. **Unlock all** clears all user pins, including the default composition and output pins. Product requirements still apply. On multi-area products, pins share the current settings across all print areas. Use Undo to restore the previous settings.

Click or tap a tile to edit it. The inspector shows its background and foreground from the current print palette, a single motif and one stroke weight when the motif uses it. **Swap** reverses the two colors. **Solid** fills the tile with one palette color. Choose **Pattern** to bring the motif back. **Reset tile** removes that tile’s edits. Choose **Done** or press Escape to return to the composition controls.

Tile colors follow their palette positions when the curve changes. On products, choosing the surface color leaves that part unprinted. Tile edits belong to one print area and follow the same tile when the gutter, bleed or placement changes. A new seed, different grid dimensions or changed tile bounds give you new tiles. Undo restores a previous layout and its edits. On floating shapes, drag to move the whole shape and tap to edit an individual tile.

Under **Structure → Composition**, choose **Full grid**, **Square** or **Circle**. Full grid centers the largest complete grid that fits. **Extra outer padding** leaves more space around it. Earlier designs with **Fill to the edge** enabled now fit without clipping. Square and Circle leave transparent space around the artwork unless you choose **Background**. The checkerboard is a preview guide. On a colored product you see the surface instead.

**Center** starts at 72% of the shorter print dimension. **Top left** and **Top right** place a 28% logo as viewed on the canvas. For the wearer’s left chest on a front print, use **Top right**. Drag the artwork for a custom position, or use the arrow keys and hold Shift for larger steps. Pin **Placement** to keep it through variations. The placement, size and edge treatment are saved per print area.

- **Clean** makes an exact square or circular cut.
- **Tiled** follows whole grid cells, redrawing patterns to fit the remaining rectangles.
- **Scatter** breaks the perimeter into half- and quarter-cell tiles. **Fragmentation** controls how far the breakup reaches into the shape. The seed determines the direction and distribution. The artwork stays opaque wherever it prints.

Set the number of columns, maximum tile span, and gutter. The maximum span follows the longer grid axis. Floating shapes use a square grid.

The same four groups appear under **Structure → Tile motifs** and when editing a single tile.

- **Shapes** includes the inset Chevrons stack and 1:1 waves. Both follow the square-tile rules.
- **Bands** includes Pills, Waves, Round waves, Chevron strip and Full chevrons. Both chevron bands repeat past the ends of the tile. Chevron strip leaves margins along the sides. Full chevrons reach both sides, with an exact number of stripe and gap pairs along each long edge.
- **Patterns** includes Stripes, Diagonals, Cropped waves, Dots, Checker, Grid, Spread arcs and Chevron field.
- **Corner** contains Arcs, which stop at the largest quarter circle that fits the tile.

The smiley has cutout features. Diamonds, hearts and suns have separate solid and outline versions. The diamond, plus, heart, smiley, peace sign and sun stay centered and retain their proportions at all five weights. Saved compositions keep their existing motifs except for Steps. If Steps was the only selection, the playground switches to Round waves.

Drag the handles on **Motif balance** to change how often Shapes, Bands, Patterns and Corner appear. Arrow keys move a handle by one percentage point. Hold Shift to move by ten. The percentages target tile counts. A large tile counts once. The layout and stroke weights stay put. Groups without a selected motif drop out of the mix. **Auto** gives each selected motif equal weight. Edits to individual tiles and the square rules can change the final counts. Older three-group balances retain their seeded choices until you adjust the balance. The slider shows their weights under the current four groups.

**Tile motifs** has two independent rules for square tiles of any size, including 1×1, 3×3, 4×4 and square fragments.

- **Shapes on square tiles only** keeps standalone shapes off non-square tiles. Those tiles use Bands, Patterns and Corner, or solid colors when only shapes are selected.
- **Every square gets a shape** gives each square a shape whenever at least one shape is selected. Other tiles keep their usual choices unless the first rule is also on.

Both rules apply to tile editing, variations and exports. Turning them off restores earlier choices on the same tiles. Pin Tile motifs to carry the rules across print areas.

Under **Structure → Stroke weights**, select one weight or mix Fine, Light, Regular, Bold and Heavy. The seed picks a weight for each tile from the selected set. Changing the set keeps the layout, motifs and palette in place. Solid pills retain their shape. New gallery entries and editable SVGs remember the selection. Older saved prints keep their original weights.

The **Gutter** slider under **Structure** sets the same width between tiles and around the grid. Choose how to fill the surrounding space and select a palette swatch. Switching the fill keeps every tile in place.

- **None** leaves the gaps, padding and bleed transparent.
- **Frame** colors the gutters and a matching border. At zero gutter the frame disappears. Floating frames follow the shape and leave gaps between scattered pieces.
- **Background** fills the whole sheet through the bleed, even at zero gutter. On colored products, transparent parts of the motifs still reveal the product.

## Ornament (beta)

Choose **Ornament** above the canvas or in the mobile **Structure** sheet. Start with [a mirrored tile frame](./?ornament=frame), [a radial medallion](./?ornament=medallion) or [a triptych](./?ornament=triptych). Each link opens an editable study once. Undo returns to the previous design in the same tab. Switching modes from the toolbar keeps the current palette and output settings.

- **Grid columns** sets the pitch for the whole composition. **Border rows** reserves complete rows and columns, outside to inside. The limit follows the grid and leaves room for the center. Frame uses the whole grid. Medallion uses a centered square with four turning corners. Triptych divides the remaining columns between three panels.
- **Rosette** uses a 2 × 2 group of inward-facing corner tiles. **Rosettes across** divides each central square into equal smaller groups. **Tile field** uses the remaining cells at the original pitch. **Open** reserves at least one row and leaves the middle empty. Background color extends through the bleed.
- Click a row's **Motif** to choose a band or symbol. **Tile border** frames each tile in that row. **Cell size** sets a child row one cell thick on a grid of 3, 5, 7 or 9 cells across the short side. The child gutter scales with that grid. The parent footprint stays fixed.
- Select a tile in Ornament or Flat to frame that tile alone. Click a subtile to change its motif, colors or stroke. You can nest three levels of tile borders. Choose **None** on a parent to remove its ring.
- **Mirror** reflects linked tiles, **Repeat** repeats a module and **Free** makes tiles independent. Selecting a tile highlights every copy its edits will affect. Pin **Border motifs** to keep the row motifs, child borders and cell sizes during variations.
- Older working drafts switch to the grid once, with Undo available. Saved prints retain their original geometry. **Use grid borders** switches a saved print to the new grid. The mode shares the editor's palette, print areas, undo, editable SVGs, PNG export and account saves.

## Box Matrix

Use the switch above the canvas on desktop or open **Structure** on mobile. **Fit matrix** fits the complete cluster to the print area. **Floating** places a smaller cluster on the sheet. **Sphere** arranges whole cubes in a rounded volume. Both floating layouts offer placement presets, size and manual positioning.

- Drag a cube horizontally to rotate the view. Drag empty space to move a floating matrix, or Shift-drag over a face. The arrow keys move a floating selection when the canvas has focus.
- **Tile motifs** starts with one tile on each face. **Columns per face** goes up to a 3 × 3 grid. Increase **Maximum tile span** to merge cells. The generator checks square rules on the face before projecting it. Motif balance and accent coverage apply across the matrix. Some tiles can be behind other cubes.
- Click or tap a tile to edit its colors, motif, weight or solid fill. Edits follow that physical face through rotation. Gutter and Frame apply to each face. Background covers the entire artboard and bleed.
- **Classic** keeps the original arc, dot and solid face textures. Return to **Tile motifs** for individual tile editing. Variation respects the selected style, pins, product requirements and per-area settings.
- Both layouts share the palette, motifs, print sizes, product catalog, previews, account gallery and export tools. Each layout keeps its own seed. Different print areas of one product can use different layouts.

On mobile, the bottom toolbar opens structure and color sheets while the composition remains visible. On desktop, scroll the right panel past **Structure** to **Color Coordinates**. The live color space, palette and curve controls are always expanded. The artboard and header stay in place.

**Color Coordinates** provides a rotatable color space. Drag its endpoints and Bézier handles, including outside the space, to shape the palette. Use the RGB, HSL, or Lab buttons to choose the drawing space. Pinch, click the plot and scroll, press + or −, or use the zoom buttons to inspect the curve from 10% to 800%. Shift-drag to pan. Select the percentage or press Home to reset the view. The sample count and weight control determine the colors used by both generators.

Light and dark can be pure black and white, the curve endpoints, a deterministic pair of sampled colors, or the darkest and brightest sampled colors by relative luminance. Random palette colors change with the composition seed. Existing saved custom ink and paper colors remain available as Saved custom colors.

**Emphasize one color** starts on in both layouts. **Auto** looks for one swatch that stands apart from the rest after fitting to the print palette. Choose hue, saturation, lightness, Lab red–green or Lab blue–yellow to favor a particular difference. A dot marks the chosen accent. Shuffle the palette or generate a variation to try a stronger contrast. Pinned points and the product color stay fixed. A limited range of yarns or inks may soften the result. **Accent coverage** sets how many tiles use color. About a third of those favor the accent when other supporting colors are available. Set coverage to zero for ink and paper alone. Turn emphasis off to restore the original sampling. Earlier designs retain their colors until the palette is shuffled or emphasis is explicitly changed.

## Variations and pins

Use **Generate variation** in the header to draw a new layout and vary grid dimensions, tile span, gutter, fill, accent coverage, stroke weights, motifs, outer padding, curve points, color space, sample count, bias and base colors. **Undo** restores the whole previous state. The seed reproduces a layout for the current controls. To preserve every choice, save the composition.

The shuffle buttons on **Color Coordinates**, **Tile motifs** and **Stroke weights** change just that group. The motif and weight buttons pick a new mix of enabled choices. Each shuffle respects pinned settings, including choices pinned off. **Accent coverage** follows the palette pin.

The pin beside a control keeps its current value through variations. Pin a single motif or stroke weight on or off, or pin the whole selection. Pin the palette together or keep individual control points. Unpinning one member of a pinned group keeps its siblings fixed. You can still edit pinned settings manually. **Composition** and output settings start pinned. Unpin Composition to let the generator switch between Full grid, Square and Circle. On Screen or Custom, unpin the format to explore ratios. On a product, you can unpin its size, trim or print area individually. The product and its surface color stay selected.

## Fourthwall

Open **Screen** above the canvas to choose a category, product type and product in one menu. For example, open **Apparel → Long Sleeve Tees** to see matching products. Each part of the resulting breadcrumb reopens that level. Use the back arrow or the path inside the menu to move up, or press Escape to cancel. Search by brand or product within the current level. Size and color have their own controls beside the breadcrumb.

Product tiles show the full photo above the product name, print method and color options. Select a photo or name to choose it. Expand the text below to read Fourthwall’s description or key features without changing your design. Search also finds details such as **snapback** in those descriptions. **Hats & caps** under both **Apparel** and **Accessories** shows the full headwear selection. Each production method has its own entry.

**Cost**, **Gender** and **Sort by** update the product list immediately. **Reset** clears all three. Changing catalog level resets the controls. Product tiers still apply.

Each product counts once at its lowest available USD base price. The five ranges divide the current category and tiers into roughly equal numbers of products. Equal prices stay together. Fewer distinct prices give fewer ranges. Search and Gender leave these boundaries in place. Tiles show the full range across sizes. Expand one to see individual costs, excluding shipping, taxes and extra print areas. Gender comes from explicit catalog wording and the Kids Clothing category. Other items appear under **Unspecified**.

Choose **Screen** for an aspect ratio or **Custom** for exact dimensions. Browsing the catalog leaves the current artwork in place until you choose a product.

Each printable surface has its own preview above the canvas. Select a preview to edit it, or use the arrows to move between areas. The first time you choose a product, each surface starts with your artwork fitted to that area.

**Pins apply to every print area of the product.** Pin the palette on the front to use the same colors on the back and sleeves. Edits to a pinned setting update every area immediately. Unpin it on any side to resume independent editing from the shared value. Unpinned settings stay local. Each area retains its own dimensions, bleed and print limits, so the same curve may produce different swatches for embroidery and printed ink. Use **Save to account** to keep the whole product. **Export** and individual image downloads use the active surface.

The physical size and blank color apply across the product. For products sold by dimensions, the size menu pairs each size with its ratio. Choose once for both sides. When print areas have different proportions, their tabs show the individual ratios. Garment sizes keep the print ratio supplied for the selected area. Changes to physical size reload the template dimensions and bleed. A color-only change preserves manual bleed.

Select the pixel dimensions below the canvas for **Size & bleed**, or use the size button in the Custom header. The **Bleed** control on product canvases shows the allowance per side. Choose a preset, restore the template value or open **Size & bleed** for a custom amount. The shaded band extends beyond the dashed trim line. Exports include the bleed and omit the guides. **Background** fills the extra pixels. Both other modes leave them transparent. **Bleed 0 mm** means no extra area has been added.

The **Bleed** menu also toggles the product guide. The guide updates with the product, size and selected print area and never resizes the artwork. Teal marks the working boundary, while pink shows bleed. No guides are included in PNGs, SVGs or uploads.

- **Safe area** follows the inside of the dashed rectangle in [Fourthwall’s calendar templates](https://help.fourthwall.com/create-and-sell-products/best-practices/calendar-artwork-guide). Covers and month pages use different bounds, including the date grid on wall calendars.
- **Knit panels** shows the artwork regions in 88 size-specific manufacturer BMP grids across 14 knit products. The paths in `knit-guides.mjs` trace the red working panels to about one stitch. Trims and space outside the panels are shaded. Keep essential artwork clear of seams. These panel outlines do not specify a seam allowance.
- The [die-cut sticker rule](https://help.fourthwall.com/create-and-sell-products/best-practices/stickers-best-practices) is at least ⅛ in from the artwork edge. The editor approximates this band from the rendered alpha channel including holes. The final cutter path may differ. Die-cut magnets use the same suggested distance as an estimate.
- **Est. inset** on a rectangular print is a Compusitor suggestion of 5% of the shorter side. Fourthwall does not specify a numeric margin for these areas. Named placements alone do not define coordinates. **Check shape** and **No guide** indicate unsupported shapes or missing dimensions. Refer to the [Designer overlay](https://help.fourthwall.com/create-and-sell-products/best-practices/design-file-guidelines-and-templates-for-merchandise) for the production boundary.

The checked-in [public template catalog](https://docs.fourthwall.com/api-reference/platform/product-templates/list-product-templates-paged) includes 679 templates across 52 categories, with 4,112 color variants available at capture. Inventory and the product list may change. Run `python3 scripts/build-catalog.py` to refresh the data using Python 3 and curl. No shop credentials are needed to read the public catalog.

- Black and white products leave the curve endpoint free to edit, pin or randomize. This includes variants named Black or White and surfaces with pure black or white hex values. Other surface colors lock the right end of the curve so each variation samples toward the product color. Choose another color in the product menu to update all print areas. Switching back to Screen or Custom restores the previous endpoint. For **Ceramic Mug with Color Inside**, the interior color guides the curve and appears as a locked swatch while the exterior stays white. Black leaves the endpoint free. Frame colors and other trim leave the curve free.
- The SVG and PNG leave the surface transparent, including reversed motifs. The surface uses no thread slot. **Black or white** chooses the higher contrast ink for the selected color.
- Of the templates with available variants, 554 have usable dimensions for at least one area. The rest need a size check in the product designer. When an area has no usable dimensions, Compusitor clears the previous size and bleed. A labeled preview follows the listed physical proportions at up to 150 ppi, or uses a neutral 1400 × 1400 square when no proportions are given. Use **Set size** to enter the designer’s measurements. Refer to the [designer overlays](https://help.fourthwall.com/create-and-sell-products/best-practices/design-file-guidelines-and-templates-for-merchandise#visual-template-overlays) for final placement and safe zones.
- For size-dependent flat designs, we scale from the first size only where the print region and physical trim agree on both axes. When both axes have the same known surplus, half of it on each side is marked as estimated bleed. Other templates use the supplied print dimensions with zero added bleed. The API does not report separate numeric bleed for every product.
- **Size & bleed** accepts pixels, inches or millimeters. Changing a known product’s dimensions manually creates a custom artboard. For a printed bleed, choose **Background** under Gutter. The backing extends past trim while tiles stay inside it. Very large PNGs depend on your device’s canvas memory. SVG preserves vector geometry.

With a connected shop and automatic placement, **Preview** uploads the selected print areas and requests the available Fourthwall mockups. Select additional areas in **Send to Fourthwall** first if needed. Each new render saves artwork and an editable design in Fourthwall. Previewing never creates or publishes a shop product. Return to **Artwork** to stop automatic updates.

Use arrows, swipes or scrolling to browse mockups. Edits in Preview refresh the render after a brief pause and return to the same view number when available. Rapid edits are combined. Compusitor reuses recent renders in the same session and waits for Fourthwall’s rate limits when needed. A local estimate appears while waiting, when disconnected or for manual placement. Photo scaling, garment fit and masks in local views are approximate. Some views show artwork only.

Open **Tiers** at any level of the product picker. Each visit starts with **Full** only. With a connected shop and template bleed, every visible size and area supports **Open with artwork**. This uploads the print file and opens the designer with the artwork applied. **Partial** and all manual tiers are opt-in. Filters apply to the whole catalog, including search, and stay in effect as you move between categories. **Reset to defaults** restores Full only. Changing filters keeps the current composition intact.

| Tier | Templates | Artwork placement | Print dimensions |
| --- | ---: | --- | --- |
| Full | 284 | Automatic for every available area and size | All |
| Partial | 181 | Automatic for some areas or sizes | 177 complete, 4 partial |
| Manual · Sized | 79 | Place artwork in Fourthwall at the supplied ratio | All |
| Manual · Check size | 103 | Check dimensions in Fourthwall before placement | 10 partial, 93 missing |
| Limited | 28 | Export artwork only | No available areas |
| Unavailable | 4 | No available size and color combination | No usable variant |

Counts reflect this catalog snapshot. Each print method counts as a separate template. Each hat appears once in the total. Print dimensions describe whether Compusitor can size the artboard using the template and its available variants. Separate bleed, safe zones and a placement grid are not guaranteed. Custom bleed can still require manual placement on an automatic template.

**Send to Fourthwall** starts with product selection when no product is selected. On the signed-in site, choose **Connect Fourthwall** on a compatible product and use [Fourthwall Open API credentials](https://docs.fourthwall.com/guides/authentication). These grant full shop access. Use the private site only. The active area is selected by default. Check any additional compatible areas you want to send.

- **Open with artwork** uploads the selected PNGs and [creates an editable design](https://docs.fourthwall.com/api-reference/platform/customization/create-customization) with an image assigned to each selected print area. It opens the returned design without creating a shop product. **Preview on Fourthwall** uses the same operation and shows the mockups here first. Reopening a confirmed design reuses its link.
- **Create & open designer** [uploads the artwork and creates a hidden product](https://docs.fourthwall.com/guides/create-design-products) with the current size, color and selected placements. This is a separate upload from previewing. If Fourthwall returns a blank sketch with no rendering confirmation, Compusitor keeps the designer closed. Check Products before retrying a hidden product. Nothing is published or ordered.
- **Manual placement** appears when the [template or print area](https://docs.fourthwall.com/api-reference/platform/product-templates/get-product-template) cannot take artwork automatically. **Browse products that open with artwork** temporarily shows only Full products in the same category or, if none qualify, the parent department. If custom bleed is the only issue, restore the template bleed directly in Send.
- **Save to Fourthwall library** stores the artwork without opening a designer. **Open blank designer** starts a separate manual design. For the embedded desktop designer, including the Throw Blanket, download the PNG first and use **Add image** in Fourthwall. Unzip a multi-area download first. Other manual templates can use the shop library. If the blank designer fails to open, use the product link in the download options.
- **Download artwork** saves one selected area as a PNG or multiple areas as a ZIP. Where no print dimensions are published, Send renders source artwork with a long side of at least 4,000 px from the original SVG viewBox. These images need fitting to the panel guides. Enter the exact size and bleed to override that default. The normal editor export remains at the current canvas dimensions.

**Connect Fourthwall** verifies the API user with Fourthwall and saves an encrypted connection for the signed-in account on this site. You can use it across sessions and devices. **Disconnect on all devices** removes the saved credentials. To revoke the API user itself, use Fourthwall developer settings. A valid cookie from an earlier release migrates when you reopen the app. If it already expired, connect once more.

For private Sites hosting, keep a stable server-only `FOURTHWALL_SESSION_KEY` (32 random bytes in base64) and the `BUCKET` R2 binding across deployments. The Worker uses AES-GCM with a random IV and authenticates a separate record path bound to the site origin and authenticated Sites user ID. Credentials stay out of the browser’s saved data, prints, and gallery. Disconnect replaces the encrypted record with a marker that prevents an older session from reconnecting. Changing the key makes existing records unreadable. Disconnect and reconnect to replace them. Alternatively a dedicated owner can set `FOURTHWALL_OWNER_ID`, `FOURTHWALL_API_USERNAME`, `FOURTHWALL_API_PASSWORD` and `FOURTHWALL_STORE` on the server.

Fourthwall can use different names for a storefront and its dashboard. If the storefront is `example-shop.fourthwall.com` and the verified dashboard address starts with `https://admin.fourthwall.com/store/studio/`, set the server variable `FOURTHWALL_DASHBOARD_SLUGS` to `{"example-shop":"studio"}`. Each entry affects only that store’s designer links. Existing connections pick up the mapping on the next request after deployment.

## Color limits for prints

Open **Colors** on mobile or use the inline **Color Coordinates** panel on desktop. On Screen and Custom artboards, select a target to limit the palette as you drag. The live counts compare your original palette with the available references. This works with RGB, HSL and Lab. The small dots show reference colors, and dotted lines connect a requested sample to its replacement. A narrow band above a changed swatch shows its original color.

On Fourthwall products the selected print area pins the production method. Switching placements can change the method on the same item. DTFx, DTG, sublimation and other full-color methods use the general CMYK guide below and export sRGB. They share this estimate because the catalog has no measured printer profiles. The adjustment count excludes the product surface. Embroidery and knitwear use their own swatch limits. Laser etching uses one contrasting mark. On [holographic stickers](https://help.fourthwall.com/create-and-sell-products/best-practices/stickers-best-practices), white exposes the backing.

- **Screen** keeps your original sRGB colors. Switching back restores the unsnapped curve.
- **CMYK guide** keeps colors inside a conservative FOGRA39 coated offset paper reference. It still exports sRGB. This is a general screening tool. It cannot predict a particular Fourthwall printer, fabric, ink or paper.
- **Embroidery** selects up to six threads from the 15 hex labels in [Fourthwall’s embroidery guide](https://help.fourthwall.com/create-and-sell-products/best-practices/embroidery-best-practices#thread-color-limitations).
- **Knitwear** selects up to four yarns from [Fourthwall’s chart](https://help.fourthwall.com/create-and-sell-products/best-practices/knitwear-best-practices#yarn-color-options). We converted the chart from Display P3 to sRGB and took the median of each swatch center. These values estimate the on-screen chart. Yarn texture, lighting and the actual yarn can change the result. Use the same four colors for the base and trim.

The material bank shows all 36 yarns or 15 threads with the current selection outlined. If both base colors collapse to one material, the product preview chooses a contrasting swatch within the limit. Counts cover unique palette colors, including ink and paper, so the limits still hold when a variation uses different accents. The selected limit travels with the gallery entry and editable SVG. Older product designs saved with the Screen fallback keep their curve points and use the current print guide when reopened.

For threads and yarns the algorithm minimizes the sum of nearest CIE Lab distances over the available subsets. Each distinct requested color gets equal weight. An assigned color within ΔE76 ≤ 5 counts as close. This is a design tolerance chosen for this tool. It is not a Fourthwall quality standard. Two nearby colors may merge.

The CMYK guide uses a different check. We soft-proofed all 8-bit sRGB values through the ArgyllCMS FOGRA39L Coated ICC profile with relative colorimetric rendering. Each 8 × 8 × 8 RGB cell qualifies only when **every** color in it returns within ΔE76 ≤ 5 in D65 Lab. The guide counts colors in qualifying cells. It leaves those colors intact and moves others into nearby qualifying cells. The mask takes 4 KiB before base64 encoding. To regenerate it, run `python scripts/build-print-gamut.py /path/to/FOGRA39L_coated.icc` with Pillow and NumPy installed.

### Checking a physical sample

Fourthwall recommends [sRGB artwork](https://help.fourthwall.com/create-and-sell-products/best-practices/design-file-guidelines-and-templates-for-merchandise#color-profiles-by-print-technique). Its [print quality guide](https://help.fourthwall.com/frequently-asked-questions/shipping-and-orders/print-quality-control-standards#color-match-expectations-by-print-method) describes differences between DTG, DTFx and sublimation. The app flags CIE Lab chroma above 60 for a reminder about bright colors on dark shirts. This is a heuristic. No product-specific ICC output profiles were found in the public guides or the public template data.

The optional [print study](./print-study/) shows an illustrated T-shirt, a poster and textile detail views. It reads recent account saves on the private site or opens an editable SVG. Older local designs can still be read in their original browser. It analyzes only the paints used by that composition. Fabric colors and sizes come from the public [Bella+Canvas 3001 DTG template](https://api.fourthwall.com/open-api/v1.0/product-templates/pro_k66ZW4fsRm6c2def3itltA) and [matte poster template](https://api.fourthwall.com/open-api/v1.0/product-templates/pro_15bc29bc8a324d449d). The T-shirt view lets fabric show through wherever the paper color was used.

For either ink product, download an sRGB test PNG with labeled color patches. The shirt uses the standard 12 × 16 inch front at 150 ppi. Posters use 10 × 10 or 12 × 16 inches at 300 ppi, rotated for landscape. The labels are part of the sample sheet. Check a real sample on the intended product and blank before relying on a close match. The print study runs locally and places no orders.

## Save a composition

Refreshing the same tab restores the current draft, including all print areas, the active side, palette and pins. This working copy lasts for the tab session. Use **Save to account** to keep an online copy available across devices.

Open **Save** in the top bar on desktop or the bottom toolbar on mobile.

- Give the composition a name or use its seed. Select **Save to account** to add an editable snapshot to your private online library. Each save includes all print areas.
- Open **Gallery** beside Save to browse thumbnails or search by name or product. Select a print to preview it. Swipe across the preview on mobile or use the left and right arrows. Only **Open in editor** replaces the current composition. You can undo opening a print.
- Use **Save SVG** to keep an editable copy outside this browser. On any device, choose **Open SVG** in Gallery. The playground reads the settings embedded in new flat and Box Matrix SVGs and redraws the composition. Older SVGs without settings remain usable as vector images.
- Use **Save PNG** for an image at the artboard dimensions. Phones that support file sharing offer **Save or share**. You can also touch and hold the preview while the panel is open.

The deployed Sites worker uses a private R2 bucket bound as `BUCKET` and the verified Sites identity on each request. Run `node scripts/build-site.mjs` from the Sites checkout with esbuild installed and the platform’s hosting configuration present. Only deploy behind the authenticating gateway. The static edition opens the hosted site with the composition in a URL fragment for confirmation. Previous browser saves are read-only. Open a legacy print and save it to the account to migrate it. **Export** also downloads PNGs and SVGs, including editable settings in flat SVGs.

## How the patterns fit

The flat artboard centers a grid of square cells. Each cell measures 120 drawing units. A tile spanning `w` by `h` cells has dimensions `120w − gutter` by `120h − gutter`. Their difference is always a multiple of 120. Any repeat that divides 120 therefore leaves the same remainder on both axes. Splitting that remainder equally gives all four edges the same padding.

The solid frame follows `wireFillGrid` and `grid.pde` in the original Memphis sketch. Every grid of N columns occupies N cell pitches plus one gutter. Each tile starts one gutter inside the field and ends on a cell boundary. A merged tile covers the gutters inside its span.

The **Standard Postcard** under Notebooks uses Fourthwall’s full 1842 × 1240 px template. Its full grid fits rows and columns independently and draws each motif at a uniform scale inside the resulting rectangle. This leaves only the selected gutter on all four edges. **Extra outer padding** starts off for new postcard selections unless pinned. Older designs retain the saved padding setting. Floating compositions retain their own placement and size.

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
