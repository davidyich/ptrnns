# Procedural fields and reference analysis

The eleven images supplied on 2026-11-27 are visual evidence, not source code. The mechanisms below are reconstructions. The original attachments and their watermarks are not redistributed. Existing wave, chevron, Truchet and nested-contour families already cover the geometric bands in the first collage.

| Reference | Visible structure | Implementation |
| --- | --- | --- |
| 1: geometric collage | Smooth tonal bands, pointed waves, scattered lightning and angular mazes | `noiseBands`, `lightning`; existing `waves`, `chevrons`, `truchet`, `contours` |
| 2: green square texture | Large continuous forms encoded by ordered square coverage | `noiseHalftone` with `rasterMode: dither` and square motifs, Bayer 8×8 thresholds |
| 3: purple crosses | Regular lattice with continuously varying motif sizes | `noiseHalftone` with cross motifs |
| 4: dark dot blocks | Local binary modules separated by blank grid rows/columns | `noiseHalftone` with `rasterMode: blocks`, coordinate-hashed blocks with noise modulation |
| 5: blue dots | Halftone dots turn an organic scalar field into area coverage | `noiseHalftone` |
| 6: purple dotted streaks | Anisotropic noise and a fine repeated carrier | `noiseHalftone` with halftone or dither fill and field elongation |
| 7: acid symbol map | Quantized regions choose rings, crosses, squares and dots | `noiseHalftone` with `rasterMode: glyphs` |
| 8: monochrome pixel map | Ordered dithering preserves both sparse and nearly solid regions | `noiseHalftone` with dither fill and square motifs, monochrome palette |
| 9: circuits | Sparse contacts and envelopes joined by rounded orthogonal routes | `circuitBoard`; two-color procedural interpretation |
| 10: flowing dots | Ellipse coverage opens and closes in broad noisy waves | `noiseHalftone` with wave field and ellipse motifs |
| 11: diagonal line relief | Short parallel bars encode local field values as thickness | `dashFields` with `stripeField: noise`, rotated by −32° by default |

The catalog was subsequently consolidated to 26 families; see [CATALOG_AUDIT.md](CATALOG_AUDIT.md) for the complete audit and legacy-ID migration.

## Field construction

`src/noise.ts` hashes integer lattice coordinates and interpolates them with a quintic curve. A normalized fractal sum combines one to five octaves. Two independent fields use different salts and rotated coordinates. Optional domain warping displaces the sampling coordinates before either field is read.

For samples A and B in [0,1], the second-field control t interpolates from A to a blend:

- Mix: `(1−t)A + tB`.
- Multiply: `(1−t)A + tAB`.
- Difference: `(1−t)A + t|A−B|`.
- Screen: `(1−t)A + t[1−(1−A)(1−B)]`.

Contrast remaps around 0.5, then clamps to [0,1]. At t=0, every blend produces exactly the same field. Seed, phase and focus move the field without changing the carrier lattice. No time-dependent randomness or animation is involved.

## Controls

Density and element size set the carrier spacing. The family-specific depth control determines how strongly the field changes motif coverage, bending or thickness. The second family control adjusts field elongation, block size, wave period, bar segmentation or route count. Chaos adds a fine coordinate displacement; phase moves through the field.

The **ШУМОВОЕ ПОЛЕ** disclosure contains the blend mode, noise scale, octave count, second-field amount, warp and contrast. Increasing noise scale creates smaller field features; it does not increase the number of motifs. All settings are normalized, stored in recipes and shared links, included in history and embedded in SVG metadata.

## Rendering and compatibility

New repeated motifs are batched into one filled path and, where needed, one stroked path. Raster carriers skip cells outside the rotated output clip before evaluating noise. This keeps node count independent of the number of motifs. Noise remains procedural geometry; no SVG turbulence filter or embedded bitmap is used in exports.

Historical generators are unchanged. Ninety-two legacy/structural and gradient comparisons against the pre-change engine had identical geometry. Noise settings have defaults when absent from older recipes. These defaults do not affect the historical families.

The editor uses a single worker with one pending request per consumer and priority for export and the current canvas. Superseded states are dropped. Dense previews use Path2D and OffscreenCanvas in the worker to produce a bounded PNG (at most 2048 px on its long side) inside the framing SVG. The main thread receives neither the thousands of nodes nor their path strings. The narrow rasterizer handles only engine-generated paths, groups, transforms, uses, clips and the global opacity mask; it never processes uploaded SVG. Unsupported platforms or future SVG vocabulary fall back to SVG-as-image. Pan/zoom only changes the framing attributes. The exported SVG always contains full geometry and never the preview image wrapper.

Thumbnails are observed near the viewport, generated at bounded detail and cached with both a byte and entry limit. Blob URLs are released when replaced. Closed variation drawers discard their previews. Hidden tabs terminate active worker computation and retain only current requests for resumption. Static, unchanged scenes schedule no rendering loop.

The worker removes geometry construction from the UI thread; it does not make geometry free. Path parsing, rasterization, image decoding, drawing and full-detail export still consume CPU and memory. Raster previews may soften at strong zoom; SVG export retains every vector contour. Browsers that cannot start a worker use a scheduled synchronous fallback. Device-specific limits still apply, especially at the largest manually entered density and output dimensions.

Implementation references: [Web Workers](https://developer.mozilla.org/en-US/docs/Web/API/Web_Workers_API/Using_web_workers), [SVG as an image](https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_image), [OffscreenCanvas](https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas). Local measurements and their conditions are documented in `PERFORMANCE.md`.
