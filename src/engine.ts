import { lineGenerator } from './line-generator.ts';
import { line, xy, strokeOutline } from './paths.ts';
import { DEFAULT_ANIMATION, normalizeAnimation, type AnimationSettings } from './animation-settings.ts';
import { continuousField, INITIAL_FRAME, MAX_ZOOM, MIN_ZOOM, svgFrame, type Framing } from './framing.ts';
import { Delaunay } from 'd3-delaunay';
import { NOISE_BLENDS, NOISE_DEFAULTS, NOISE_LIMITS, type NoiseSettings } from './noise.ts';
import { NOISE_GENERATORS, noiseLines } from './noise-patterns.ts';

export const FAMILY_IDS = ['ribbons', 'steps', 'waves', 'chevrons', 'diamonds', 'arcs', 'scales', 'fans', 'grid', 'contours', 'voronoi', 'truchet', 'moire', 'phyllotaxis', 'automata', 'radialMorph', 'zonedStripes', 'facetTiles', 'opticalCrescents', 'triangleModules', 'perspectiveTriangles', 'dashFields', 'noiseBands', 'noiseHalftone', 'circuitBoard', 'lightning', 'lineGenerator'] as const;
export type FamilyId = typeof FAMILY_IDS[number];

export const PATTERN_OPTIONS = {
  lineShape: ['organic', 'loops', 'spiral', 'wave', 'ribbon'],
  lineEnds: ['bleed', 'free'],
  rasterShape: ['circle', 'square', 'cross', 'diamond', 'ellipse'],
  rasterMode: ['halftone', 'dither', 'glyphs', 'blocks'],
  rasterField: ['noise', 'wave'],
  radialShape: ['rounded', 'square'],
  stripeField: ['wave', 'noise'],
} as const;
export type PatternOption = keyof typeof PATTERN_OPTIONS;
export type PatternOptions = { [K in PatternOption]: typeof PATTERN_OPTIONS[K][number] };
export const PATTERN_DEFAULTS: PatternOptions = { lineShape: 'organic', lineEnds: 'bleed', rasterShape: 'circle', rasterMode: 'halftone', rasterField: 'noise', radialShape: 'rounded', stripeField: 'wave' };
export const FAMILY_MIGRATIONS = {
  squareRaster: { family: 'radialMorph', radialShape: 'square' },
  noiseDither: { family: 'noiseHalftone', rasterMode: 'dither', rasterShape: 'square' },
  noiseCrosses: { family: 'noiseHalftone', rasterShape: 'cross' },
  noiseGlyphs: { family: 'noiseHalftone', rasterMode: 'glyphs' },
  dotMatrix: { family: 'noiseHalftone', rasterMode: 'blocks' },
  flowDots: { family: 'noiseHalftone', rasterField: 'wave', rasterShape: 'ellipse' },
  noiseLines: { family: 'dashFields', stripeField: 'noise' },
} as const;
export type LegacyFamilyId = keyof typeof FAMILY_MIGRATIONS;
export type RecipeFamilyId = FamilyId | LegacyFamilyId;
export const RECIPE_FAMILY_IDS: readonly RecipeFamilyId[] = [...FAMILY_IDS, ...Object.keys(FAMILY_MIGRATIONS) as LegacyFamilyId[]];
const canonicalFamily = (id: RecipeFamilyId): FamilyId => Object.hasOwn(FAMILY_MIGRATIONS, id) ? FAMILY_MIGRATIONS[id as LegacyFamilyId].family : id as FamilyId;

export const GRADIENT_TARGETS = ['weight', 'distortion'] as const;
export type GradientTarget = typeof GRADIENT_TARGETS[number];
export type Point = [number, number];
export interface PatternState extends Framing, NoiseSettings, PatternOptions {
  animation: AnimationSettings;
  version: 1;
  family: FamilyId;
  layoutFamily: RecipeFamilyId;
  seed: string;
  seedStyle: 'legacy' | 'varied' | 'structural';
  lineSmoothness: number;
  density: number;
  weight: number;
  distortion: number;
  rhythm: number;
  angle: number;
  phase: number;
  chaos: number;
  size: number;
  focusX: number;
  focusY: number;
  gradientEnabled: boolean;
  gradientTargets: GradientTarget[];
  gradientStrength: number;
  gradientMultiplier: number;
  gradientAngle: number;
  foreground: string;
  background: string;
  width: number;
  height: number;
  transparent: boolean;
}
export type NumericParam = keyof typeof NOISE_LIMITS | 'lineSmoothness' | 'density' | 'weight' | 'distortion' | 'rhythm' | 'angle' | 'phase' | 'chaos' | 'size' | 'gradientStrength' | 'gradientMultiplier' | 'gradientAngle' | 'focusX' | 'focusY';
export interface Family {
  id: FamilyId;
  name: string;
  code: string;
  description: string;
  formula: string;
  controls: [string, string];
  focus?: boolean;
  noise?: boolean;
  aliases?: string[];
  defaults: Partial<PatternState>;
}

export const PALETTES = [
  { name: 'Сигнал', foreground: '#D9C5F5', background: '#FF571C' },
  { name: 'Кислота', foreground: '#DFFF00', background: '#30002F' },
  { name: 'Импульс', foreground: '#FA087C', background: '#111111' },
  { name: 'Плазма', foreground: '#8B00FF', background: '#100012' },
  { name: 'Поток', foreground: '#00E6E8', background: '#300034' },
  { name: 'Изотоп', foreground: '#00EF87', background: '#1D5647' },
  { name: 'Рубин', foreground: '#E72939', background: '#870B16' },
  { name: 'Бумага', foreground: '#252821', background: '#E8EBDD' },
  ...Array.from({ length: 16 }, (_, i) => ({
    name: String(i + 9).padStart(2, '0'),
    ...randomizeColors('ptrnns/preset/' + i),
  })),
];

