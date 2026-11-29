export interface HSV { h: number; s: number; v: number }

function channels(hex: string) {
  return [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
}

export function readHSV(hex: string, previous: HSV): HSV {
  const [r, g, b] = channels(hex);
  const v = Math.max(r, g, b);
  const delta = v - Math.min(r, g, b);
  if (!delta) return { h: previous.h, s: v ? 0 : previous.s, v };
  const sector = v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta;
  return { h: (sector * 60 + 360) % 360, s: delta / v, v };
}

export function writeHSV({ h, s, v }: HSV) {
  return '#' + [5, 3, 1].map(offset => {
    const k = (offset + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0');
  }).join('').toUpperCase();
}

export function prefersDarkMatte(hex: string) {
  const [r, g, b] = channels(hex).map(c => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.26;
}
