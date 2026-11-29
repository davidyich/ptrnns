---
name: PTRNNS
description: Vector pattern editor with a high-contrast terminal interface.
colors:
  bg: "#000000"
  text: "#b6b2ab"
  control: "#ffffff"
  surface: "#191919"
  accent: "#ff711c"
typography:
  display:
    fontFamily: "Medeo Mono, ui-monospace, monospace"
    fontSize: "26px"
    fontWeight: 600
  body:
    fontFamily: "Medeo Mono, ui-monospace, monospace"
    fontSize: "13px"
    fontWeight: 600
    lineHeight: 1.35
rounded:
  square: "0"
spacing:
  step: "8px"
  grid-gap: "12px"
  gutter: "8px"
  control: "36px"
  control-mobile: "44px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.square}"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
    rounded: "{rounded.square}"
  input:
    backgroundColor: "{colors.control}"
    textColor: "{colors.bg}"
    rounded: "{rounded.square}"
  selected-pattern:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.bg}"
    typography: "{typography.body}"
---

## Overview

The editor draws on the Monolith terminal references with strong typography, flat rectangular fills, and compact controls. The composition occupies the center of the workspace.

## Colors

Black anchors the canvas and editor panels. Section headings sit directly on the black workspace in muted warm-gray text. White marks editable fields and secondary actions. The interface accent marks primary actions, the selected pattern, and slider progress. It starts orange and cycles through six colors when the wordmark is activated. Keyboard focus uses text treatment, guide brightness or an icon tooltip. Focus outlines are prohibited throughout the project. Preview art and palette swatches use the composition colors.

## Typography

Controls use Medeo Mono at weight 600. The pixel wordmark and brand icon share an 18px cap height on desktop and 14px on phones. Interface labels use 13px. Ruler ticks and shortcut hints use smaller type. Numeric readouts use tabular figures.

## Layout

The desktop uses three columns for library, canvas, and parameters. History, zoom, fit and rulers share the canvas toolbar. Width, height and the ratio chooser share the first inspector row. The canvas uses the available height. Each column has an anchored top and bottom, with library and parameter content scrolling independently. The tablet library uses a single column of cards. Below 680px, the canvas, library, and parameters stack with 44px action targets.

## Shapes

Parameter rows share a 36px height (44px on mobile), 4px gaps and 8px text insets in filled controls. The XY surface spans three rows. Square edges and full-width fills distinguish the controls. Canvas rulers and registration marks retain their place around the composition.

## Components

A slider pairs a draggable track with an adjacent numerical field. Manual entries can extend beyond the track. The area before the current value uses the accent, the remaining area is white, and the label and value stay black. The drawer below the pattern explanation contains variations. Recipe actions and render statistics sit at the bottom of the inspector. The library footer contains the language switch and repository link. The background picker controls transparency. A low-contrast checkerboard uses a light or dark matte according to the ink luminance. Both XY pads use black surfaces, gray dots and guides, and a solid white square. Each axis label and both canvas dimensions support horizontal scrubbing. The color picker combines a saturation/brightness plane, hue and RGB sliders. Choice popups use the same square, offset treatment. Icon actions use rectangular, inverted tooltips.