export const FAMILIES: Family[] = [
  { id: 'radialMorph', aliases: ['Круги и ромбы', 'Квадратный растр', 'squareRaster'], name: 'Радиальный растр', code: 'RADIAL', description: 'Круги на диагональной решётке переходят в скруглённые ромбы по мере приближения к фокусу.', formula: 'r = |p − f|; ρ = ρ(r)', controls: ['Переход формы', 'Радиус кольца'], focus: true, defaults: { density: 8, weight: 94, distortion: 100, rhythm: 5, angle: 0, phase: 0, chaos: 0, size: 100, foreground: '#B2B1A5', background: '#8B72F7' } },
  { id: 'lineGenerator', name: 'Генератор линий', code: 'LINE', aliases: ['Mini Tools'], description: 'Опорные точки задают траекторию кривой Безье. Сглаживание управляет изгибом между соседними точками.', formula: 'B(t) = (1−t)³P₀ + 3(1−t)²tC₁ + 3(1−t)t²C₂ + t³P₁', controls: ['Изгиб', 'Витки'], focus: true, defaults: { density: 55, weight: 17, distortion: 100, rhythm: 12, lineSmoothness: 85, angle: 0, phase: 62, chaos: 12, size: 92, foreground: '#FF48B3', background: '#161233' } },
  { id: 'ribbons', name: 'Ломаные ленты', code: 'RIBBON', description: 'Параллельные полосы изгибаются внутри рядов и сбрасывают сдвиг на границах. Высота рядов постепенно сжимается.', formula: 'x = i·p + A·clamp((y−yⱼ) / hⱼ, 0, 1)', controls: ['Излом', 'Ряды'], defaults: { density: 9, weight: 58, distortion: 48, rhythm: 4, angle: 0, chaos: 0, ...PALETTES[0] } },
  { id: 'steps', name: 'Сдвиг / ступени', code: 'SHIFT', description: 'Диагональные полосы с дискретным сдвигом по рядам. Толщина меняется по высоте композиции.', formula: 'x = i·p + a·y + b·⌊y / h⌋', controls: ['Сдвиг', 'Ступени'], defaults: { density: 7, weight: 66, distortion: 58, rhythm: 5, angle: 0, chaos: 0, ...PALETTES[2] } },
  { id: 'waves', name: 'Острые волны', code: 'WAVE', description: 'Синусоидальное смещение и переменная ширина создают длинные заострённые ленты.', formula: 'x = i·p + A·sin(ωy + φ)', controls: ['Амплитуда', 'Частота'], defaults: { density: 8, weight: 72, distortion: 52, rhythm: 2, angle: 72, chaos: 24, ...PALETTES[3] } },
  { id: 'chevrons', name: 'Шевроны', code: 'ZIGZAG', description: 'Треугольная волна повторяется по двум осям. Фаза и частота задают угол и ритм зигзагов.', formula: 'y = j·p + A·tri(ωx + φ)', controls: ['Глубина', 'Частота'], defaults: { density: 14, weight: 50, distortion: 70, rhythm: 5, angle: -16, chaos: 0, foreground: '#F51BEA', background: '#300032' } },
  { id: 'diamonds', name: 'Ромбы / решётка', code: 'DIAMOND', description: 'Две зеркальные треугольные волны образуют ромбы, вложенные в полосатую сетку.', formula: '|x / a| + |y / b| = r', controls: ['Пропорции', 'Вложенность'], defaults: { density: 6, weight: 48, distortion: 52, rhythm: 3, angle: 0, chaos: 0, foreground: '#829DCF', background: '#215746' } },
  { id: 'arcs', name: 'Орбитальный сдвиг', code: 'ORBIT', description: 'Полосы изгибаются по радиусу; дискретный угловой сдвиг разрезает их на смещённые сегменты.', formula: 'r = i·p + A·⌊θ·k⌋', controls: ['Кривизна', 'Сегменты'], defaults: { density: 11, weight: 54, distortion: 65, rhythm: 4, angle: -35, chaos: 12, foreground: '#FF0088', background: '#350033' } },
  { id: 'scales', name: 'Чешуя', code: 'SCALE', description: 'Смещённые ряды дуг Безье образуют повторяющиеся серпы. Изменение кривизны раскрывает ячейки.', formula: 'B(t) = (1−t)²P₀ + 2t(1−t)P₁ + t²P₂', controls: ['Кривизна', 'Сжатие'], defaults: { density: 13, weight: 26, distortion: 55, rhythm: 5, angle: 0, chaos: 0, foreground: '#F7F4EF', background: '#8C04D9' } },
  { id: 'fans', name: 'Веер', code: 'FAN', description: 'Зеркальные кривые сходятся в общий центр и расходятся к краям. Повторение создаёт оптическую волну.', formula: 'x = i·p + A·|y|ᵏ', controls: ['Раскрытие', 'Фокус'], defaults: { density: 8, weight: 48, distortion: 84, rhythm: 4, angle: 0, chaos: 0, foreground: '#F8F8EB', background: '#00DDE8' } },
  { id: 'grid', name: 'Искажённая сетка', code: 'WARP', description: 'Ортогональные линии проходят через общее поле смещения. Возникает эффект натянутой поверхности.', formula: '(x′, y′) = (x, y) + A·sin(ω·(y, x))', controls: ['Деформация', 'Частота'], defaults: { density: 22, weight: 26, distortion: 60, rhythm: 3, angle: -32, chaos: 10, foreground: '#7879EB', background: '#350032' } },
  { id: 'contours', name: 'Вложенные контуры', code: 'CONTOUR', description: 'Масштабированные многоугольники с общими центрами образуют угловой лабиринт. Маски разделяют соседние поля.', formula: 'Pᵢ(r) = C + r·(cos θᵢ, sin θᵢ)', controls: ['Асимметрия', 'Стороны'], defaults: { density: 13, weight: 52, distortion: 32, rhythm: 6, angle: 14, chaos: 26, ...PALETTES[6] } },
  { id: 'voronoi', name: 'Органические ячейки', code: 'CELL', description: 'Диаграмма Вороного делит плоскость по ближайшим точкам. Отступ и квадратичные кривые скругляют каждую ячейку.', formula: 'Vᵢ = {x : ‖x−pᵢ‖ ≤ ‖x−pⱼ‖}', controls: ['Скругление', 'Релаксация'], defaults: { density: 5, weight: 87, distortion: 65, rhythm: 2, angle: 0, chaos: 76, foreground: '#C765F6', background: '#400023' } },
  { id: 'truchet', name: 'Угловой лабиринт', code: 'TRUCHET', description: 'Квадратные плитки с вложенными углами поворачиваются по seed. Соседние плитки формируют непрерывные маршруты.', formula: 'Tᵢⱼ = R(π/2 · random(seed)) · T', controls: ['Изгиб', 'Вложенность'], defaults: { density: 5, weight: 50, distortion: 0, rhythm: 3, angle: 18, chaos: 62, ...PALETTES[6] } },
  { id: 'moire', name: 'Круговое муаре', code: 'MOIRÉ', description: 'Два поля концентрических колец пересекаются и создают крупные полосы интерференции.', formula: '|(x, y) ± (a, 0)| = k·p + φ', controls: ['Разнос центров', 'Разница шага'], defaults: { density: 24, weight: 24, distortion: 46, rhythm: 2, angle: -28, chaos: 14, ...PALETTES[4] } },
  { id: 'phyllotaxis', name: 'Филлотаксис', code: 'PHYLLO', description: 'Эллипсы расходятся от центра с почти золотым углом между соседями. Из точек складываются встречные спирали.', formula: 'rₖ = c·√k, θₖ = k·α + φ', controls: ['Угол расхождения', 'Вытянутость'], defaults: { density: 18, weight: 70, distortion: 50, rhythm: 6, angle: 0, chaos: 12, ...PALETTES[1] } },
  { id: 'automata', name: 'Клеточный автомат', code: 'AUTOMATA', description: 'Каждый ряд вырастает из предыдущего. Три соседние клетки определяют, будет ли следующая клетка заполнена.', formula: 'a′ᵢ = (rule ≫ (4aᵢ₋₁ + 2aᵢ + aᵢ₊₁)) & 1', controls: ['Правило', 'Длина цикла'], defaults: { density: 17, weight: 80, distortion: 4, rhythm: 5, angle: 0, chaos: 10, ...PALETTES[7] } },
  { id: 'zonedStripes', name: 'Зональные полосы', code: 'ZONES', description: 'Параллельные полосы смещаются на границах зон. Изгиб границ собирает полосы в крупные складки.', formula: 'y′ = y + A·Σⱼ (−1)ʲ tanh((x − seamⱼ(y))/w)', controls: ['Смещение', 'Зоны'], focus: true, defaults: { density: 16, weight: 62, distortion: 60, rhythm: 4, angle: 0, chaos: 0, focusX: 0, focusY: 0, foreground: '#302782', background: '#E3E5E8' } },
  { id: 'facetTiles', name: 'Гранёные плитки', code: 'FACET', description: 'Решётка усечённых параллелограммов. Высота граней постепенно меняется от ряда к ряду.', formula: 'Pᵢⱼ = (ip, jh) + facet(w, h, shearⱼ)', controls: ['Скос', 'Высота плитки'], defaults: { density: 5, weight: 66, distortion: 68, rhythm: 6, angle: 0, chaos: 0, foreground: '#265438', background: '#F1EBD6' } },
  { id: 'opticalCrescents', name: 'Оптические серпы', code: 'CRESCENT', description: 'Две дуги с общими концами образуют серпы. Их толщина и направление чередуются группами.', formula: 'P(t) = B(P₀, C₁, P₁) − B(P₀, C₂, P₁)', controls: ['Кривизна', 'Период чередования'], defaults: { density: 27, weight: 49, distortion: 65, rhythm: 6, angle: 0, chaos: 0, foreground: '#101914', background: '#E2E4E1' } },
  { id: 'triangleModules', name: 'Треугольные модули', code: 'MODULE', description: 'Прямоугольные треугольники занимают часть клетки либо стыкуются сторонами в сплошную мозаику.', formula: 'Tᵢⱼ = R(qπ/2)·((0,0),(a,0),(0,a))', controls: ['Заполнение', 'Масштаб групп'], defaults: { density: 11, weight: 88, distortion: 81, rhythm: 3, angle: 0, chaos: 68, foreground: '#F3F5FF', background: '#063CE2' } },
  { id: 'perspectiveTriangles', name: 'Треугольники в перспективе', code: 'PROJECT', description: 'Сетка треугольников закручивается вокруг фокуса. Модули сжимаются по мере удаления от центра.', formula: 'P′ = C + R(β)·(P − C) / (1 + k·d)', controls: ['Деформация', 'Закрутка'], focus: true, defaults: { density: 7, weight: 55, distortion: 64, rhythm: 4, angle: 0, chaos: 0, focusX: -34, focusY: 8, foreground: '#F3F5FF', background: '#063CE2' } },
  { id: 'dashFields', aliases: ['Шумовые штрихи', 'noiseLines', 'SCANLINES'], name: 'Штриховые поля', code: 'DASH', description: 'Вертикальные штрихи меняют ширину волной. Их включение и сдвиг по строкам задаёт seed.', formula: 'wᵢⱼ = p·a·(1 + A·sin(ωx + φⱼ))', controls: ['Разница толщин', 'Высота штриха'], defaults: { density: 26, weight: 45, distortion: 60, rhythm: 8, angle: 0, chaos: 20, foreground: '#F3F5FF', background: '#063CE2' } },
  { id: 'noiseBands', name: 'Шумовые ленты', code: 'LIQUID', description: 'Плавные полосы проходят через два наложенных шумовых поля. Деформация искривляет течение, смешивание меняет крупные формы.', formula: 'y = j·p + A·fBm(x, y + warp)', controls: ['Изгиб', 'Ритм поля'], focus: true, noise: true, defaults: { ...NOISE_DEFAULTS, noiseScale: 2, noiseDetail: 2, noiseMix: 35, density: 7, weight: 65, distortion: 70, rhythm: 4, angle: 0, phase: 0, chaos: 0, size: 100, foreground: '#FF4C50', background: '#F43539' } },
  { id: 'noiseHalftone', aliases: ['Шумовой растр', 'Поле крестов', 'Точечные потоки', 'Шумовой дизеринг', 'Символьное поле', 'Точечные блоки', 'noiseCrosses', 'flowDots', 'noiseDither', 'noiseGlyphs', 'dotMatrix'], name: 'Растровое поле', code: 'HALFTONE', description: 'Одна решётка передаёт шум или поток размером мотивов, дизерингом, символами или блоками. Форму элемента можно менять независимо от поля.', formula: 'r = p·√N(x, y)', controls: ['Глубина растра', 'Вытянутость поля'], focus: true, noise: true, defaults: { ...NOISE_DEFAULTS, density: 32, weight: 94, distortion: 100, rhythm: 4, angle: 0, phase: 0, chaos: 0, size: 100, foreground: '#36AEE7', background: '#FFFFFF' } },
  { id: 'circuitBoard', name: 'Сигнальные цепи', code: 'CIRCUIT', description: 'Кластеры квадратных контактов проявляются из шума; скруглённые трассы и стрелки связывают поле.', formula: 'contacts = threshold(N); routes = seeded turns', controls: ['Плотность контактов', 'Маршруты'], focus: true, noise: true, defaults: { ...NOISE_DEFAULTS, density: 24, weight: 72, distortion: 80, rhythm: 7, angle: 0, phase: 0, chaos: 0, size: 100, foreground: '#68D7DA', background: '#030B0D' } },
  { id: 'lightning', name: 'Россыпь молний', code: 'BOLTS', description: 'Заострённые ломаные поворачиваются по seed. Шумовое поле меняет их размер и распределяет акценты.', formula: 'boltᵢⱼ = R(hash(i,j)) · P', controls: ['Излом', 'Ритм поля'], focus: true, noise: true, defaults: { ...NOISE_DEFAULTS, density: 7, weight: 85, distortion: 90, rhythm: 4, angle: 0, phase: 0, chaos: 0, size: 100, foreground: '#C69BEF', background: '#461172' } },
];


