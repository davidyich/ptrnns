# Third-party notices

Runtime packages are bundled locally; the app makes no font or geometry requests to a CDN.

- **d3-delaunay**, ISC. Copyright 2018–2026 Observable, Inc.; Copyright 2021 Mapbox. [Source and license](https://github.com/d3/d3-delaunay/blob/main/LICENSE). Bundles Delaunator (ISC) and robust-predicates (Unlicense); their notices are included in the installed packages and distribution notices.
- **Medeo Mono**, SIL Open Font License 1.1. [Medeo](https://github.com/DNFDEVS/medeo-font). The variable font includes Latin and Cyrillic and is self-hosted.

Research sources in docs/RESEARCH.md informed architecture and mathematical techniques. Their application source code was not copied into PTRNNS.

- **Mediabunny** supplies the browser video encoders' container writers and readers. [Source and MPL-2.0 license](https://github.com/Vanilagy/mediabunny).
- **h264-mp4-encoder** supplies the WebAssembly H.264 fallback. [Source and MIT license](https://github.com/TrevorSundberg/h264-mp4-encoder).
- **svgpath** normalizes Bézier contours for Lottie. [Source and MIT license](https://github.com/fontello/svgpath).
- **fflate** compresses dotLottie archives. [Source and MIT license](https://github.com/101arrowz/fflate).

The build copies the actual license text from these installed dependencies to `dist/THIRD_PARTY_LICENSES.txt` using `scripts/licenses.mjs`.
