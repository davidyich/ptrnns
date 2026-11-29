# Catalog consolidation

The 2026-11-27 follow-up asks for construction families rather than separate cards for interchangeable motifs. The 33-card catalog is now 26 canonical families. No historical rendering mode has been removed.

## Merged groups

| Canonical family | Previous cards | User-facing parameters |
| --- | --- | --- |
| Растровое поле (`noiseHalftone`) | Шумовой растр, Поле крестов, Точечные потоки, Шумовой дизеринг, Символьное поле, Точечные блоки | **Заполнение**: Растр / Дизеринг / Символы / Блоки; **Форма**: Круг / Квадрат / Крест / Ромб / Эллипс; **Поле**: Шум / Поток |
| Радиальный растр (`radialMorph`) | Круги и ромбы, Квадратный растр | **Форма**: Круг → ромб / Квадрат |
| Штриховые поля (`dashFields`) | Штриховые поля, Шумовые штрихи | **Поле толщины**: Волна / Шум |

The first group already shared the same cell traversal, coordinate field, clipping and batching. Its differences are now independent motif, field and fill-method choices. Circle/cross switching retains the lattice. Wave fields can now use squares or crosses as well as ellipses; ordered dithering and blocks also accept alternative motifs. The symbol mode intentionally hides the single-motif control because it uses a field-selected alphabet.

The radial pair already shared `radialField`; its old boolean branch is now a persisted shape parameter. The stripe pair represents the same bar-width modulation operation with different field sources. Noise controls and focus coordinates appear for the noise source. Existing layout calibrations remain intact so old work does not change.

Mode controls preserve seed, palette, density, dimensions, framing and the other numeric values. They do not silently apply another palette or randomize the layout. The two family-specific numeric labels adapt to the selected method. Library search recognizes the old names and IDs and leads to the canonical family.

## Remaining families

| Families reviewed | Why they remain distinct |
| --- | --- |
| `ribbons`, `steps`, `zonedStripes` | Continuous row bends with compressed row heights, discrete shifts, and nonlinear seams have different boundary constructions. A primitive change does not reproduce them. |
| `waves`, `noiseBands`, `fans` | Pointed variable-width bands, noisy ribbons, and a common convergence field differ in both envelope and displacement. Merging them would require an algorithm selector rather than one reusable motif parameter. |
| `chevrons`, `diamonds`, `contours`, `truchet` | Open zigzag lines, closed nested diamonds, partitioned concentric polygons, and rotated connected tiles have different connectivity and repetition. |
| `arcs`, `moire` | Segmented displaced radial bands versus two superposed ring fields; their center/segmentation mechanisms differ. |
| `scales`, `opticalCrescents` | Staggered Bézier arcs versus closed, alternating two-curve crescents. Their row spacing, width envelope and construction differ. |
| `triangleModules`, `perspectiveTriangles` | Discrete cell occupancy can form a mosaic; the perspective family projects and twists a different staggered lattice. Changing only the triangle motif cannot produce that layout. |
| `grid`, `facetTiles` | Connected warped grid lines versus separate filled faceted tiles. |
| `voronoi`, `phyllotaxis`, `automata` | Nearest-point partitions, golden-angle placement, and a neighbor-dependent cellular evolution are distinct construction rules. |
| `circuitBoard` | Contacts share field sampling with rasters, but routed connections and arrows add a separate structural layer. |
| `lightning` | Tapered, seeded polygon motifs with independent orientations, rather than a coverage raster. |

This accounts for all 23 families outside the three merged groups. Further visual resemblance alone is not treated as equivalence.

## Recipe migration

| Legacy ID | Canonical ID | Imported parameters |
| --- | --- | --- |
| `noiseCrosses` | `noiseHalftone` | `rasterShape: cross` |
| `flowDots` | `noiseHalftone` | `rasterField: wave`, `rasterShape: ellipse` |
| `noiseDither` | `noiseHalftone` | `rasterMode: dither`, `rasterShape: square` |
| `noiseGlyphs` | `noiseHalftone` | `rasterMode: glyphs` |
| `dotMatrix` | `noiseHalftone` | `rasterMode: blocks` |
| `squareRaster` | `radialMorph` | `radialShape: square` |
| `noiseLines` | `dashFields` | `stripeField: noise` |

Normalization migrates local storage, recipes and shared links through the same function. The original `layoutFamily` is retained as a constrained compatibility namespace for seeded spacing/rhythm. This matters because structural seeds formerly included the family ID. Changing the visible mode keeps that namespace, so a shape change cannot unexpectedly scramble the arrangement. Selecting or resetting a canonical family starts with its canonical namespace.

All 198 captured pre-consolidation SVG comparisons (33 families × three seed styles × two gradient states) retained identical geometry. Forty-two fixtures for the removed IDs are kept in `tests/fixtures/consolidation-v1.json`. Their tests verify canonical normalization, frame retention, idempotence, JSON round trips and exact geometry hashes. Rendering tests additionally cover the new shape/field combinations.

The worker scheduler, bounded raster preview, vector export and lazy thumbnails remain in place. Canonical IDs are intended for new UI/library code; `RECIPE_FAMILY_IDS` includes legacy aliases solely for backwards-compatible input.