// Historical presets are import/API aliases, never separate library cards.
const LEGACY_DEFAULTS: Record<LegacyFamilyId, Partial<PatternState>> = {
  "squareRaster": {
    "density": 32,
    "weight": 94,
    "distortion": 86,
    "rhythm": 7,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#B2B1A5",
    "background": "#8B72F7"
  },
  "noiseDither": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 32,
    "weight": 55,
    "distortion": 90,
    "rhythm": 4,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#C6FF00",
    "background": "#397F00"
  },
  "noiseCrosses": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 32,
    "weight": 88,
    "distortion": 100,
    "rhythm": 6,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#A064D7",
    "background": "#070912"
  },
  "noiseGlyphs": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 25,
    "weight": 82,
    "distortion": 85,
    "rhythm": 5,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#C8FF00",
    "background": "#080A00"
  },
  "dotMatrix": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 18,
    "weight": 92,
    "distortion": 45,
    "rhythm": 5,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#4B5050",
    "background": "#080A0B"
  },
  "flowDots": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 30,
    "weight": 98,
    "distortion": 80,
    "rhythm": 5,
    "angle": 0,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#C5FF00",
    "background": "#050800"
  },
  "noiseLines": {
    "noiseScale": 3,
    "noiseDetail": 3,
    "noiseMix": 45,
    "noiseWarp": 35,
    "noiseContrast": 65,
    "noiseBlend": "mix",
    "density": 32,
    "weight": 96,
    "distortion": 100,
    "rhythm": 8,
    "angle": -32,
    "phase": 0,
    "chaos": 0,
    "size": 100,
    "foreground": "#B8BAB7",
    "background": "#070908"
  }
};

export const DEFAULT_STATE: PatternState = {
  animation: DEFAULT_ANIMATION,
  ...INITIAL_FRAME, ...NOISE_DEFAULTS, ...PATTERN_DEFAULTS, lineSmoothness: 68, layoutFamily: 'ribbons', version: 1, family: 'ribbons', seed: '1480', seedStyle: 'structural', density: 9, weight: 58, distortion: 48,
  rhythm: 4, angle: 0, phase: 15, chaos: 0, foreground: '#D9C5F5', background: '#FF571C',
  size: 100, focusX: 0, focusY: 0, gradientEnabled: false, gradientTargets: ['weight'], gradientMultiplier: 1, gradientStrength: 50, gradientAngle: -90,
  width: 1200, height: 1200, transparent: false,
};

export const LIMITS = {
  ...NOISE_LIMITS, lineSmoothness: [0, 100],
  density: [3, 32], weight: [8, 94], distortion: [0, 100], rhythm: [1, 12],
  angle: [-180, 180], phase: [0, 100], chaos: [0, 100], size: [50, 150], focusX: [-100, 100], focusY: [-100, 100],
  gradientMultiplier: [0, 4], gradientStrength: [-100, 100], gradientAngle: [-180, 180], width: [64, 16000], height: [64, 16000],
} as const;

// The tracks cover everyday values. Numeric fields and recipes use the wider domains.
export const VALUE_LIMITS = {
  ...LIMITS,
  density: [1, 64], weight: [0, 200], distortion: [0, 200], rhythm: [1, 24],
  angle: [-1440, 1440], phase: [-300, 400], chaos: [0, 150], size: [40, 400],
  gradientAngle: [-1440, 1440], gradientMultiplier: [0, 16],
} as const;

const countedRhythms = new Set<FamilyId>(['ribbons', 'steps', 'diamonds', 'arcs', 'contours', 'voronoi', 'truchet', 'automata']);
export function isCountParameter(family: FamilyId, key: string) {
  return key === 'density' && family === 'lineGenerator' || key === 'rhythm' && countedRhythms.has(family);
}

export function normalizeState(input: unknown, renderSample = false): PatternState {
  const obj = input && typeof input === 'object' ? input as Record<string, unknown> : {};
  const state = { ...DEFAULT_STATE, animation: normalizeAnimation(obj.animation, VALUE_LIMITS) };
  for (const key of Object.keys(VALUE_LIMITS) as (keyof typeof VALUE_LIMITS)[]) {
    const value = obj[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      const [min, max] = VALUE_LIMITS[key];
      const bounded = Math.min(max, Math.max(min, value));
      const continuous = renderSample && key !== 'width' && key !== 'height';
      state[key] = continuous ? bounded : key === 'gradientMultiplier' ? Math.round(bounded * 100) / 100 : Math.round(bounded);
    }
  }
  const sourceFamily = RECIPE_FAMILY_IDS.includes(obj.family as RecipeFamilyId) ? obj.family as RecipeFamilyId : DEFAULT_STATE.family;
  state.family = canonicalFamily(sourceFamily);
  if (state.family === 'lineGenerator') state.density = Math.max(2, Math.round(state.density));
  if (isCountParameter(state.family, 'rhythm')) state.rhythm = Math.round(state.rhythm);
  if (Object.hasOwn(FAMILY_MIGRATIONS, sourceFamily)) Object.assign(state, FAMILY_MIGRATIONS[sourceFamily as LegacyFamilyId]);
  for (const key of Object.keys(PATTERN_OPTIONS) as PatternOption[]) {
    if ((PATTERN_OPTIONS[key] as readonly unknown[]).includes(obj[key])) Object.assign(state, { [key]: obj[key] });
  }
  const layoutFamily = obj.layoutFamily as RecipeFamilyId;
  // Keep the historical seeded lattice while motif/method controls change independently.
  state.layoutFamily = RECIPE_FAMILY_IDS.includes(layoutFamily) && canonicalFamily(layoutFamily) === state.family ? layoutFamily : sourceFamily;
  if (typeof obj.seed === 'string' && obj.seed.trim()) state.seed = obj.seed.slice(0, 64);
  state.seedStyle = obj.seedStyle === 'structural' || obj.seedStyle === 'varied' ? obj.seedStyle : 'legacy';
  if (typeof obj.zoom === 'number' && Number.isFinite(obj.zoom)) state.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(obj.zoom)));
  for (const key of ['frameX', 'frameY'] as const) {
    if (typeof obj[key] === 'number' && Number.isFinite(obj[key])) state[key] = Math.max(-10000, Math.min(10000, obj[key]));
  }
  for (const key of ['foreground', 'background'] as const) {
    if (typeof obj[key] === 'string' && /^#[0-9a-f]{6}$/i.test(obj[key])) state[key] = obj[key].toUpperCase();
  }
  if (NOISE_BLENDS.includes(obj.noiseBlend as NoiseSettings['noiseBlend'])) state.noiseBlend = obj.noiseBlend as NoiseSettings['noiseBlend'];
  state.transparent = obj.transparent === true;
  state.gradientEnabled = obj.gradientEnabled === true;
  const targets = obj.gradientTargets;
  state.gradientTargets = Array.isArray(targets)
    ? GRADIENT_TARGETS.filter(target => targets.includes(target))
    : [...DEFAULT_STATE.gradientTargets];
  if (!state.gradientTargets.length) {
    state.gradientTargets = ['weight'];
    state.gradientEnabled = false;
  }
  return state;
}

