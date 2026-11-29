export interface Framing {
  zoom: number;
  frameX: number;
  frameY: number;
}

export const INITIAL_FRAME: Framing = { zoom: 100, frameX: 0, frameY: 0 };
export const MIN_ZOOM = 25;
export const MAX_ZOOM = 300;

export function frameBounds(frame: Framing, width: number, height: number) {
  const scale = 100 / frame.zoom;
  return {
    x: width * (frame.frameX + (1 - scale) / 2),
    y: height * (frame.frameY + (1 - scale) / 2),
    width: width * scale,
    height: height * scale,
  };
}

export function svgFrame(state: Framing & { width: number; height: number }) {
  const unit = 1000 / Math.max(state.width, state.height);
  const bounds = frameBounds(state, state.width * unit, state.height * unit);
  const round = (v: number) => Number(v.toFixed(6));
  const x = round(bounds.x), y = round(bounds.y);
  return {
    outside: Math.abs(state.frameX) + 50 / state.zoom > 0.500000001 || Math.abs(state.frameY) + 50 / state.zoom > 0.500000001,
    viewBox: [x, y, round(bounds.width), round(bounds.height)].join(' '),
    paper: `M${x},${y}H${round(bounds.x + bounds.width)}V${round(bounds.y + bounds.height)}H${x}Z`,
  };
}

// Keep the source point under the cursor stationary while zooming.
export function zoomAbout(frame: Framing, requestedZoom: number, x = 0.5, y = 0.5): Framing {
  const zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(requestedZoom)));
  const delta = 100 / frame.zoom - 100 / zoom;
  return { zoom, frameX: frame.frameX + (x - 0.5) * delta, frameY: frame.frameY + (y - 0.5) * delta };
}

export function rulerTicks(start: number, extent: number, screenLength: number) {
  if (screenLength <= 0) return [];
  const minStep = 64 * extent / screenLength;
  const magnitude = 10 ** Math.floor(Math.log10(minStep));
  const major = ([1, 2, 5, 10].find(n => n * magnitude >= minStep) ?? 10) * magnitude;
  const minor = major / 5;
  const ticks = [];
  for (let i = Math.ceil(start / minor); i <= Math.floor((start + extent) / minor); i++) {
    const value = Number((i * minor).toFixed(6));
    ticks.push({ value, position: (value - start) / extent * 100, major: i % 5 === 0 });
  }
  return ticks;
}

// Paint neighboring cells from the same vector geometry. Reflections join even
// compositions with non-periodic boundaries, including masks and transparent ink.
export function continuousField(id: string, width: number, height: number, cell: string, frame: ReturnType<typeof svgFrame>) {
  const w = width * 2, h = height * 2;
  const use = `<use href="#${id}-cell"`;
  return `<defs><g id="${id}-cell">${cell}</g><pattern id="${id}-repeat" patternUnits="userSpaceOnUse" width="${w}" height="${h}">${use}/>${use} transform="translate(${w} 0) scale(-1 1)"/>${use} transform="translate(0 ${h}) scale(1 -1)"/>${use} transform="translate(${w} ${h}) scale(-1 -1)"/></pattern></defs><path data-field="" d="${frame.outside ? frame.paper : ''}" fill="url(#${id}-repeat)"/>${use} data-home="" display="${frame.outside ? 'none' : 'inline'}"/>`;
}
