# Rendering performance

Measured locally on 2026-11-27 with Node.js 24.21.0 and Chromium 156.0.8078.4, Linux, headless, viewport 1440×1000 @ 1×. These are measurements of this environment, not cross-device guarantees.

## Continuous canvas

Production verification at 1440×900 used a transparent crop at 25% zoom, centered beyond the source area. Across 72 wheel events the dense square raster retained its source image and all 12 live preview elements. Its median frame interval was 16.4 ms in headless Chromium. The ribbon preview retained its 108 elements and had a 16.6 ms median interval. Exported vector files painted all 16 sampled regions of both crops. Supersampled preview/export comparison gave a mean alpha difference of 0/255 for ribbons and 6.97/255 for the dense square raster.

The separate dense crop/gradient comparison used the same supersampling for both sources and measured 0.417/255 mean channel error.

Reproduce the continuous-canvas scenario with `npm run test:workspace`. Set `PTRNNS_URL` to test a published build. Layout checks also cover 3440×1440, 3440×2160 and 768×1024 viewports.

## Earlier worker baseline

The following measurements were taken before the continuous canvas and catalog consolidation.

### Stress cases

Each case uses density 64, element size 40%, chaos 100, five noise octaves, and the default square format. Each case navigates a fresh document. Input timing measures a synchronous burst of 60 input events; requestAnimationFrame coalesces these into the latest render. Worker time includes geometry, rasterization and PNG encoding. Long tasks are browser-reported UI-thread tasks of at least 50ms during startup.

| Family | Source SVG elements | Live preview elements | 60 edits, ms | Worker, ms | Startup long tasks, ms |
| --- | ---: | ---: | ---: | ---: | --- |
| radialMorph | 54,298 | 5 | 13 | 743 | None |
| squareRaster | 54,298 | 5 | 8 | 373 | 67 |
| noiseHalftone | 10 | 5 | 11 | 348 | 58 |
| noiseDither | 10 | 5 | 13 | 135 | None |
| noiseGlyphs | 11 | 5 | 13 | 193 | None |

The previous editor inserted the entire source SVG into its live DOM. For the two legacy dense cases, the count falls from 54,298 to 5 (99.99% fewer live elements). This is a DOM reduction, not a claim of equivalent CPU speedup. Historical geometry generation still costs hundreds of milliseconds; the worker keeps that cost off the UI thread. The new families already batch many motifs into a few paths.

An initial SVG-as-image implementation still caused UI-thread decoding stalls in the stress test. The final implementation rasterizes in the worker and sends a bounded PNG. The main preview bitmap is at most 2048×2048 (16 MiB of decoded RGBA pixels), independent of SVG export dimensions. During replacement, the previous and next previews can temporarily coexist. SVG data, worker geometry and browser overhead are additional memory.

## Correctness and lifecycle

- 92 pre-change legacy/structural/gradient comparisons preserved historical SVG geometry exactly.
- 70 direct raster/vector comparisons cover all 33 families, rotations, non-square formats, combined gradients and dense SVG-template branches. The 66 standard cases had worst mean channel error 0.099/255; the four dense template cases raised the overall maximum to 1.651/255.
- The dense framed preview/export comparison had mean channel error 1.187/255; 0.0008% of channels differed by more than 24. Resampling the bounded preview introduces small antialiasing differences; export remains vector.
- Rapid edits preserve the latest state. Export captures the recipe at the moment it is requested even if later edits occur.
- Pan and zoom reuse the image. The idle canvas produced zero mutations during the 350ms observation window. Hidden/resumed work retained the latest request.
- Only 5 of 33 library thumbnails had loaded at the initial observation; scrolling reveals and schedules the others. Thumbnail strings are limited to 4,000,000 UTF-16 bytes and 32 entries. Live thumbnail blob URLs are released when their elements are removed.

## Reproduction

Run the following after installing Chromium or setting PTRNNS_CHROME to an existing executable:

```sh
npm test
npm run build
npm run test:browser
npm run test:raster
npm run test:performance
```

The browser/performance suites use port 4173 and should run sequentially. Machine-readable reports and the new-family contact sheet are written to test-results/. Tests use synthetic browser conditions; they do not establish mobile battery consumption or physical-device performance. Unsupported worker/canvas environments fall back to a more expensive compatibility renderer.