export function selectFamily(state: PatternState, family: RecipeFamilyId): PatternState {
  const legacy = Object.hasOwn(FAMILY_MIGRATIONS, family);
  const defaults = legacy ? LEGACY_DEFAULTS[family as LegacyFamilyId] : FAMILIES.find(item => item.id === family)!.defaults;
  const mode = legacy ? FAMILY_MIGRATIONS[family as LegacyFamilyId] : {};
  return normalizeState({ ...state, ...PATTERN_DEFAULTS, focusX: 0, focusY: 0, ...defaults, ...mode, family, layoutFamily: family });
}

export function familyForState(state: PatternState): Family {
  const family = FAMILIES.find(item => item.id === state.family)!;
  if (state.family === 'noiseHalftone') {
    const controls: [string, string] = state.rasterMode === 'blocks' ? ['Глубина проявления', 'Размер блока']
      : state.rasterMode === 'glyphs' ? ['Разделение зон', 'Вытянутость поля']
      : state.rasterMode === 'dither' ? ['Контраст растра', 'Вытянутость поля']
      : state.rasterField === 'wave' ? ['Изгиб потока', 'Период волны'] : ['Глубина растра', 'Вытянутость поля'];
    return { ...family, controls };
  }
  if (state.family === 'radialMorph' && state.radialShape === 'square') return { ...family, controls: ['Глубина сжатия', 'Радиус кольца'] };
  if (state.family === 'dashFields' && state.stripeField === 'noise') return { ...family, controls: ['Глубина толщины', 'Сегменты'], noise: true, focus: true };
  return family;
}

export function randomFromSeed(seed: string): () => number {
  // FNV-1a followed by a Mulberry32 stream; each render owns its random state.
  let value = 2166136261;
  for (let i = 0; i < seed.length; i++) value = Math.imul(value ^ seed.charCodeAt(i), 16777619);
  return () => {
    value = (value + 0x6D2B79F5) | 0;
    let t = Math.imul(value ^ value >>> 15, 1 | value);
    t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function makeVariation(state: PatternState, seed: string): PatternState {
  const rand = randomFromSeed(seed);
  return normalizeState({ ...state, seed, seedStyle: 'structural', density: 5 + Math.floor(rand() * 18), weight: 24 + Math.floor(rand() * 52),
    distortion: 20 + Math.floor(rand() * 70), rhythm: 2 + Math.floor(rand() * 7),
    phase: Math.floor(rand() * 100), chaos: Math.floor(rand() * 45), angle: Math.round((rand() - 0.5) * 90) });
}

export function randomizeParameters(state: PatternState, seed: string): PatternState {
  const rand = randomFromSeed(seed + '/parameters');
  const number = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
  return normalizeState({
    ...state, seed, seedStyle: 'structural',
    density: number(5, 24), weight: number(20, 85), distortion: number(0, 100), rhythm: number(2, 9),
    angle: number(-180, 180), phase: number(0, 100), chaos: number(0, 90), size: number(70, 150),
    gradientAngle: number(-180, 180), gradientStrength: number(-100, 100),
  });
}

export function randomizeColors(seed: string): Pick<PatternState, 'foreground' | 'background'> {
  const rand = randomFromSeed(seed + '/colors');
  const hue = rand();
  // Hue separation and tone ranges cover pastel, neon, tonal, neutral and dark pairs.
  const schemes = [
    [0.50, 0.88, 0.88, 0.43, 0.74], [0.33, 0.82, 0.65, 0.30, 0.77],
    [0.08, 0.88, 0.84, 0.35, 0.74], [0.03, 0.45, 0.68, 0.18, 0.76],
    [0.45, 0.78, 0.18, 0.46, 0.91], [0.60, 0.30, 0.95, 0.12, 0.59],
    [0.35, 0.43, 0.58, 0.62, 0.87], [0.13, 0.09, 0.05, 0.24, 0.81],
  ];
  const [offset, satA, satB, toneA, toneB] = schemes[Math.floor(rand() * schemes.length)];
  const toHex = (h: number, saturation: number, lightness: number) => {
    const amplitude = saturation * Math.min(lightness, 1 - lightness);
    const channels = [0, 8, 4].map(offset => {
      const k = (offset + h * 12) % 12;
      const channel = lightness - amplitude * Math.max(-1, Math.min(k - 3, 9 - k, 1));
      return Math.round(channel * 255).toString(16).padStart(2, '0');
    });
    return '#' + channels.join('').toUpperCase();
  };
  const first = toHex(hue, satA, toneA + (rand() - 0.5) * 0.10);
  const second = toHex((hue + offset + rand() * 0.08) % 1, satB, toneB + (rand() - 0.5) * 0.10);
  return rand() < 0.5 ? { foreground: first, background: second } : { foreground: second, background: first };
}

export function escapeXml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
}

const n = (value: number) => Number(value.toFixed(3));
const filled = (d: string, color: string) => `<path d="${d}" fill="${color}"/>`;
const stroked = (d: string, color: string, width: number) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linejoin="miter"/>`;

export interface Geometry {
  fullRotation?: boolean;
  s: PatternState;
  focus: Point;
  r: number;
  bounds: Point;
  p: number;
  phase: number;
  rand: () => number;
  weightGradient: boolean;
  weightAt: (x: number, y: number) => number;
  distortionAt: (x: number, y: number) => number;
  maxDistortion: number;
  id: string;
}
export type Generator = (ctx: Geometry) => string;

function variableStroke(points: Point[], widthAt: (x: number, y: number) => number, color: string, closed = false): string {
  return filled(strokeOutline(points, widthAt, closed ? 'closed' : 'butt'), color);
}

const ribbons: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const rows = s.rhythm + 2;
  for (let row = 0; row < rows; row++) {
    const y = -r + Math.pow(row / rows, 0.72) * r * 2;
    const bottom = -r + Math.pow((row + 1) / rows, 0.72) * r * 2;
    const h = bottom - y;
    for (let i = -Math.ceil(r / p) - 3; i <= Math.ceil(r / p) + 3; i++) {
      const x = i * p + phase * p + (rand() - 0.5) * p * s.chaos / 100;
      const bend = p * distortionAt(x, y + h / 2) / 100;
      const topWidth = p * weightAt(x, y) / 100;
      const bottomWidth = p * weightAt(x + bend, bottom) / 100;
      out.push(filled(line([[x, y], [x + topWidth, y], [x + bottomWidth + bend, y + h * 0.68], [x + bottomWidth + bend, bottom + 0.02], [x + bend, bottom + 0.02], [x, y + h * 0.32]], true), s.foreground));
    }
  }
  return out.join('');
};

const steps: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const count = s.rhythm;
  const h = 2 * r / count;
  for (let row = 0; row < count; row++) {
    const y = -r + row * h;
    for (let col = -Math.ceil(2 * r / p) - 2; col < Math.ceil(2 * r / p) + 2; col++) {
      const distortion = distortionAt(col * p, y + h / 2);
      const shift = row * p * (0.5 + distortion / 250);
      const slope = -h * (0.6 + distortion / 200);
      const x = col * p + shift + phase * p + (rand() - 0.5) * p * s.chaos / 100;
      const topWidth = p * weightAt(x, y) / 100 * (1.25 - row / count * 0.75);
      const bottomWidth = p * weightAt(x + slope, y + h) / 100 * (1.25 - row / count * 0.75);
      out.push(filled(line([[x, y], [x + topWidth, y], [x + bottomWidth + slope, y + h + 0.02], [x + slope, y + h + 0.02]], true), s.foreground));
    }
  }
  return out.join('');
};

const waves: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const samples = 100;
  for (let i = -Math.ceil(r / p) - 5; i < Math.ceil(r / p) + 5; i++) {
    const left: Point[] = [], right: Point[] = [];
    const offset = phase * Math.PI * 2 + (rand() - 0.5) * s.chaos / 60;
    for (let j = 0; j <= samples; j++) {
      const y = -r + j / samples * r * 2;
      const t = y / 1000 * Math.PI * s.rhythm + offset;
      const x = i * p + Math.sin(t) * p * distortionAt(i * p, y) / 160;
      const width = p * weightAt(x, y) / 100 * (0.01 + 0.99 * Math.pow((Math.cos(t + i * 0.3) + 1) / 2, 1.5));
      left.push([x, y]); right.push([x + width, y]);
    }
    out.push(filled(line([...left, ...right.reverse()], true), s.foreground));
  }
  return out.join('');
};

const chevrons: Generator = ({ s, r, p, phase, rand, weightGradient, weightAt, distortionAt }) => {
  const out: string[] = [];
  const step = 1000 / s.rhythm / 2;
  for (let i = -Math.ceil(r / p) - 4; i < Math.ceil(r / p) + 4; i++) {
    const points: Point[] = [];
    const jitter = (rand() - 0.5) * p * s.chaos / 100;
    for (let j = -Math.ceil(r / step) - 2; j <= Math.ceil(r / step) + 2; j++) {
      points.push([j * step + phase * step * 2, i * p + (j % 2 === 0 ? -1 : 1) * step * distortionAt(j * step + phase * step * 2, i * p) / 140 + jitter]);
    }
    out.push(weightGradient
      ? variableStroke(points, (x, y) => p * weightAt(x, y) / 100 * 0.65, s.foreground)
      : stroked(line(points), s.foreground, p * s.weight / 100 * 0.65));
  }
  return out.join('');
};

const diamonds: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt, id }) => {
  const out: string[] = [];
  const w = p * 2;
  const h = w * (0.35 + s.distortion / 100);
  const useTemplate = (s.density > 32 || s.rhythm > 12 || s.size < 50) && 4 * r * r / (w * h) * s.rhythm > 25000;
  if (useTemplate) {
    const rings = Array.from({ length: s.rhythm }, (_, k) => {
      const half = w / 2 * (1 - k / s.rhythm);
      return line([[-half, 0], [0, -half], [half, 0], [0, half]], true);
    });
    out.push(`<defs><path id="${id}-rings" fill="none" stroke="${s.foreground}" d="${rings.join('')}"/></defs>`);
  }
  for (let row = -Math.ceil(r / h) - 1; row <= Math.ceil(r / h) + 1; row++) {
    for (let col = -Math.ceil(r / w) - 1; col <= Math.ceil(r / w) + 1; col++) {
      const cx = col * w + phase * w;
      const cy = row * h + (rand() - 0.5) * h * s.chaos / 200;
      const height = w * (0.35 + distortionAt(cx, cy) / 100);
      if (useTemplate) {
        const aspect = height / w;
        // Scaling the square also scales the normal of each diagonal.
        const correction = Math.hypot(1, aspect) / (Math.SQRT2 * aspect);
        const stroke = Math.min(w, h) / s.rhythm * weightAt(cx, cy) / 240 * correction;
        out.push(`<use href="#${id}-rings" transform="translate(${n(cx)} ${n(cy)}) scale(1 ${aspect})" stroke-width="${n(stroke)}"/>`);
        continue;
      }
      for (let k = 0; k < s.rhythm; k++) {
        const scale = 1 - k / s.rhythm;
        out.push(stroked(line([[cx - w / 2 * scale, cy], [cx, cy - height / 2 * scale], [cx + w / 2 * scale, cy], [cx, cy + height / 2 * scale]], true), s.foreground, Math.min(w, h) / s.rhythm * weightAt(cx, cy) / 240));
      }
    }
  }
  return out.join('');
};

const arcs: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const cx = -r * (1.1 + (100 - s.distortion) / 80), cy = -r * 0.8;
  const segments = s.rhythm * 3;
  const maxRadius = Math.hypot(2 * r - cx, 2 * r - cy);
  for (let i = 1; i < maxRadius / p; i++) {
    const jitter = (rand() - 0.5) * s.chaos / 100 * p;
    for (let k = 0; k < segments; k++) {
      const a0 = k / segments * Math.PI / 2, a1 = (k + 1) / segments * Math.PI / 2 + 0.0001;
      const midAngle = (a0 + a1) / 2;
      const distortion = distortionAt(cx + i * p * Math.cos(midAngle), cy + i * p * Math.sin(midAngle));
      const radius = i * p + k * p * distortion / 220 + phase * p + jitter;
      const inner: Point[] = [], outer: Point[] = [];
      for (let j = 0; j <= 8; j++) {
        const a = a0 + (a1 - a0) * j / 8;
        const width = p * weightAt(cx + radius * Math.cos(a), cy + radius * Math.sin(a)) / 100;
        inner.push([cx + radius * Math.cos(a), cy + radius * Math.sin(a)]);
        outer.push([cx + (radius + width) * Math.cos(a), cy + (radius + width) * Math.sin(a)]);
      }
      out.push(filled(line([...inner, ...outer.reverse()], true), s.foreground));
    }
  }
  return out.join('');
};

const scales: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const h = p * (0.35 + s.rhythm / 10);
  for (let row = -Math.ceil(r / h) - 1; row <= Math.ceil(r / h) + 1; row++) {
    for (let col = -Math.ceil(r / p) - 2; col <= Math.ceil(r / p) + 2; col++) {
      const x = col * p + (row % 2) * p / 2 + phase * p;
      const y = row * h;
      const bend = p * (0.15 + distortionAt(x + p / 2, y + h / 2) / 100 * 0.65) + (rand() - 0.5) * p * s.chaos / 200;
      const thickness = p * weightAt(x + p / 2, y + h / 2) / 100 * 0.7;
      out.push(filled(`M${n(x)},${n(y)}Q${n(x + bend)},${n(y + h)} ${n(x + p)},${n(y + h)}L${n(x + p - thickness)},${n(y + h)}Q${n(x + bend - thickness)},${n(y + h)} ${n(x - thickness)},${n(y)}Z`, s.foreground));
    }
  }
  return out.join('');
};

const fans: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const center = (phase - 0.5) * r;
  for (let i = -Math.ceil(r / p) - 5; i < Math.ceil(r / p) + 5; i++) {
    const left: Point[] = [], right: Point[] = [];
    const jitter = (rand() - 0.5) * p * s.chaos / 100;
    for (let j = 0; j <= 80; j++) {
      const y = -r + j / 80 * r * 2;
      const bow = Math.pow(Math.abs(y - center) / r, 0.4 + s.rhythm / 3) * p * distortionAt(i * p, y) / 40;
      const x = i * p + bow + jitter;
      left.push([x, y]); right.push([x + p * weightAt(x, y) / 100, y]);
    }
    out.push(filled(line([...left, ...right.reverse()], true), s.foreground));
  }
  return out.join('');
};

const grid: Generator = ({ s, r, p, phase, rand, weightGradient, weightAt, distortionAt, maxDistortion }) => {
  const out: string[] = [];
  const amp = maxDistortion * 1.5;
  const warp = (x: number, y: number): Point => {
    const local = distortionAt(x, y) * 1.5;
    return [x + local * Math.sin(y / 1000 * s.rhythm * Math.PI + phase * 6.28), y + local * Math.sin(x / 1000 * s.rhythm * Math.PI + phase * 6.28)];
  };
  for (let i = -Math.ceil((r + amp) / p) - 1; i <= Math.ceil((r + amp) / p) + 1; i++) {
    const a: Point[] = [], b: Point[] = [];
    const position = i * p + (rand() - 0.5) * p * s.chaos / 100;
    for (let j = 0; j <= 100; j++) {
      const t = -r - amp + j / 100 * (r + amp) * 2;
      a.push(warp(position, t)); b.push(warp(t, position));
    }
    for (const points of [a, b]) {
      out.push(weightGradient
        ? variableStroke(points, (x, y) => p * weightAt(x, y) / 200, s.foreground)
        : stroked(line(points), s.foreground, p * s.weight / 200));
    }
  }
  return out.join('');
};

const contours: Generator = ({ s, r, p, phase, rand, id, weightGradient, weightAt, distortionAt }) => {
  const out: string[] = [];
  const sides = Math.max(3, s.rhythm);
  for (let field = 0; field < 3; field++) {
    const left = -r + field * r * 2 / 3;
    const cx = left + r / 3 + (rand() - 0.5) * r * s.chaos / 150;
    const cy = (rand() - 0.5) * r;
    const clip = `${id}-field-${field}`;
    out.push(`<defs><clipPath id="${clip}"><path d="${line([[left, -r], [left + 2 * r / 3, -r], [left + 2 * r / 3, r], [left, r]], true)}"/></clipPath></defs><g clip-path="url(#${clip})">`);
    const offsets = Array.from({ length: sides }, () => rand() - 0.5);
    for (let k = 1; k < r * 4 / p; k++) {
      const points: Point[] = [];
      for (let side = 0; side < sides; side++) {
        const a = side / sides * Math.PI * 2 + phase * Math.PI * 2;
        const base = (k + 0.5) * p;
        const distortion = distortionAt(cx + Math.cos(a) * base, cy + Math.sin(a) * base);
        const radius = base * (1 + offsets[side] * distortion / 160);
        points.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
      }
      out.push(weightGradient
        ? variableStroke(points, (x, y) => p * weightAt(x, y) / 100, s.foreground, true)
        : stroked(line(points, true), s.foreground, p * s.weight / 100));
    }
    out.push('</g>');
  }
  return out.join('');
};

function roundedPolygon(points: Point[], rounding: number): string {
  const cut = (a: Point, b: Point): Point => [a[0] + (b[0] - a[0]) * rounding, a[1] + (b[1] - a[1]) * rounding];
  return points.map((point, i) => {
    const before = cut(point, points[(i - 1 + points.length) % points.length]);
    const after = cut(point, points[(i + 1) % points.length]);
    return `${i ? 'L' : 'M'}${xy(before)}Q${xy(point)} ${xy(after)}`;
  }).join('') + 'Z';
}

const voronoi: Generator = ({ s, r, phase, rand, weightAt, distortionAt }) => {
  const count = Math.max(6, Math.round(s.density * 4 * (100 / s.size) ** 2));
  const columns = Math.ceil(Math.sqrt(count));
  let points: Point[] = Array.from({ length: count }, (_, i) => [
    -r + ((i % columns + 0.5 + Math.sin(phase * Math.PI * 2) * 0.3 + (rand() - 0.5) * s.chaos / 55) / columns) * r * 2,
    -r + ((Math.floor(i / columns) + 0.5 + Math.cos(phase * Math.PI * 2) * 0.3 + (rand() - 0.5) * s.chaos / 55) / columns) * r * 2,
  ]);
  let diagram = Delaunay.from(points).voronoi([-r, -r, r, r]);
  for (let iteration = 0; iteration < s.rhythm - 1; iteration++) {
    points = points.map((point, i) => {
      const poly = diagram.cellPolygon(i);
      if (!poly) return point;
      const unique = poly.slice(0, -1);
      return [unique.reduce((sum, v) => sum + v[0], 0) / unique.length, unique.reduce((sum, v) => sum + v[1], 0) / unique.length] as Point;
    });
    diagram = Delaunay.from(points).voronoi([-r, -r, r, r]);
  }
  return points.map((center, i) => {
    const cell = diagram.cellPolygon(i);
    if (!cell) return '';
    const shrink = 0.25 + weightAt(...center) / 100 * 0.78;
    const polygon: Point[] = cell.slice(0, -1).map(([x, y]) => [center[0] + (x - center[0]) * shrink, center[1] + (y - center[1]) * shrink]);
    return filled(roundedPolygon(polygon, distortionAt(...center) / 205), s.foreground);
  }).join('');
};

const truchet: Generator = ({ s, r, p, phase, rand, weightGradient, weightAt, distortionAt, id }) => {
  const out: string[] = [];
  const size = p * 2;
  const levels = s.rhythm;
  const pitch = size / levels / 2;
  const useTemplate = (s.density > 32 || s.rhythm > 12 || s.size < 50) && (2 * r / size) ** 2 * levels > 25000;
  const tiles = new Map<number, string>();
  const mirror = `rotate(180 ${n(size / 2)} ${n(size / 2)})`;
  const cornerPath = (k: number, rounding: number) => {
    const d = (k * 2 + 1) * pitch, corner = d * 0.22;
    const entry: Point = [corner + (d - corner) * rounding, corner * (1 - rounding)];
    const exit: Point = [entry[1], entry[0]];
    return `M${n(d)},0L${xy(entry)}Q${n(corner)},${n(corner)} ${xy(exit)}L0,${n(d)}`;
  };
  const mergePaths = s.seedStyle !== 'legacy' || s.size !== 100 || weightGradient;
  for (let row = -Math.ceil(r / size) - 1; row <= Math.ceil(r / size) + 1; row++) {
    for (let col = -Math.ceil(r / size) - 1; col <= Math.ceil(r / size) + 1; col++) {
      const x = col * size + phase * size, y = row * size;
      const weight = weightAt(x + size / 2, y + size / 2);
      const rounding = distortionAt(x + size / 2, y + size / 2) / 200;
      const turn = rand() < s.chaos / 100 ? 90 : 0;
      const transform = `translate(${n(x)} ${n(y)}) rotate(${turn} ${n(size / 2)} ${n(size / 2)})`;
      if (useTemplate) {
        const curve = n(rounding);
        let tile = tiles.get(curve);
        if (!tile) {
          tile = `${id}-tile-${tiles.size}`;
          const d = Array.from({ length: levels }, (_, k) => cornerPath(k, curve)).join('');
          out.push(`<defs><g id="${tile}"><path id="${tile}-corner" d="${d}"/><use href="#${tile}-corner" transform="${mirror}"/></g></defs>`);
          tiles.set(curve, tile);
        }
        out.push(`<use href="#${tile}" transform="${transform}" fill="none" stroke="${s.foreground}" stroke-width="${n(pitch * weight / 100)}"/>`);
        continue;
      }
      out.push(`<g transform="${transform}">`);
      const corners: string[] = [];
      for (let k = 0; k < levels; k++) {
        const a = cornerPath(k, rounding);
        if (mergePaths) {
          corners.push(a);
        } else {
          out.push(stroked(a, s.foreground, pitch * weight / 100));
          out.push(`<g transform="rotate(180 ${n(size / 2)} ${n(size / 2)})">${stroked(a, s.foreground, pitch * weight / 100)}</g>`);
        }
      }
      if (mergePaths) {
        const cornerShape = stroked(corners.join(''), s.foreground, pitch * weight / 100);
        out.push(cornerShape, `<g transform="rotate(180 ${n(size / 2)} ${n(size / 2)})">${cornerShape}</g>`);
      }
      out.push('</g>');
    }
  }
  return out.join('');
};

const moire: Generator = ({ s, r, p, phase, rand, weightGradient, weightAt, distortionAt, maxDistortion }) => {
  const out: string[] = [];
  const separation = p + r * s.distortion / 125;
  for (const side of [-1, 1]) {
    const center = side * separation / 2;
    const pitch = p * (side > 0 ? 1 + (s.rhythm - 1) / 45 : 1);
    for (let k = 1; k <= Math.ceil((r + (p + r * maxDistortion / 125) / 2) / pitch) + 1; k++) {
      const radius = pitch * (k + (phase % 1 + (phase < 0 ? 1 : 0)) + (rand() - 0.5) * s.chaos / 450);
      if (weightGradient || (s.gradientEnabled && s.gradientTargets.includes('distortion'))) {
        const points = Array.from({ length: 96 }, (_, i): Point => {
          const angle = i / 96 * 2 * Math.PI;
          const x = center + radius * Math.cos(angle), y = radius * Math.sin(angle);
          return [x + side * r * (distortionAt(x, y) - s.distortion) / 250, y];
        });
        out.push(variableStroke(points, (x, y) => pitch * weightAt(x, y) / 160, s.foreground, true));
      } else {
        const arc = `a${n(radius)},${n(radius)} 0 1 0`;
        const diameter = n(radius * 2);
        out.push(stroked(`M${n(center - radius)},0${arc} ${diameter},0${arc} ${-diameter},0Z`, s.foreground, pitch * s.weight / 160));
      }
    }
  }
  return out.join('');
};

const phyllotaxis: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const step = p * 0.55;
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const divergence = goldenAngle + (s.distortion - 50) / 2700;
  const count = Math.ceil(((r + p) / step) ** 2);
  for (let k = 0; k < count; k++) {
    const baseAngle = k * divergence + phase * 2 * Math.PI;
    const radius = step * Math.sqrt(k) + (rand() - 0.5) * step * s.chaos / 130;
    const distortion = distortionAt(radius * Math.cos(baseAngle), radius * Math.sin(baseAngle));
    const angle = baseAngle + k * (distortion - s.distortion) / 2700;
    const x = radius * Math.cos(angle), y = radius * Math.sin(angle);
    const width = step * weightAt(x, y) / 100;
    const height = width / (0.95 + s.rhythm / 7);
    const arc = `a${n(width)},${n(height)} 0 1 0`;
    const diameter = n(width * 2);
    const transform = `translate(${n(x)} ${n(y)}) rotate(${n(angle * 180 / Math.PI % 360)})`;
    out.push(`<path d="M${n(-width)},0${arc} ${diameter},0${arc} ${-diameter},0Z" fill="${s.foreground}" transform="${transform}"/>`);
  }
  return out.join('');
};

const automata: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const out: string[] = [];
  const pitch = p / 2;
  const cols = 2 * Math.ceil(r / pitch) + 5;
  const cycle = s.rhythm + 8;
  const rules = [90, 150, 30, 110, 54, 126, 182, 60];
  let cells = Array<number>(cols).fill(0);
  for (let row = 0; row < cols; row++) {
    if (row % cycle === 0) {
      cells = cells.map((_, col) => Number((col + Math.floor(phase * cycle)) % cycle === 0 || rand() < s.chaos / 350));
    }
    const y = (row - Math.floor(cols / 2) + phase % 1) * pitch;
    for (let col = 0; col < cols; col++) {
      if (!cells[col]) continue;
      const x = (col - Math.floor(cols / 2)) * pitch;
      const half = pitch * weightAt(x, y) / 200;
      out.push(filled(line([[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half]], true), s.foreground));
    }
    cells = cells.map((cell, col) => {
      const x = (col - Math.floor(cols / 2)) * pitch;
      const rule = rules[Math.floor(distortionAt(x, y) * 4 / 101)];
      return (rule >> (4 * cells[(col + cols - 1) % cols] + 2 * cell + cells[(col + 1) % cols])) & 1;
    });
  }
  return out.join('');
};

function radialField({ s, r, p, phase, rand, weightAt, distortionAt, focus: [focusX, focusY] }: Geometry, morph: boolean): string {
  const ring = 100 + s.rhythm * 38;
  const reach = Math.ceil(r / p) + 2;
  const offset = 0.5 + Math.sin(phase * Math.PI * 2) * 0.18;
  const out: string[] = [];
  for (let row = -reach; row <= reach; row++) {
    for (let col = -reach; col <= reach; col++) {
      const u = (col + offset) * p, v = (row + offset) * p;
      const x = morph ? (u - v) * Math.SQRT1_2 : u;
      const y = morph ? (u + v) * Math.SQRT1_2 : v;
      const strength = distortionAt(x, y) / 100;
      const distance = Math.hypot(x - focusX, y - focusY) / ring;
      const peak = Math.exp(-(((distance - 1) / (morph ? 0.48 : 0.65)) ** 2));
      const minimum = morph ? 0.35 : 1 - strength * (distance < 1 ? 0.9 : 0.54);
      const jitter = 1 + (rand() - 0.5) * s.chaos / 210;
      const half = p / 2 * (minimum + (1 - minimum) * peak) * Math.min(0.98, weightAt(x, y) * jitter / 100);
      if (morph) {
        const corner = half * Math.max(0, 1 - 0.86 * strength * Math.max(0, 1 - distance / 1.7));
        const inner = n(half - corner), edge = n(half), arc = `${n(corner)} ${n(corner)} 0 0 1`;
        out.push(`<path d="M${-inner} ${-edge}H${inner}A${arc} ${edge} ${-inner}V${inner}A${arc} ${inner} ${edge}H${-inner}A${arc} ${-edge} ${inner}V${-inner}A${arc} ${-inner} ${-edge}Z" fill="${s.foreground}" transform="translate(${n(x)} ${n(y)}) rotate(45)"/>`);
      } else {
        out.push(filled(line([[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half]], true), s.foreground));
      }
    }
  }
  return out.join('');
}

const zonedStripes: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt, maxDistortion, focus: [cx, cy] }) => {
  const paths: string[] = [];
  const amplitude = p * maxDistortion / 80;
  const spacing = 1000 / (s.rhythm + 1);
  const seamCount = Math.ceil((r + Math.abs(cx)) / spacing) + 1;
  const seams = Array.from({ length: 2 * seamCount + 1 }, (_, i) => ({
    x: (i - seamCount) * spacing + cx,
    sign: (i - seamCount) % 2 === 0 ? 1 : -1,
    bend: Math.sin((i - seamCount) * 2.4 + phase * Math.PI) * spacing * (0.38 + rand() * s.chaos / 280),
  }));
  const samples = Math.max(100, s.rhythm * 20);
  const count = Math.ceil((r + amplitude) / p) + 3;
  for (let band = -count; band <= count; band++) {
    const top: Point[] = [], bottom: Point[] = [];
    const base = (band + phase % 1) * p;
    const bend = Math.sin((base - cy) / 190 + phase * Math.PI);
    const positions = seams.map(seam => seam.x + seam.bend * bend);
    for (let j = 0; j <= samples; j++) {
      const x = (j / samples * 2 - 1) * r;
      const displacement = seams.reduce((sum, seam, i) =>
        sum + seam.sign * Math.tanh((x - positions[i]) / (7 + spacing / 22)), 0);
      const y = base + p * distortionAt(x, base) / 80 * (displacement / 2 + 0.22 * Math.sin(x / spacing + base / 230));
      const half = p * weightAt(x, y) / 200;
      top.push([x, y - half]);
      bottom.push([x, y + half]);
    }
    paths.push(line([...top, ...bottom.reverse()], true));
  }
  return filled(paths.join(''), s.foreground);
};

const facetTiles: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const paths: string[] = [];
  const pitch = p * (0.38 + s.rhythm / 11);
  const rows = Math.ceil(r / pitch) + 2, cols = Math.ceil(r / p) + 2;
  for (let row = -rows; row <= rows; row++) {
    const y = (row + phase % 1) * pitch;
    const progress = Math.max(-1, Math.min(1, y / 500));
    for (let col = -cols; col <= cols; col++) {
      const x = col * p + (rand() - 0.5) * p * s.chaos / 240;
      const distortion = distortionAt(x, y);
      const height = pitch * (0.86 + progress * distortion / 650);
      const shift = p * distortion / 240;
      const width = p * weightAt(x, y) / 125;
      paths.push(line([[x, y], [x + width, y], [x + width + shift, y + height * 0.69],
        [x + width + shift, y + height], [x + shift, y + height], [x, y + height * 0.26]], true));
    }
  }
  return filled(paths.join(''), s.foreground);
};

const opticalCrescents: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const paths: string[] = [];
  const height = p * 4.7;
  const rows = Math.ceil(r / height) + 2, cols = Math.ceil(r / p) + 2;
  for (let row = -rows; row <= rows; row++) {
    const y = (row + phase % 1) * height;
    const direction = row % 2 === 0 ? 1 : -1;
    for (let col = -cols; col <= cols; col++) {
      const x = col * p;
      const modulation = (1 + Math.cos(col / s.rhythm * Math.PI + row + phase * 6.28)) / 2;
      const width = p * (0.12 + modulation * 0.78) * weightAt(x, y) / 65;
      const bow = direction * p * (0.16 + distortionAt(x, y + height / 2) / 160 + (rand() - 0.5) * s.chaos / 160);
      const middle = y + height / 2;
      paths.push(`M${n(x)},${n(y)}Q${n(x + bow + width)},${n(middle)} ${n(x)},${n(y + height)}Q${n(x + bow - width)},${n(middle)} ${n(x)},${n(y)}Z`);
    }
  }
  return filled(paths.join(''), s.foreground);
};

const triangleModules: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const paths: string[] = [];
  const count = Math.ceil(r / p) + 1;
  for (let row = -count; row <= count; row++) {
    for (let col = -count; col <= count; col++) {
      const x = col * p, y = (row + phase % 1) * p;
      const field = Math.sin(col / s.rhythm + phase * Math.PI) * Math.cos(row / s.rhythm);
      const distortion = distortionAt(x, y);
      const fill = rand() < distortion / 103 + 0.13 * field;
      const half = p * Math.min(1, weightAt(x, y) / 86) * (fill ? 0.5 : 0.105);
      const turn = rand() < s.chaos / 100 ? Math.floor(rand() * 4) : 0;
      const corners: Point[] = [[x - half, y - half], [x + half, y - half], [x + half, y + half], [x - half, y + half]];
      paths.push(line([corners[turn], corners[(turn + 1) % 4], corners[(turn + 3) % 4]], true));
      if (fill && rand() < distortion / 360 + Math.max(0, field) * 0.18) {
        paths.push(line([corners[(turn + 1) % 4], corners[(turn + 2) % 4], corners[(turn + 3) % 4]], true));
      }
    }
  }
  return filled(paths.join(''), s.foreground);
};

const perspectiveTriangles: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt, maxDistortion, focus: [cx, cy] }) => {
  const paths: string[] = [];
  const project = (x: number, y: number): Point => {
    const strength = distortionAt(x, y) / 100;
    const dx = x - cx, dy = y - cy;
    const distance = Math.hypot(dx, dy);
    const taper = distance / (distance + 410);
    const angle = strength * taper * s.rhythm / 3;
    const scale = 1 / (1 + strength * taper);
    return [cx + (dx * Math.cos(angle) - dy * Math.sin(angle)) * scale, cy + (dx * Math.sin(angle) + dy * Math.cos(angle)) * scale];
  };
  const count = Math.ceil(((r + Math.hypot(cx, cy)) * (1 + maxDistortion / 100) + p) / p);
  for (let row = -count; row <= count; row++) {
    for (let col = -count; col <= count; col++) {
      const x = cx + (col + row % 2 / 2 + phase % 1) * p;
      const y = cy + row * p * 0.88;
      const [px, py] = project(x, y);
      if (Math.hypot(px, py) > r + p * 1.5) continue;
      const side = p * weightAt(px, py) / 130;
      const tilt = (rand() - 0.5) * side * s.chaos / 130;
      paths.push(line([project(x, y - side / 2), project(x + side * 0.58, y + tilt), project(x - side / 3, y + side / 2)], true));
    }
  }
  return filled(paths.join(''), s.foreground);
};

const dashFields: Generator = ({ s, r, p, phase, rand, weightAt, distortionAt }) => {
  const paths: string[] = [];
  const pitch = 1000 / (s.rhythm * 1.7);
  const rows = Math.ceil(r / pitch) + 2, cols = Math.ceil(r / p) + 2;
  for (let row = -rows; row <= rows; row++) {
    const y = (row + phase % 1) * pitch;
    for (let col = -cols; col <= cols; col++) {
      if (rand() < s.chaos / 165) continue;
      const x = col * p + (row % 2) * p / 3;
      const wave = Math.sin(x / 200 + phase * Math.PI + row * s.chaos / 90);
      const width = p * weightAt(x, y) / 100 * (1 + wave * distortionAt(x, y) / 105);
      const height = pitch * (1 - rand() * s.chaos / 190);
      paths.push(`M${n(x - width / 2)},${n(y)}h${n(width)}v${n(height)}h${n(-width)}Z`);
    }
  }
  return filled(paths.join(''), s.foreground);
};

const GENERATORS: Record<FamilyId, Generator> = {
  ...NOISE_GENERATORS, lineGenerator,
  ribbons, steps, waves, chevrons, diamonds, arcs, scales, fans, grid, contours, voronoi, truchet, moire, phyllotaxis, automata,
  radialMorph: ctx => radialField(ctx, ctx.s.radialShape === 'rounded'),
  zonedStripes, facetTiles, opticalCrescents, triangleModules, perspectiveTriangles, dashFields: ctx => ctx.s.stripeField === 'noise' ? noiseLines(ctx) : dashFields(ctx),
};

export function patternContext(input: PatternState, id: string, fullRotation = false) {
  const s = normalizeState(input, true);
  const max = Math.max(s.width, s.height);
  const w = 1000 * s.width / max, h = 1000 * s.height / max;
  const r = Math.hypot(w, h) / 2 + 2;
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '') || 'ptrnns';
  const rand = randomFromSeed(s.seed);
  const phase = s.phase / 100 + rand() * (s.seedStyle !== 'legacy' ? 1 : 0.2);
  // Project each element onto the gradient axis in the output frame, after rotation.
  const direction = s.gradientAngle * Math.PI / 180;
  const axis = direction - s.angle * Math.PI / 180;
  const reach = (w * Math.abs(Math.cos(direction)) + h * Math.abs(Math.sin(direction))) / 2;
  const axisX = Math.cos(axis) / reach, axisY = Math.sin(axis) / reach;
  const strength = s.gradientStrength * s.gradientMultiplier;
  const active = s.gradientEnabled && strength !== 0;
  const weightGradient = active && s.gradientTargets.includes('weight');
  const distortionGradient = active && s.gradientTargets.includes('distortion');
  const shiftAt = (x: number, y: number) => Math.max(-1, Math.min(1, x * axisX + y * axisY)) * strength / 100;
  const minWeight = Math.min(4, s.weight), maxWeight = s.weight > 98 ? VALUE_LIMITS.weight[1] : 98;
  const distortionLimit = s.distortion > 100 ? VALUE_LIMITS.distortion[1] : 100;
  const weightAt = weightGradient
    ? (x: number, y: number) => Math.max(minWeight, Math.min(maxWeight, s.weight - shiftAt(x, y) * 56))
    : () => s.weight;
  const distortionAt = distortionGradient
    ? (x: number, y: number) => Math.max(0, Math.min(distortionLimit, s.distortion - shiftAt(x, y) * 75))
    : () => s.distortion;
  const maxDistortion = distortionGradient ? Math.min(distortionLimit, s.distortion + Math.abs(strength) * 0.75) : s.distortion;
  const layout = randomFromSeed(s.layoutFamily + '/' + s.seed + '/layout');
  const structural = s.seedStyle === 'structural';
  const baseDensity = Math.max(LIMITS.density[0], Math.min(LIMITS.density[1], s.density));
  const seededDensity = Math.max(3, Math.min(32, baseDensity * (0.68 + layout() * 0.78)));
  const density = structural ? seededDensity * (s.density / baseDensity) : s.density;
  const baseRhythm = Math.min(LIMITS.rhythm[1], s.rhythm);
  const rhythm = structural ? Math.max(1, Math.min(12, baseRhythm + Math.floor(layout() * 5) - 2)) + (s.rhythm - baseRhythm) : s.rhythm;
  // The line generator exposes exact knot and turn counts. Its seed moves the knots.
  const geometryState = s.family === 'lineGenerator' ? s : {
    ...s, density, rhythm,
    gradientEnabled: active,
    chaos: s.seedStyle !== 'legacy' ? 22 + s.chaos * 0.77 : s.chaos,
  };
  const rotation = s.angle * Math.PI / 180;
  const fx = s.focusX * w / 200, fy = s.focusY * h / 200;
  const focus: Point = [fx * Math.cos(rotation) + fy * Math.sin(rotation), fy * Math.cos(rotation) - fx * Math.sin(rotation)];
  const context: Geometry = { s: geometryState, fullRotation, focus, r, bounds: [w, h], p: 1000 / density * (s.size / 100), phase, rand, weightGradient, weightAt, distortionAt, maxDistortion, id: safeId };
  return { s, safeId, w, h, context };
}

export function patternGeometry(input: PatternState, id: string, fullRotation = false) {
  const { s, safeId, w, h, context } = patternContext(input, id, fullRotation);
  const geometry = GENERATORS[s.family](context);
  return { s, safeId, w, h, geometry };
}

export function createSvgParts(input: PatternState, id: string, rotationAnimation = '', fullRotation = false) {
  const { s, safeId, w, h, geometry } = patternGeometry(input, id, fullRotation);
  const family = familyForState(s);
  const frame = svgFrame(s);
  const background = s.transparent ? '' : `<path data-paper="" d="${frame.paper}" fill="${s.background}"/>`;
  const cell = `<g clip-path="url(#${safeId}-frame)"><g transform="translate(${n(w / 2)} ${n(h / 2)}) rotate(${s.angle})">${rotationAnimation}${geometry}</g></g>`;
  const header = `<svg xmlns="http://www.w3.org/2000/svg" width="${s.width}" height="${s.height}" viewBox="${frame.viewBox}" role="img" aria-label="${family.name}"><title>${family.name} / ${escapeXml(s.seed)}</title><metadata>${escapeXml(JSON.stringify({ app: 'ptrnns', ...s }))}</metadata>`;
  const artwork = `<defs><clipPath id="${safeId}-frame"><path d="M0,0H${n(w)}V${n(h)}H0Z"/></clipPath></defs>${background}${continuousField(safeId, w, h, cell, frame)}`;
  return { header, artwork };
}

export function createSvg(input: PatternState, id = 'ptrnns'): string {
  const { header, artwork } = createSvgParts(input, id);
  return header + artwork + '</svg>';
}

export function exportRecipe(state: PatternState): string {
  return JSON.stringify({ app: 'ptrnns', version: 1, state: normalizeState(state) }, null, 2);
}

export function importRecipe(text: string): PatternState {
  if (text.length > 50000) throw new Error('Файл слишком большой. Нужен рецепт PTRNNS в формате JSON.');
  let data: unknown;
  try { data = JSON.parse(text); } catch { throw new Error('Не удалось прочитать JSON. Выберите файл рецепта PTRNNS.'); }
  if (!data || typeof data !== 'object') throw new Error('Неверный формат рецепта.');
  const recipe = data as Record<string, unknown>;
  if (recipe.app !== 'ptrnns' || recipe.version !== 1 || !recipe.state || typeof recipe.state !== 'object') {
    throw new Error('Этот файл не является рецептом PTRNNS версии 1.');
  }
  const source = recipe.state as Record<string, unknown>;
  if (!RECIPE_FAMILY_IDS.includes(source.family as RecipeFamilyId) || typeof source.seed !== 'string') throw new Error('В рецепте отсутствуют семейство или seed.');
  return normalizeState(source);
}
