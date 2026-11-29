import { MOTION_FORMATS, type MotionFormat } from './animation-download.ts';
import { MotionFrames } from './motion-frames.ts';
import { activeTracks, samplePosition, hasRigidRotation } from './animation.ts';
import { mountAnimationPanel } from './animation-panel.ts';
import { compactEditor, setupMobileWorkspace } from './mobile-workspace.ts';
import { closePopup, togglePopup } from './popup.ts';
import { prefersDarkMatte, readHSV, writeHSV, type HSV } from './color.ts';
import { translate, type Language } from './locale.ts';
import 'medeo-font/mono.css';
import './style.css';
import './controls.css';
import { continuousField, INITIAL_FRAME, MIN_ZOOM, MAX_ZOOM, frameBounds, svgFrame, zoomAbout, rulerTicks, type Framing } from './framing.ts';
import { DEFAULT_STATE, FAMILIES, PALETTES, PATTERN_OPTIONS, familyForState, GRADIENT_TARGETS, LIMITS, VALUE_LIMITS, normalizeState, selectFamily, makeVariation, randomizeParameters, randomizeColors, exportRecipe, importRecipe, escapeXml } from './engine.ts';
import { NOISE_BLENDS } from './noise.ts';
import { RenderQueue, PreviewCache } from './renderer.ts';
import type { FamilyId, GradientTarget, NumericParam, PatternState, PatternOption } from './engine.ts';

const formats = ['1:1', '4:3', '3:2', '5:4', '16:9', '3:4', '2:3', '4:5', '9:16'];

const icons = {
  play: 'M4 1h2v2h3v2h3v2h2v2h-2v2H9v2H6v2H4z',
  pause: 'M3 2h4v12H3zM9 2h4v12H9z',
  shuffle: 'M1 4h4v1h2v2h2v2h2v2h1V9h1v1h1v1h1v2h-1v1h-1v1h-1v-2H9v-2H7V9H5V7H4V6H1zM1 10h3V9h2v2H5v1H1zM9 5h3V3h1v1h1v1h1v2h-1v1h-1v1h-1V7H9z',
  arrow: 'M9 3h2v2h2v2h2v2h-2v2h-2v2H9v-2h1V9H1V7h9V5H9z',
  download: 'M7 1h2v6h3v2h-2v2H6V9H4V7h3zM2 11h2v2h8v-2h2v4H2z',
  save: 'M3 1h10v14h-2v-1H9v-1H7v1H5v1H3z',
  undo: 'M5 2h2v3h5v1h2v2h1v4h-1v2h-4v-2h2v-1h1V9h-1V8H7v3H5V9H3V8H1V5h2V4h2z',
  redo: 'M11 2H9v3H4v1H2v2H1v4h1v2h4v-2H4v-1H3V9h1V8h5v3h2V9h2V8h2V5h-2V4h-2z',
  plus: 'M7 2h2v5h5v2H9v5H7V9H2V7h5z',
  minus: 'M2 7h12v2H2z',
  fit: 'M1 1h5v2H3v3H1zM10 1h5v5h-2V3h-3zM1 10h2v3h3v2H1zM13 10h2v5h-5v-2h3z',
  link: 'M9 1h4v1h1v1h1v4h-1v1h-1v1h-2V7h1V6h1V4h-1V3h-2v1H9v1H7V3h1V2h1zM5 7v2H4v1H3v2h1v1h2v-1h1v-1h2v2H8v1H7v1H3v-1H2v-1H1V9h1V8h1V7zM9 5h2v2H9v2H7v2H5V9h2V7h2z',
  swap: 'M10 1h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-2V6H1V4h9zM6 7H4v1H3v1H2v1H1v2h1v1h1v1h1v1h2v-3h9v-2H6z',
  close: 'M3 3h2v2h2v2h2V5h2V3h2v2h-2v2H9v2h2v2h2v2h-2v-2H9V9H7v2H5v2H3v-2h2V9h2V7H5V5H3z',
  search: 'M4 1h5v1h2v2h1v5h-1v2h2v2h2v2h-2v-2h-2v-2H9v1H4v-1H2V9H1V4h1V2h2zM4 3v1H3v5h1v1h5V9h1V4H9V3z',
  reset: 'M1 2h2v2h1V3h2V2h5v1h2v2h1v2h1v4h-1v2h-2v1H9v1H6v-1H4v-1H3v-2h2v1h2v1h3v-1h2v-2h1V7h-1V5h-2V4H7v1H5v2h2v2H1z',
  upload: 'M6 1h4v2h2v2H9v6H7V5H4V3h2zM2 11h2v2h8v-2h2v4H2z',
  more: 'M1 6h3v3H1zM6 6h3v3H6zM11 6h3v3h-3z',
  github: 'M4 1h8v1h2v2h1v2h1v4h-1v2h-1v1h-2v2h-2v-4h1v-1h2V8h1V6h-1V3h-2v1H5V3H3v3H2v2h1v2h2v1h1v2H4v-1H3v-1H1v1h1v2h2v1h2v1H4v-1H2v-2H1v-2H0V6h1V4h1V2h2z',
  palette: 'M1 2h14v12H1zM3 4v3h4V4zM9 4v3h4V4zM3 9v3h4V9zM9 9v3h4V9z',
  ruler: 'M1 4h14v8H1zM3 6v4h10V6h-1v2h-1V6H9v1H8V6H6v2H5V6z',
  chevron: 'M3 5h2v2h2v2h2V7h2V5h2v2h-2v2H9v2H7V9H5V7H3z',
};
const icon = (name: keyof typeof icons) => `<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" shape-rendering="crispEdges" aria-hidden="true"><path d="${icons[name]}"/></svg>`;
const $ = <T extends Element = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const CURRENT_KEY = 'ptrnns:current:v1', SAVED_KEY = 'ptrnns:saved:v1';
interface SavedPattern { id: string; state: PatternState }
let storageMessage = '';
function readStorage(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) || 'null'); }
  catch { storageMessage = 'Локальное хранилище недоступно. Скачайте рецепт, чтобы сохранить работу.'; return null; }
}
let state = normalizeState(readStorage(CURRENT_KEY) ?? DEFAULT_STATE);
const rawSaved = readStorage(SAVED_KEY);
let saved: SavedPattern[] = Array.isArray(rawSaved) ? rawSaved.slice(0, 64).filter(item => item && typeof item.id === 'string' && item.state).map(item => ({ id: item.id.slice(0, 80), state: normalizeState(item.state) })) : [];
let initialError = '';
if (location.hash.startsWith('#p=')) {
  try { state = importRecipe(decodeURIComponent(location.hash.slice(3))); }
  catch (error) { initialError = error instanceof Error ? error.message : 'Не удалось открыть ссылку.'; }
}
let language: Language = readStorage('ptrnns:language') === 'ru' ? 'ru' : 'en';
const t = (text: string) => translate(language, text);
let view: 'library' | 'saved' = 'library';
let search = '';
let showRulers = readStorage('ptrnns:rulers') !== false;
let noiseOpen = false;
const mod = /Mac|iPhone|iPad/i.test(navigator.platform) ? '⌘' : 'Ctrl';
let variationBatch = 0;
let variants: PatternState[] = [];
let history: PatternState[] = [];
let future: PatternState[] = [];
let adjustmentStart: PatternState | null = null;
let drag: { target: HTMLElement; pointerId: number; move: (event: PointerEvent) => void } | null = null;
let pendingTouch: {
  pointerId: number;
  x: number;
  y: number;
  start: (event: PointerEvent) => void;
  tap: (event: PointerEvent) => void;
} | null = null;
let wheelTimer: ReturnType<typeof setTimeout> | undefined;
let renderFrame = 0;
let cameraFrame = 0;
let lastRulerLayout = '';
let toastTimer: ReturnType<typeof setTimeout>;
const renderer = new RenderQueue();
let requestedGeometry = '';
let displayedGeometry = '';
let rigidKey = '';
let rotator: SVGGElement | null = null;
let centerTransform = '';
const motionCache = new Map<string, { result: import('./renderer.ts').RenderResult; bytes: number }>();
let motionCacheBytes = 0;
let artworkUrl = '';
const geometryKey = (value: PatternState) => JSON.stringify({ ...value, animation: undefined, zoom: 100, frameX: 0, frameY: 0 });


$('#app').innerHTML = `
  <a class="skip-link" href="#workspace">К композиции</a>
  <header class="app-header">
    <button class="brand" type="button" aria-label="Сменить акцент интерфейса"><svg class="brand-mark" viewBox="0 0 32 32" aria-hidden="true"><path d="M0 0h12L0 12Zm16 0h16L0 32V16ZM32 16v16H16Z" fill="currentColor"/></svg><svg class="brand-word" viewBox="0 0 35 7" aria-hidden="true"><path fill="currentColor" d="M0 0h4v1h-4zM0 1h1v1h-1zM4 1h1v1h-1zM0 2h1v1h-1zM4 2h1v1h-1zM0 3h4v1h-4zM0 4h1v1h-1zM0 5h1v1h-1zM0 6h1v1h-1zM6 0h5v1h-5zM8 1h1v1h-1zM8 2h1v1h-1zM8 3h1v1h-1zM8 4h1v1h-1zM8 5h1v1h-1zM8 6h1v1h-1zM12 0h4v1h-4zM12 1h1v1h-1zM16 1h1v1h-1zM12 2h1v1h-1zM16 2h1v1h-1zM12 3h4v1h-4zM12 4h1v1h-1zM14 4h1v1h-1zM12 5h1v1h-1zM15 5h1v1h-1zM12 6h1v1h-1zM16 6h1v1h-1zM18 0h1v1h-1zM22 0h1v1h-1zM18 1h2v1h-2zM22 1h1v1h-1zM18 2h2v1h-2zM22 2h1v1h-1zM18 3h1v1h-1zM20 3h1v1h-1zM22 3h1v1h-1zM18 4h1v1h-1zM21 4h2v1h-2zM18 5h1v1h-1zM21 5h2v1h-2zM18 6h1v1h-1zM22 6h1v1h-1zM24 0h1v1h-1zM28 0h1v1h-1zM24 1h2v1h-2zM28 1h1v1h-1zM24 2h2v1h-2zM28 2h1v1h-1zM24 3h1v1h-1zM26 3h1v1h-1zM28 3h1v1h-1zM24 4h1v1h-1zM27 4h2v1h-2zM24 5h1v1h-1zM27 5h2v1h-2zM24 6h1v1h-1zM28 6h1v1h-1zM31 0h4v1h-4zM30 1h1v1h-1zM30 2h1v1h-1zM31 3h3v1h-3zM34 4h1v1h-1zM34 5h1v1h-1zM30 6h4v1h-4z"/></svg></button>
    <nav class="main-nav" aria-label="Панели редактора">
      <button class="nav-button compact-only" id="show-parameters" aria-controls="parameters" aria-pressed="false">ПАРАМЕТРЫ</button>
      <button class="nav-button active" data-view="library" aria-controls="library" aria-pressed="true">ГЕНЕРАТОРЫ</button>
      <button class="nav-button" data-view="saved" aria-controls="library" aria-pressed="false">СОХРАНЁННЫЕ <span id="saved-count">00</span></button>
    </nav>
    <div class="top-actions">
        <button class="icon-button" id="share" aria-label="Скопировать ссылку">${icon('link')}</button>
        <button class="button secondary" id="save" aria-keyshortcuts="S">${icon('save')}<span>СОХРАНИТЬ</span><kbd>S</kbd></button>
        <div class="export-actions"><button class="button primary" id="export-svg" aria-keyshortcuts="E">${icon('download')}<span>ЭКСПОРТ SVG</span><kbd>E</kbd></button>
          <button class="icon-button" id="export-options" aria-label="Варианты экспорта" aria-controls="export-menu" aria-expanded="false">${icon('chevron')}</button>
          <div class="editor-popup choice-list" id="export-menu" popover="manual" role="group" aria-label="Варианты экспорта"><button id="export-still">Статический SVG</button>${Object.entries(MOTION_FORMATS).map(([format, label]) => `<button data-motion-format="${format}" id="export-motion${format === 'svg' ? '' : '-' + format}">${label}</button>`).join('')}</div></div>
      </div>
    <button id="more-toggle" class="icon-button compact-only" aria-label="Ещё" aria-controls="more-menu" aria-expanded="false">${icon('more')}</button>
    <div id="more-menu" class="editor-popup" popover="manual" role="group" aria-label="Ещё"></div>
  </header>

  <main>
    <div class="editor-grid">
      <aside id="library" class="library-panel" aria-label="Библиотека паттернов">
        <label class="search-box">${icon('search')}<input id="pattern-search" type="search" placeholder="Найти паттерн" aria-label="Найти паттерн"><output id="library-count" for="pattern-search"></output></label>
        <div class="pattern-library" id="pattern-library"></div>
        <div class="language-dock" role="group" aria-label="Язык интерфейса"><button data-language="en" lang="en" aria-label="English">EN</button><button data-language="ru" lang="ru" aria-label="Русский">RU</button><a class="repo-link icon-button" href="https://github.com/davidyich/ptrnns" aria-label="GitHub · PTRNNS" target="_blank" rel="noreferrer">${icon('github')}<span class="compact-only">GitHub</span></a></div>
      </aside>

      <section class="workspace" id="workspace" aria-label="Предпросмотр композиции" tabindex="-1">
        <div class="canvas-toolbar">
          <div class="history-actions"><button class="icon-button" id="undo" aria-label="Отменить" data-tip="Отменить · ${mod}+Z" aria-keyshortcuts="Control+Z Meta+Z" disabled>${icon('undo')}</button><button class="icon-button" id="redo" aria-label="Повторить" data-tip="Повторить · ${mod}+Shift+Z" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z" disabled>${icon('redo')}</button></div>
          <div class="zoom-controls"><button class="icon-button" id="toggle-rulers" aria-keyshortcuts="L" data-tip="Линейки в пикселях · L" aria-label="Линейки в пикселях" aria-pressed="true">${icon('ruler')}</button><button class="icon-button small" id="zoom-out" aria-keyshortcuts="-" data-tip="Уменьшить · −" aria-label="Уменьшить">${icon('minus')}</button><output id="zoom-value">100%</output><button class="icon-button small" id="zoom-in" aria-keyshortcuts="Plus =" data-tip="Увеличить · +" aria-label="Увеличить">${icon('plus')}</button><button class="icon-button small" id="zoom-fit" aria-keyshortcuts="F" data-tip="Сбросить кадр · F" aria-label="Сбросить кадр">${icon('fit')}</button></div>
        </div>
        <div class="canvas-surface">
          <div class="stage" id="stage">
            <div class="ruler ruler-top" aria-hidden="true"></div>
            <div class="ruler ruler-left" aria-hidden="true"></div>
            <div class="canvas-viewport" id="canvas-viewport" tabindex="0" role="group" aria-label="Пробел и перетаскивание — панорама. Ctrl и колесо — масштаб. Потяните за край, чтобы изменить размер."><div class="artboard" id="artboard"></div></div>
            <div class="resize-edges" aria-hidden="true">${['n','e','s','w','nw','ne','sw','se'].map(edge => `<span data-edge="${edge}"></span>`).join('')}</div>
            <span class="registration top-left" aria-hidden="true"></span><span class="registration top-right" aria-hidden="true"></span><span class="registration bottom-left" aria-hidden="true"></span><span class="registration bottom-right" aria-hidden="true"></span>
          </div>
          <div class="motion-transport" id="motion-transport" role="group" aria-label="Воспроизведение" hidden>
            <button class="icon-button" id="motion-play" aria-label="Воспроизвести анимацию">${icon('play')}${icon('pause')}</button>
            <input type="range" id="motion-seek" aria-label="Позиция в цикле" min="0" step="any" value="0">
            <span id="motion-clock"></span>
          </div>
        </div>
        <div class="canvas-details">
        <details class="math-details" id="math-details"><summary>КАК ПОСТРОЕН ПАТТЕРН ${icon('chevron')}</summary><div class="math-content"><code id="formula"></code><p id="explanation"></p><a href="https://github.com/d3/d3-delaunay" target="_blank" rel="noreferrer">Геометрия: D3 Delaunay</a><span> · </span><a href="https://github.com/mattdesl/canvas-sketch-util" target="_blank" rel="noreferrer">Подход: seeded randomness</a></div></details>
        <details class="studio-drawer" id="studio-drawer">
          <summary>ВАРИАЦИИ ${icon('chevron')}</summary>
          <div class="drawer-actions">
            <button class="text-button" id="refresh-variants">${icon('shuffle')} Обновить вариации</button>
          </div>
          <div class="variations-grid" id="variations-grid"></div>
        </details>
        </div>
      </section>

      <aside id="parameters" class="controls-panel" aria-label="Параметры композиции">
        <div class="panel-heading"><h2><span class="wide-only">ПАРАМЕТРЫ</span><span id="active-family" class="compact-only"></span></h2><div class="inspector-actions"><button class="icon-button" id="generate" aria-keyshortcuts="R" aria-label="Случайные параметры" data-tip="Случайные параметры · R">${icon('shuffle')}<kbd>R</kbd></button><button class="icon-button small" id="reset" aria-label="Сбросить параметры семейства">${icon('reset')}</button></div></div>
        <div class="controls-body">
          <div class="control-section-heading"><h3>Формат холста</h3><span>PX</span></div>
          <div class="format-toolbar" role="group" aria-label="Формат холста">
            ${(['width', 'height'] as const).map((key, i) => `<label class="dimension-field"><span data-scrub="${key}" aria-hidden="true">${i ? 'H' : 'W'}</span><input type="number" id="${key}" min="64" max="16000" step="1" aria-label="${i ? 'Высота' : 'Ширина'}"></label>`).join('')}
            <span class="xy-instructions" id="format-label">Пропорции</span>
            <button class="choice-trigger" id="format-toggle" aria-labelledby="format-label format-value" aria-controls="formats" aria-expanded="false"><span id="format-value"></span>${icon('chevron')}</button>
            <div class="editor-popup choice-list" id="formats" popover="manual" role="group" aria-label="Пропорции">${formats.map(ratio => `<button data-format="${ratio}">${ratio}</button>`).join('')}</div>
          </div>
          <div class="control-section-heading"><h3>ГЕОМЕТРИЯ</h3></div>
          <div id="geometry-controls"></div>
          <div class="control-section-heading"><h3>ЦВЕТ</h3><div class="color-actions"><button class="icon-button" id="palette-toggle" aria-label="Готовые палитры" aria-controls="palettes" aria-expanded="false">${icon('palette')}</button><button class="icon-button" id="random-colors" aria-label="Случайные цвета" data-tip="Случайные цвета · C" aria-keyshortcuts="C">${icon('shuffle')}<kbd>C</kbd></button><button class="icon-button" id="swap-colors" aria-label="Поменять цвета местами">${icon('swap')}</button></div></div>
          <div class="color-fields"><div class="color-field"><span>ФОРМА</span><div><button type="button" class="ink-swatch" id="foreground" aria-label="Цвет формы" aria-expanded="false" aria-controls="color-picker"></button><input id="foreground-hex" aria-label="HEX цвета формы" pattern="#[0-9A-Fa-f]{6}" maxlength="7" spellcheck="false"></div></div><div class="color-field"><span>ФОН</span><div><button type="button" class="ink-swatch" id="background" aria-label="Цвет фона" aria-expanded="false" aria-controls="color-picker"></button><input id="background-hex" aria-label="HEX цвета фона" pattern="#[0-9A-Fa-f]{6}" maxlength="7" spellcheck="false"></div></div></div>
          <fieldset class="editor-popup color-picker" id="color-picker" popover="manual">
            <legend class="xy-instructions">Выбор цвета</legend>
            <div class="picker-heading"><strong id="picker-title"></strong><button class="icon-button" id="picker-close" aria-label="Закрыть">${icon('close')}</button></div>
            <div class="color-plane" id="color-plane" tabindex="0" role="group" aria-label="Насыщенность и яркость" aria-describedby="plane-help"><i aria-hidden="true"></i></div>
            <span class="xy-instructions" id="plane-help">Стрелки меняют насыщенность и яркость. Shift увеличивает шаг.</span>
            <div class="picker-axes">${(['s', 'v'] as const).map((axis, i) => {
              const name = i ? 'Яркость' : 'Насыщенность';
              return `<div class="picker-axis"><label for="picker-${axis}">${name}</label>
                <input type="range" id="picker-${axis}" data-hsv="${axis}" min="0" max="100">
                <label class="range-entry"><input type="number" data-hsv-entry="${axis}" aria-label="${name} · точное значение" min="0" max="100" step="1"><span aria-hidden="true">%</span></label></div>`;
            }).join('')}</div>
            <label class="hue-row"><span>Тон</span><input id="picker-hue" type="range" min="0" max="359" aria-label="Цветовой тон"></label>
            ${['R', 'G', 'B'].map((channel, i) => `<label class="rgb-row"><span>${channel}</span><input type="range" data-rgb="${i}" min="0" max="255" aria-label="${['Красный', 'Зелёный', 'Синий'][i]}"><output></output></label>`).join('')}
            <label class="checkbox-label"><input type="checkbox" id="transparent"><span>Прозрачный фон</span></label>
          </fieldset>
          <div class="editor-popup palettes" id="palettes" popover="manual" role="group" aria-label="Цветовые пары">${PALETTES.map((palette, i) => `<button class="palette" data-palette="${i}" aria-label="Палитра ${palette.name}" style="--swatch-a:${palette.foreground};--swatch-b:${palette.background}"><span></span><span></span></button>`).join('')}</div>
          <details id="motion-panel"><summary>АНИМАЦИЯ ${icon('chevron')}</summary></details>
          <div class="seed-control"><label for="seed">SEED<input id="seed" type="text" maxlength="64" spellcheck="false"></label><button class="icon-button" id="new-seed" aria-label="Новый seed">${icon('shuffle')}</button></div>
        </div>
        <div class="recipe-dock">
            <button class="text-button" id="export-json">${icon('download')} Скачать рецепт</button>
            <button class="text-button" id="import-json">${icon('upload')} Загрузить рецепт</button>
        </div>
        <div class="render-status"><span id="stage-code"></span><span id="dimensions-info"></span><span id="path-info"></span></div>
      </aside>
    </div>

  </main>
  <input type="file" id="recipe-file" accept=".json,application/json" hidden>
  <div class="icon-tooltip" id="icon-tooltip" role="tooltip" popover="manual" hidden></div>
  <div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
`;

// Keep static labels bound to their Russian source when switching in place.
function localizeInterface(root: HTMLElement) {
  const bindings: (() => void)[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    const source = node.textContent!;
    if (/[А-Яа-яЁё]/.test(source)) bindings.push(() => { node.textContent = source.replace(source.trim(), t(source.trim())); });
  }
  for (const element of root.querySelectorAll('[aria-label], [placeholder], [data-tip]')) {
    for (const attr of ['aria-label', 'placeholder', 'data-tip']) {
      const source = element.getAttribute(attr);
      if (!source || !/[А-Яа-яЁё]/.test(source)) continue;
      bindings.push(() => {
        const palette = element.getAttribute('data-palette');
        const text = palette !== null ? `${t('Палитра')} ${t(PALETTES[Number(palette)].name)}`
          : source.split(' · ').map(t).join(' · ');
        element.setAttribute(attr, text);
      });
    }
  }
  return () => bindings.forEach(apply => apply());
}
const accents = ['#FF711C', '#C3FF12', '#00EADC', '#FF65B7', '#FFDF27', '#B794FF'];
const preferredAccent = readStorage('ptrnns:accent');
let accentIndex = typeof preferredAccent === 'string' ? Math.max(0, accents.indexOf(preferredAccent)) : 0;
document.documentElement.style.setProperty('--accent', accents[accentIndex]);
$('.brand').addEventListener('click', () => {
  accentIndex = (accentIndex + 1) % accents.length;
  document.documentElement.style.setProperty('--accent', accents[accentIndex]);
  try { localStorage.setItem('ptrnns:accent', JSON.stringify(accents[accentIndex])); } catch { /* Keep the session accent. */ }
});
const animationPanel = mountAnimationPanel($<HTMLDetailsElement>('#motion-panel'), $('#motion-transport'), {
  preview: presentMotion, clearPreview: clearMotion,
  state: () => state, commit: animation => commit({ animation }), draw: () => renderGeometry(),
  download: (blob, snapshot, format) => download(blob, blob.type, format === 'svg' || format === 'json' ? 'animated.' + format : format, snapshot),
  notify: toast, translate: t, language: () => language,
  exportOptions: Array.from(document.querySelectorAll<HTMLButtonElement>('[data-motion-format]')),
});

const applyChromeLanguage = localizeInterface($('#app'));
function updateLanguage() {
  document.documentElement.lang = language;
  document.title = language === 'ru' ? 'PTRNNS — генератор векторных паттернов' : 'PTRNNS — vector pattern generator';
  applyChromeLanguage();
  localizeArtwork();
  for (const button of document.querySelectorAll<HTMLElement>('[data-language]')) {
    button.setAttribute('aria-pressed', String(button.dataset.language === language));
  }
}
updateLanguage();
$('.language-dock').addEventListener('click', event => {
  const next = (event.target as Element).closest<HTMLElement>('[data-language]')?.dataset.language as Language;
  if (!next) return;
  closePopup(true);
  if (next === language) return;
  finishAdjustment();
  language = next;
  try { localStorage.setItem('ptrnns:language', JSON.stringify(next)); } catch { /* Session preference still applies. */ }
  updateLanguage();
  renderControlFields(); syncControls(); renderLibrary(); renderVariations(); renderArtwork();
});

function toast(message: string, error = false) {
  const el = $('#toast');
  el.textContent = t(message);
  el.classList.toggle('error', error);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, error ? 7000 : 3500);
}

function persist() {
  try { localStorage.setItem(CURRENT_KEY, JSON.stringify(state)); }
  catch { toast('Автосохранение недоступно. Скачайте рецепт JSON.', true); }
  // A link describes the current composition; never leave a stale recipe in the URL.
  if (location.hash.startsWith('#p=')) window.history.replaceState(null, '', location.pathname + location.search);
}

function pushHistory(previous: PatternState) {
  if (JSON.stringify(previous) === JSON.stringify(state)) return;
  history.push(previous);
  if (history.length > 80) history.shift();
  future = [];
}

function finishAdjustment() {
  clearTimeout(wheelTimer);
  wheelTimer = undefined;
  releasePointer();
  if (!adjustmentStart) return;
  pushHistory(adjustmentStart);
  adjustmentStart = null;
  persist();
  syncControls();
  renderVariations();
}

function releasePointer() {
  pendingTouch = null;
  const current = drag;
  drag = null;
  if (!current) return;
  delete current.target.dataset.dragging;
  if (current.target.hasAttribute('data-edge')) {
    delete $('#stage').dataset.resizing;
    lastRulerLayout = '';
    queueArtwork();
  }
  if (current.target.hasPointerCapture(current.pointerId)) current.target.releasePointerCapture(current.pointerId);
}

function cancelAdjustment() {
  if (!adjustmentStart) return;
  clearTimeout(wheelTimer);
  wheelTimer = undefined;
  releasePointer();
  state = adjustmentStart;
  adjustmentStart = null;
  syncControls(true);
  queueArtwork();
}

function beginDrag(event: PointerEvent, target: HTMLElement, move: (event: PointerEvent) => void) {
  event.preventDefault();
  finishAdjustment();
  adjustmentStart = state;
  target.setPointerCapture(event.pointerId);
  target.dataset.dragging = '';
  drag = { target, pointerId: event.pointerId, move };
  move(event);
}

// Defer a touch edit until the finger moves sideways or lifts for a tap.
// Vertical movement stays with the native scroll container.
function beginControlGesture(event: PointerEvent, target: HTMLElement, move: (event: PointerEvent) => void,
  focus = () => target.focus({ preventScroll: true }), tap: typeof move | null = move) {
  if (event.pointerType !== 'touch') {
    focus();
    beginDrag(event, target, move);
    return;
  }
  event.preventDefault();
  finishAdjustment();
  pendingTouch = {
    pointerId: event.pointerId, x: event.clientX, y: event.clientY,
    start: next => beginDrag(next, target, move),
    tap: next => { focus(); tap?.(next); finishAdjustment(); },
  };
}

document.addEventListener('pointermove', event => {
  if (pendingTouch?.pointerId === event.pointerId) {
    const touch = pendingTouch;
    const dx = Math.abs(event.clientX - touch.x), dy = Math.abs(event.clientY - touch.y);
    if (Math.max(dx, dy) < 8) return;
    pendingTouch = null;
    if (dx > dy) touch.start(event);
    return;
  }
  if (drag?.pointerId === event.pointerId) drag.move(event);
});
document.addEventListener('pointerup', event => {
  if (pendingTouch?.pointerId === event.pointerId) {
    const touch = pendingTouch;
    pendingTouch = null;
    touch.tap(event);
    return;
  }
  if (drag?.pointerId !== event.pointerId) return;
  drag.move(event);
  finishAdjustment();
});
for (const name of ['pointercancel', 'lostpointercapture'] as const) {
  document.addEventListener(name, event => {
    if (pendingTouch?.pointerId === event.pointerId) pendingTouch = null;
    if (drag?.pointerId !== event.pointerId) return;
    // Native field internals can lose their implicit capture while our target gains it.
    if (name === 'pointercancel' || (event.target === drag.target && !drag.target.hasPointerCapture(event.pointerId))) cancelAdjustment();
  });
}

function commit(next: Partial<PatternState> | PatternState, all = false) {
  finishAdjustment();
  const previous = state;
  state = normalizeState({ ...state, ...next });
  if (all) animationPanel.rewind();
  pushHistory(previous);
  persist();
  if (all || previous.family !== state.family || previous.noiseBlend !== state.noiseBlend || (Object.keys(PATTERN_OPTIONS) as PatternOption[]).some(key => previous[key] !== state[key])) {
    renderControlFields();
  }
  renderArtwork(); syncControls(); renderVariations();
  if (previous.family !== state.family) syncLibrarySelection();
}

function localizeArtwork() {
  const svg = document.querySelector('#artboard > svg');
  if (!svg) return;
  const family = FAMILIES.find(item => item.id === state.family)!;
  svg.setAttribute('aria-label', t(family.name));
  const title = svg.querySelector('title');
  if (title) title.textContent = `${t(family.name)} / ${state.seed}`;
}

function syncArtworkFrame() {
  const svg = document.querySelector<SVGSVGElement>('#artboard > svg');
  if (!svg) return;
  const frame = svgFrame(state);
  svg.setAttribute('viewBox', frame.viewBox);
  svg.querySelector('[data-field]')?.setAttribute('d', frame.outside ? frame.paper : '');
  svg.querySelector('[data-home]')?.setAttribute('display', frame.outside ? 'none' : 'inline');
  svg.querySelector('[data-paper]')?.setAttribute('d', frame.paper);
  svg.querySelector('metadata')!.textContent = JSON.stringify({ app: 'ptrnns', ...state });
}

function renderArtwork() {
  const board = $('#artboard');
  const family = familyForState(state);
  $('#stage-code').textContent = `${family.code}_${state.seed}`;
  $('#dimensions-info').textContent = `${state.width} × ${state.height} PX`;
  $('#formula').textContent = family.formula;
  $('#explanation').textContent = t(family.description);
  board.classList.toggle('transparent', state.transparent);
  board.classList.toggle('dark-matte', state.transparent && prefersDarkMatte(state.foreground));
  fitArtwork();
  if (animationPanel.refresh()) {
    // Slider edits go straight to the live preview. Build the static base once
    // when motion stops, including any changes made during playback.
    syncArtworkFrame();
    return;
  }
  return renderGeometry();
}

const motionFrames = new MotionFrames();
const motionCanvas = document.createElement('canvas');
motionCanvas.className = 'motion-canvas'; motionCanvas.setAttribute('aria-hidden', 'true');
let motionContext: ImageBitmapRenderingContext | null = null;
let previewBase: PatternState | undefined, previewKeys: ReturnType<typeof activeTracks> = [], previewRotationKey = '';
let originalRotation: { group: SVGGElement; transform: string; key: string } | undefined;
let previewVersion = 0, previewWidth = 1, previewHeight = 1;

function clearMotion() {
  previewVersion++; motionFrames.reset(); motionCanvas.remove(); previewBase = undefined;
  if (originalRotation) {
    originalRotation.group.setAttribute('transform', originalRotation.transform);
    if (originalRotation.group === rotator) displayedGeometry = originalRotation.key;
    originalRotation = undefined;
  }
}

async function presentMotion(base: PatternState, phase: number) {
  if (base !== previewBase) {
    previewBase = base; previewKeys = activeTracks(base);
    previewRotationKey = previewKeys.length === 1 && previewKeys[0] === 'angle' && hasRigidRotation(base)
      ? geometryKey({ ...base, angle: 0 }) : '';
  }
  if (rotator && previewRotationKey && rigidKey === previewRotationKey && displayedGeometry === requestedGeometry) {
    if (originalRotation?.group !== rotator) originalRotation = { group: rotator, transform: rotator.getAttribute('transform')!, key: displayedGeometry };
    rotator.setAttribute('transform', centerTransform + ' rotate(' + samplePosition(base, phase, previewKeys).angle + ')');
    motionCanvas.remove(); return;
  }
  const board = $('#artboard'), version = previewVersion;
  const width = previewWidth, height = previewHeight;
  const bitmap = await motionFrames.render(base, phase, width, height, true);
  if (version !== previewVersion || previewBase !== base) { bitmap?.close(); return; }
  if (!bitmap) {
    await renderGeometry(samplePosition(base, phase, previewKeys), true);
    if (version === previewVersion) motionCanvas.remove();
    return;
  }
  if (motionCanvas.width !== width || motionCanvas.height !== height) { motionCanvas.width = width; motionCanvas.height = height; }
  motionContext ??= motionCanvas.getContext('bitmaprenderer');
  if (motionContext) motionContext.transferFromImageBitmap(bitmap);
  else {
    const ctx = motionCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, width, height); ctx.drawImage(bitmap, 0, 0); bitmap.close();
  }
  if (motionCanvas.parentElement !== board) board.append(motionCanvas);
}

async function renderGeometry(snapshot = state, playback = false) {
  const board = $('#artboard');
  const key = geometryKey(snapshot);
  const rotationKey = hasRigidRotation(snapshot) ? geometryKey({ ...snapshot, angle: 0 }) : '';
  if (rotator && rigidKey && rotationKey === rigidKey && key !== displayedGeometry) {
    renderer.cancel('main'); requestedGeometry = displayedGeometry = key;
    rotator.setAttribute('transform', centerTransform + ' rotate(' + snapshot.angle + ')');
    if (!playback) syncArtworkFrame();
    board.setAttribute('aria-busy', 'false'); return;
  }
  if (key === displayedGeometry) {
    renderer.cancel('main'); requestedGeometry = key;
    if (!playback) syncArtworkFrame();
    board.setAttribute('aria-busy', 'false'); return;
  }
  if (key === requestedGeometry) return;
  requestedGeometry = key;
  board.setAttribute('aria-busy', 'true');
  try {
    const pixels = Math.min(2048, Math.max(512, Math.ceil(Math.max(board.clientWidth, board.clientHeight) * Math.min(devicePixelRatio, 2) * 3)));
    const cacheKey = key + '/' + pixels;
    const cached = motionCache.get(cacheKey);
    const result = cached?.result ?? await renderer.request('main', { ...snapshot, ...INITIAL_FRAME }, 10, pixels);
    if (!result || key !== requestedGeometry) return;
    if (!cached && snapshot !== state) {
      const bytes = result.svg.length * 2 + (result.bitmap?.size ?? 0);
      if (bytes < 12_000_000) {
        motionCache.set(cacheKey, { result, bytes }); motionCacheBytes += bytes;
        while (motionCacheBytes > 12_000_000 || motionCache.size > 120) {
          const [old, entry] = motionCache.entries().next().value!;
          motionCacheBytes -= entry.bytes; motionCache.delete(old);
        }
      }
    }
    const paths = result.paths ?? (result.svg.match(/<path /g) || []).length;
    const dense = Boolean(result.bitmap) || paths > 1200 || result.svg.length > 1_000_000;
    let markup = result.svg, nextUrl = '';
    if (dense) {
      // The worker rasterizes dense geometry; unsupported platforms retain SVG-as-image.
      const max = Math.max(snapshot.width, snapshot.height);
      const w = 1000 * snapshot.width / max, h = 1000 * snapshot.height / max;
      const source = result.svg.replace(/viewBox="[^"]*"/, `viewBox="0 0 ${w} ${h}"`).replace(/<path data-paper=""[^>]*\/>/, '');
      nextUrl = URL.createObjectURL(result.bitmap ?? new Blob([source], { type: 'image/svg+xml' }));
      const image = new Image(); image.src = nextUrl;
      try { await image.decode(); } catch (error) { URL.revokeObjectURL(nextUrl); throw error; }
      if (key !== requestedGeometry) { URL.revokeObjectURL(nextUrl); return; }
      const family = familyForState(snapshot);
      const paper = snapshot.transparent ? '' : `<path data-paper="" fill="${snapshot.background}"/>`;
      const cell = `<image width="${w}" height="${h}" href="${nextUrl}"/>`;
      markup = `<svg xmlns="http://www.w3.org/2000/svg" width="${snapshot.width}" height="${snapshot.height}" role="img" aria-label="${family.name}"><title>${family.name} / ${escapeXml(snapshot.seed)}</title><metadata></metadata>${paper}${continuousField('preview', w, h, cell, svgFrame(snapshot))}</svg>`;
    }
    board.querySelector('svg')?.remove();
    board.insertAdjacentHTML('afterbegin', markup);
    rotator = dense ? null : board.querySelector('g[id$="-cell"] > g > g[transform]');
    centerTransform = rotator?.getAttribute('transform')?.split(' rotate(')[0] ?? '';
    rigidKey = rotationKey;
    localizeArtwork();
    if (artworkUrl) URL.revokeObjectURL(artworkUrl);
    artworkUrl = nextUrl;
    displayedGeometry = key;
    board.dataset.renderMode = result.bitmap ? 'bitmap' : dense ? 'image' : 'inline';
    board.dataset.renderMs = String(Math.round(result.elapsed));
    board.dataset.sourcePaths = String(paths);
    syncArtworkFrame();
    board.setAttribute('aria-busy', 'false');
    $('#path-info').textContent = `${paths} SVG PATH · ${Math.max(1, Math.round(result.elapsed))} MS`;
  } catch (error) {
    if (key !== requestedGeometry) return;
    requestedGeometry = ''; board.setAttribute('aria-busy', 'false');
    toast(error instanceof Error ? error.message : 'Не удалось построить рисунок.', true);
  }
}

function fitArtwork() {
  const viewport = $('#canvas-viewport');
  const ratio = state.width / state.height;
  const width = Math.min(viewport.clientWidth, viewport.clientHeight * ratio);
  const height = width / ratio;
  const scale = Math.min(devicePixelRatio, 2, 1440 / Math.max(1, width, height));
  const pixelsWide = Math.max(1, Math.round(width * scale)), pixelsHigh = Math.max(1, Math.round(height * scale));
  if (previewWidth !== pixelsWide || previewHeight !== pixelsHigh) {
    previewWidth = pixelsWide; previewHeight = pixelsHigh;
    animationPanel.refresh();
  }
  const artboard = $('#artboard');
  artboard.style.width = `${width}px`;
  artboard.style.height = `${height}px`;
  drawRulers(width, height);
  $('#zoom-value').textContent = `${state.zoom}%`;
  $<HTMLButtonElement>('#zoom-out').disabled = state.zoom <= MIN_ZOOM;
  $<HTMLButtonElement>('#zoom-in').disabled = state.zoom >= MAX_ZOOM;
}

function drawRulers(width: number, height: number) {
  const viewport = $('#canvas-viewport');
  const left = viewport.offsetLeft + (viewport.clientWidth - width) / 2;
  const top = viewport.offsetTop + (viewport.clientHeight - height) / 2;
  const layout = [width, height, left, top, state.width, state.height, state.zoom, state.frameX, state.frameY, showRulers].join('/');
  if (layout === lastRulerLayout) return;
  lastRulerLayout = layout;
  const stage = $('#stage');
  stage.style.setProperty('--frame-left', `${left}px`);
  stage.style.setProperty('--frame-top', `${top}px`);
  stage.style.setProperty('--frame-right', `${left + width}px`);
  stage.style.setProperty('--frame-bottom', `${top + height}px`);
  const bounds = frameBounds(state, state.width, state.height);
  for (const horizontal of [true, false]) {
    const ruler = $(horizontal ? '.ruler-top' : '.ruler-left');
    ruler.hidden = !showRulers;
    if (!showRulers) continue;
    ruler.style.left = `${horizontal ? left : left - 26}px`;
    ruler.style.top = `${horizontal ? top - 22 : top}px`;
    ruler.style[horizontal ? 'width' : 'height'] = `${horizontal ? width : height}px`;
    const ticks = horizontal ? rulerTicks(bounds.x, bounds.width, width) : rulerTicks(bounds.y, bounds.height, height);
    const length = horizontal ? width : height;
    ruler.innerHTML = ticks.map(tick => `<i class="${tick.major ? 'major' : ''} ${(100 - tick.position) * length / 100 < 32 ? 'at-end' : ''}" style="--tick:${tick.position}%">${tick.major ? `<span>${tick.value}</span>` : ''}</i>`).join('');
  }
  $('#toggle-rulers').setAttribute('aria-pressed', String(showRulers));
}

// The preview and SVG download use the same viewBox. During a gesture the paths stay in place.
function updateFrame(next: Partial<Framing>) {
  adjustmentStart ??= state;
  state = normalizeState({ ...state, ...next });
  if (cameraFrame) return;
  cameraFrame = requestAnimationFrame(() => {
    cameraFrame = 0;
    syncArtworkFrame();
    fitArtwork();
    animationPanel.refresh();
  });
}

function queueArtwork() {
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => { renderFrame = 0; renderArtwork(); });
}

function renderControlFields() {
  closePopup();
  const family = familyForState(state);
  const labels: Record<PatternOption, Record<string, string>> = {
    lineShape: { organic: 'Органика', loops: 'Петли', spiral: 'Спираль', wave: 'Волна', ribbon: 'Лента' },
    lineEnds: { bleed: 'За краями', free: 'Свободные' },
    rasterMode: { halftone: 'Растр', dither: 'Дизеринг', glyphs: 'Символы', blocks: 'Блоки' },
    rasterShape: { circle: 'Круг', square: 'Квадрат', cross: 'Крест', diamond: 'Ромб', ellipse: 'Эллипс' },
    rasterField: { noise: 'Шум', wave: 'Поток' }, radialShape: { rounded: 'Круг → ромб', square: 'Квадрат' }, stripeField: { wave: 'Волна', noise: 'Шум' },
  };
  const choices: [PatternOption, string][] = state.family === 'noiseHalftone'
    ? [['rasterMode', 'Заполнение'], ...(state.rasterMode === 'glyphs' ? [] : [['rasterShape', 'Форма']] as [PatternOption, string][]), ['rasterField', 'Поле']]
    : state.family === 'radialMorph' ? [['radialShape', 'Форма']]
    : state.family === 'dashFields' ? [['stripeField', 'Поле толщины']]
    : state.family === 'lineGenerator' ? [['lineShape', 'Форма линии'], ['lineEnds', 'Концы линии']] : [];
  const choice = (key: PatternOption | 'noiseBlend', label: string, options: readonly string[], names: Record<string, string>) => {
    const id = key === 'noiseBlend' ? 'noise-blend' : key;
    return `<div class="pattern-option"><span id="${id}-label">${t(label)}</span>
      <button id="${id}" class="choice-trigger" data-choice="${key}" aria-labelledby="${id}-label ${id}-value" aria-controls="${id}-options" aria-expanded="false"><span id="${id}-value">${t(names[state[key]])}</span>${icon('chevron')}</button>
      <div class="editor-popup choice-list" popover="manual" id="${id}-options" role="group" aria-labelledby="${id}-label">
      ${options.map(value => `<button data-value="${value}" aria-pressed="${state[key] === value}">${t(names[value])}</button>`).join('')}</div></div>`;
  };
  const selectors = choices.map(([key, label]) => choice(key, label, PATTERN_OPTIONS[key], labels[key])).join('');

  const fields: [NumericParam, string, string][] = [
    ['density', state.family === 'lineGenerator' ? 'Опорные точки' : 'Плотность', ''], ['weight', 'Толщина', '%'], ['distortion', family.controls[0], '%'],
    ['rhythm', family.controls[1], ''], ['angle', 'Поворот', '°'], ['size', 'Размер элемента', '%'], ['phase', 'Фаза', '%'], ['chaos', 'Хаос', '%'],
  ];
  const field = ([key, name, unit]: [NumericParam, string, string]) => {
    const isAnchorCount = state.family === 'lineGenerator' && key === 'density';
    const [valueMin, entryMax] = VALUE_LIMITS[key];
    const entryMin = isAnchorCount ? 2 : valueMin;
    const [min, max] = isAnchorCount ? [entryMin, entryMax] : LIMITS[key];
    const step = key === 'gradientMultiplier' ? 0.01 : 1;
    return `<div class="range-control">
      <label class="range-track" for="${key}"><span id="${key}-label">${t(name)}</span><input type="range" id="${key}" aria-labelledby="${key}-label" data-param="${key}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${state[key]}"></label>
      <label class="range-entry"><input type="number" id="${key}-value" data-number-param="${key}" aria-label="${t(name)}, ${t('точное значение')}" min="${entryMin}" max="${entryMax}" step="${step}" value="${state[key]}"><span aria-hidden="true">${unit}</span></label>
    </div>`;
  };
  const axes: [NumericParam, string][] = family.focus
    ? [['focusX', 'Фокус X'], ['focusY', 'Фокус Y']]
    : [['angle', 'Поворот, °'], ['size', 'Размер, %']];
  const xyTitle = family.focus ? 'Фокус' : 'Поворот и размер';
  const xyField = ([key, name]: [NumericParam, string]) => `<label><span data-scrub="${key}">${t(name)}</span><input type="number" id="${key}" data-xy-param="${key}" min="${VALUE_LIMITS[key][0]}" max="${VALUE_LIMITS[key][1]}" step="1" value="${state[key]}"></label>`;
  const pad = (id: string, title: string, axes: [NumericParam, string][], invertY = false) => {
    if (compactEditor.matches) {
      const mobileAxes = axes.map(([key, label]) => {
        const [name, unit = '%'] = label.split(', ');
        return field([key, name, unit]);
      }).join('');
      return `<div class="axis-ranges" id="${id}-axes">${mobileAxes}</div>`;
    }
    return `
    <div class="xy-control">
      <div class="xy-pad" id="${id}" role="group" tabindex="0" aria-label="${t(title)}" aria-describedby="xy-instructions" data-x="${axes[0][0]}" data-y="${axes[1][0]}" data-invert-y="${invertY}">
        <span class="xy-marker" aria-hidden="true"></span>
      </div>
      <div class="xy-fields">${axes.map(xyField).join('')}</div>
    </div>`;
  };
  const gradientNames = { weight: 'Толщина', distortion: family.controls[0] };
  $('#geometry-controls').innerHTML = selectors + fields.slice(0, family.focus ? 6 : 4).map(field).join('') + `
    <span class="xy-instructions" id="xy-instructions">Стрелки перемещают маркер. Shift увеличивает шаг, Esc отменяет перемещение.</span>
    ${pad('xy-pad', xyTitle, axes)}
    ${fields.slice(6).map(field).join('')}
    ${state.family === 'lineGenerator' ? field(['lineSmoothness', 'Сглаживание', '%']) : ''}
    ${family.noise ? `<details class="noise-controls" ${noiseOpen ? 'open' : ''}><summary>ШУМОВОЕ ПОЛЕ ${icon('chevron')}</summary>
      ${choice('noiseBlend', 'Наложение', NOISE_BLENDS, { mix: 'Смешивание', multiply: 'Умножение', difference: 'Разница', screen: 'Экран' })}
      ${([['noiseScale', 'Масштаб шума', ''], ['noiseDetail', 'Слои детализации', ''], ['noiseMix', 'Второе поле', '%'], ['noiseWarp', 'Деформация поля', '%'], ['noiseContrast', 'Контраст поля', '%']] as [NumericParam, string, string][]).map(field).join('')}
    </details>` : ''}
    <div class="gradient-heading">
      <button id="gradient-toggle" aria-controls="gradient-fields" aria-expanded="false">ГРАДИЕНТ ${icon('chevron')}</button></div>
    <div id="gradient-fields" hidden>
      <fieldset class="gradient-targets"><legend>Параметры градиента</legend>
        ${GRADIENT_TARGETS.map(target => `<label class="checkbox-label"><input type="checkbox" data-gradient-target="${target}"><span>${t(gradientNames[target])}</span></label>`).join('')}
      </fieldset>
      ${pad('gradient-pad', 'Угол и сила градиента', [['gradientAngle', 'Угол, °'], ['gradientStrength', 'Сила, %']], true)}
      ${field(['gradientMultiplier', 'Множитель', '×'])}
    </div>`;
  localizeInterface($('#geometry-controls'))();
}

function syncControls(forceNumericValues = false) {
  animationPanel.sync();
  $('#active-family').textContent = t(familyForState(state).name);
  syncColorPicker();
  $('#gradient-toggle').setAttribute('aria-expanded', String(state.gradientEnabled));
  $("#gradient-fields").hidden = !state.gradientEnabled;
  for (const key of ['seed', 'width', 'height'] as const) {
    const input = $<HTMLInputElement>(`#${key}`);
    if (input.value !== String(state[key])) input.value = String(state[key]);
  }
  $<HTMLInputElement>('#foreground-hex').value = state.foreground;
  $<HTMLInputElement>('#background-hex').value = state.background;
  $<HTMLInputElement>('#transparent').checked = state.transparent;
  document.querySelectorAll<HTMLInputElement>('[data-param]').forEach(input => {
    const value = state[input.dataset.param as NumericParam];
    input.value = String(value);
    const formatted = `${value}${input.dataset.unit}`;
    const entry = $<HTMLInputElement>(`#${input.id}-value`);
    if (forceNumericValues || drag || document.activeElement !== entry) entry.value = String(value);
    input.setAttribute('aria-valuetext', formatted);
    const position = (Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min));
    input.parentElement!.style.setProperty('--range-progress', `${position * 100}%`);
  });
  document.querySelectorAll<HTMLInputElement>('[data-gradient-target]').forEach(input => {
    input.checked = state.gradientTargets.includes(input.dataset.gradientTarget as GradientTarget);
    input.disabled = input.checked && state.gradientTargets.length === 1;
  });
  const gradientAxes = document.getElementById('gradient-pad-axes') ?? $('#gradient-pad').parentElement!;
  gradientAxes.hidden = state.gradientTargets.length === 0;
  document.querySelectorAll<HTMLElement>('.xy-pad').forEach(pad => {
    for (const axis of ['x', 'y'] as const) {
      const key = pad.dataset[axis] as NumericParam;
      const [min, max] = LIMITS[key];
      const value = state[key];
      const fraction = Math.max(0, Math.min(1, (value - min) / (max - min)));
      const position = axis === 'y' && pad.dataset.invertY === 'true' ? 1 - fraction : fraction;
      pad.style.setProperty(`--xy-${axis}`, `${position * 100}%`);
      const field = $<HTMLInputElement>(`#${key}`);
      if (forceNumericValues || drag || document.activeElement !== field) field.value = String(value);
    }
  });
  document.querySelectorAll<HTMLButtonElement>('[data-palette]').forEach(button => {
    const palette = PALETTES[Number(button.dataset.palette)];
    const active = palette.foreground === state.foreground && palette.background === state.background;
    button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active));
  });
  let currentFormat = t('Свой');
  document.querySelectorAll<HTMLButtonElement>('[data-format]').forEach(button => {
    const [w, h] = button.dataset.format!.split(':').map(Number);
    const active = Math.abs(state.width * h - state.height * w) <= Math.max(w, h) / 2;
    if (active) currentFormat = button.dataset.format!;
    button.classList.toggle('selected', active); button.setAttribute('aria-pressed', String(active));
  });
  $('#format-toggle span').textContent = currentFormat;
  $<HTMLButtonElement>('#undo').disabled = history.length === 0;
  $<HTMLButtonElement>('#redo').disabled = future.length === 0;
  $('#saved-count').textContent = String(saved.length).padStart(2, '0');
  $<HTMLButtonElement>('#save').classList.toggle('is-saved', saved.some(item => JSON.stringify(item.state) === JSON.stringify(state)));
}

const thumbnailCache = new PreviewCache();
let thumbnailSerial = 0;
const thumbnailStates = new Map<string, PatternState>();
const thumbnailUrls = new Map<HTMLImageElement, string>();
const thumbnailObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const image = entry.target as HTMLImageElement;
    thumbnailObserver.unobserve(image);
    void loadThumbnail(image);
  }
}, { rootMargin: '100px' });

async function loadThumbnail(image: HTMLImageElement) {
  const key = image.dataset.thumbnail!;
  const value = thumbnailStates.get(key);
  if (!value) return;
  const cacheKey = JSON.stringify(value);
  try {
    let svg = thumbnailCache.get(cacheKey);
    if (!svg) {
      const result = await renderer.request(key, value, -1);
      if (!result || !image.isConnected) return;
      svg = result.svg; thumbnailCache.set(cacheKey, svg);
    }
    if (!image.isConnected) return;
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    thumbnailUrls.set(image, url); image.src = url;
  } catch { /* Keep the palette placeholder; the composition remains selectable. */ }
}

function thumbnail(value: PatternState) {
  const key = `thumb-${++thumbnailSerial}`;
  // Cap dense lattices. A single curve needs every anchor to keep its shape.
  const preview = value.family === 'lineGenerator' ? value
    : { ...value, density: Math.min(24, value.density), size: Math.max(80, value.size) };
  const max = Math.max(value.width, value.height);
  thumbnailStates.set(key, normalizeState({ ...preview, width: Math.max(64, Math.round(value.width / max * 320)), height: Math.max(64, Math.round(value.height / max * 320)) }));
  return `<img data-thumbnail="${key}" alt="" decoding="async" style="background:${value.background}">`;
}
function observeThumbnails(container: HTMLElement) {
  container.querySelectorAll<HTMLImageElement>('img[data-thumbnail]').forEach(image => thumbnailObserver.observe(image));
}
function clearThumbnails(container: HTMLElement) {
  container.querySelectorAll<HTMLImageElement>('img[data-thumbnail]').forEach(image => {
    thumbnailObserver.unobserve(image); renderer.cancel(image.dataset.thumbnail!);
    thumbnailStates.delete(image.dataset.thumbnail!);
    const url = thumbnailUrls.get(image);
    if (url) URL.revokeObjectURL(url);
    thumbnailUrls.delete(image);
  });
}
function familyThumbnail(family: FamilyId) {
  return thumbnail(selectFamily({ ...DEFAULT_STATE, width: 400, height: 250 }, family));
}

function syncLibrarySelection() {
  document.querySelectorAll<HTMLButtonElement>('[data-family]').forEach(button => {
    const selected = button.dataset.family === state.family;
    button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected));
  });
}

function renderLibrary() {
  const library = $('#pattern-library');
  clearThumbnails(library);
  const focused = library.contains(document.activeElement) ? document.activeElement as HTMLElement : null;
  const focusAttribute = ['data-family', 'data-load', 'data-delete'].find(key => focused?.hasAttribute(key));
  const query = search.trim().toLocaleLowerCase('ru');
  if (view === 'library') {
    const filtered = FAMILIES.filter(f => {
      const names = [f.name, f.code, f.id, f.description, ...(f.aliases ?? [])];
      return names.some(name => [name, translate('en', name)].some(text => text.toLocaleLowerCase(language).includes(query)));
    });
    $('#library-count').textContent = String(filtered.length).padStart(2, '0');
    $('#pattern-library').innerHTML = filtered.map((family) => `<button class="pattern-card ${state.family === family.id ? 'selected' : ''}" data-family="${family.id}" aria-pressed="${state.family === family.id}"><span class="pattern-thumb" aria-hidden="true">${familyThumbnail(family.id)}</span><span class="pattern-card-label"><span>${t(family.name)}</span></span></button>`).join('') || `<p class="empty-state">${t('Ничего не найдено.')}<br>${t('Попробуйте другое название.')}</p>`;
  } else {
    const filtered = saved.filter(item => `${t(FAMILIES.find(f => f.id === item.state.family)!.name)} ${item.state.seed}`.toLocaleLowerCase('ru').includes(query));
    $('#library-count').textContent = String(filtered.length).padStart(2, '0');
    $('#pattern-library').innerHTML = filtered.map((item, i) => `<div class="saved-card"><button class="pattern-card" data-load="${escapeXml(item.id)}"><span class="pattern-thumb" aria-hidden="true">${thumbnail(item.state)}</span><span class="pattern-card-label"><span>${escapeXml(item.state.seed)}</span></span></button><button class="delete-saved" data-delete="${escapeXml(item.id)}" aria-label="${t('Удалить вариант')} ${escapeXml(item.state.seed)}">${icon('close')}</button></div>`).join('') || `<div class="empty-state"><span class="empty-symbol">[ + ]</span>${t('Здесь будут ваши варианты.')}<br><br>${t('Нажмите «Сохранить», чтобы оставить текущую композицию.')}</div>`;
  }
  observeThumbnails(library);
  if (focusAttribute) {
    const selector = `[${focusAttribute}="${CSS.escape(focused!.getAttribute(focusAttribute)!)}"]`;
    const replacement = library.querySelector<HTMLButtonElement>(selector) || library.querySelector<HTMLButtonElement>('button');
    (replacement || $('#save')).focus({ preventScroll: true });
  }
}

function renderVariations() {
  if (!$<HTMLDetailsElement>('#studio-drawer').open) { clearThumbnails($('#variations-grid')); $('#variations-grid').innerHTML = ''; return; }
  clearThumbnails($('#variations-grid'));
  const focusedIndex = (document.activeElement as HTMLElement | null)?.dataset.variant;
  variants = Array.from({ length: 6 }, (_, i) => makeVariation(state, `${state.seed.split(':')[0].slice(0, 30)}:v${variationBatch}-${i + 1}`));
  $('#variations-grid').innerHTML = variants.map((variant, i) => `<button class="variation" data-variant="${i}" aria-label="${t('Применить вариацию')} ${i + 1}"><span class="variation-art" aria-hidden="true">${thumbnail(variant)}</span><span class="variation-caption"><span>${String(i + 1).padStart(2, '0')} <span class="variation-seed">/ ${escapeXml(variant.seed)}</span></span>${icon('arrow')}</span></button>`).join('');
  observeThumbnails($('#variations-grid'));
  if (focusedIndex !== undefined) $<HTMLButtonElement>(`[data-variant="${focusedIndex}"]`).focus({ preventScroll: true });
}

function newSeed() {
  return crypto.getRandomValues(new Uint32Array(1))[0].toString(36).toUpperCase();
}

function undo(redo = false) {
  finishAdjustment();
  const next = (redo ? future : history).pop();
  if (!next) return;
  (redo ? history : future).push(state);
  state = next;
  animationPanel.rewind();
  persist(); renderControlFields(); renderArtwork(); syncControls(); renderLibrary(); renderVariations();
}

function writeSaved(next: SavedPattern[]) {
  try { localStorage.setItem(SAVED_KEY, JSON.stringify(next)); saved = next; syncControls(); renderLibrary(); return true; }
  catch { toast('Не удалось сохранить: хранилище браузера заполнено или недоступно. Скачайте рецепт JSON.', true); return false; }
}

function saveCurrent() {
  finishAdjustment();
  if (saved.some(item => JSON.stringify(item.state) === JSON.stringify(state))) { toast('Этот вариант уже сохранён.'); return; }
  if (saved.length >= 64) { toast('Сохранено 64 варианта. Скачайте рецепты и удалите ненужные, чтобы добавить новый.', true); return; }
  if (writeSaved([{ id: crypto.randomUUID(), state: { ...state } }, ...saved])) toast('Вариант сохранён в этом браузере.');
}

function download(content: string | Blob, type: string, extension: string, snapshot = state) {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `ptrnns-${snapshot.family}-${snapshot.seed.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}.${extension}`;
  document.body.append(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function downloadSvg() {
  finishAdjustment();
  const snapshot = state;
  const button = $<HTMLButtonElement>('#export-svg');
  if (button.disabled) return;
  button.disabled = true;
  try {
    const result = await renderer.request('export', snapshot, 20);
    if (result) {
      download('<?xml version="1.0" encoding="UTF-8"?>\n' + result.svg, 'image/svg+xml;charset=utf-8', 'svg', snapshot);
      toast(language === 'en' ? `SVG ${snapshot.width} × ${snapshot.height} ready. All elements are vector.` : `SVG ${snapshot.width} × ${snapshot.height} готов. Все элементы — векторные.`);
    }
  } catch { toast('Не удалось экспортировать SVG. Попробуйте ещё раз.', true); }
  finally { button.disabled = false; }
}

$('#geometry-controls').addEventListener('input', event => {
  const input = event.target as HTMLInputElement;
  if (!input.dataset.param) return;
  adjustmentStart ??= { ...state };
  state = normalizeState({ ...state, [input.dataset.param]: Number(input.value) });
  syncControls(); queueArtwork();
});
$('#geometry-controls').addEventListener('change', finishAdjustment);

const geometryControls = $('#geometry-controls');
geometryControls.addEventListener('toggle', event => {
  const details = event.target as HTMLDetailsElement;
  if (details.matches('.noise-controls')) noiseOpen = details.open;
}, true);
const unitFraction = (value: number) => Math.max(0, Math.min(1, value));
const xyKeys = {
  ArrowLeft: ['x', -1], ArrowRight: ['x', 1],
  ArrowUp: ['y', -1], ArrowDown: ['y', 1],
} as const;

function updateXY(values: Partial<PatternState>) {
  adjustmentStart ??= state;
  state = normalizeState({ ...state, ...values });
  syncControls();
  queueArtwork();
}

$('.controls-body').addEventListener('pointerdown', event => {
  const target = event.target as HTMLElement;
  const scrub = target.closest<HTMLElement>('[data-scrub]') ?? target.closest<HTMLElement>('.dimension-field input');
  if (!scrub || event.button !== 0 || !event.isPrimary || drag) return;
  const key = (scrub.dataset.scrub || scrub.id) as NumericParam | 'width' | 'height';
  const startX = event.clientX, value = state[key];
  const input = $<HTMLInputElement>(`#${key}`);
  const focusInput = () => {
    input.focus({ preventScroll: true });
    if (key === 'width' || key === 'height') input.select();
  };
  beginControlGesture(event, scrub, e => {
    const next = value + Math.round(e.clientX - startX);
    if (state[key] !== next) updateXY({ [key]: next });
  }, focusInput, null);
});

geometryControls.addEventListener('pointerdown', event => {
  if (event.button !== 0 || !event.isPrimary || drag) return;
  const target = event.target as HTMLElement;
  const range = target.closest<HTMLElement>('.range-track');
  if (range) {
    const input = range.querySelector('input')!;
    const key = input.dataset.param as NumericParam;
    const min = Number(input.min), max = Number(input.max);
    const bounds = range.getBoundingClientRect();
    beginControlGesture(event, input, e => updateXY({ [key]: min + (max - min) * unitFraction((e.clientX - bounds.left) / bounds.width) }));
    return;
  }
  const pad = target.closest<HTMLElement>('.xy-pad');
  if (!pad) return;
  const bounds = pad.getBoundingClientRect();
  const x = pad.dataset.x as NumericParam, y = pad.dataset.y as NumericParam;
  const [minX, maxX] = LIMITS[x], [minY, maxY] = LIMITS[y];
  const move = (e: PointerEvent) => {
    const yFraction = unitFraction((e.clientY - bounds.top) / bounds.height);
    updateXY({
      [x]: minX + (maxX - minX) * unitFraction((e.clientX - bounds.left) / bounds.width),
      [y]: minY + (maxY - minY) * (pad.dataset.invertY === 'true' ? 1 - yFraction : yFraction),
    });
  };
  if (event.pointerType === 'touch' && target.closest('.xy-marker')) {
    pad.focus({ preventScroll: true });
    beginDrag(event, pad, move);
  } else {
    beginControlGesture(event, pad, move);
  }
});
geometryControls.addEventListener('keydown', event => {
  const target = event.target as HTMLElement;
  if (event.key === 'Enter' && target.matches('input[type="number"]')) {
    target.blur();
    return;
  }
  if (!target.matches('.xy-pad')) return;
  if (event.key === 'Escape') {
    cancelAdjustment();
    return;
  }
  if (!Object.hasOwn(xyKeys, event.key) || event.ctrlKey || event.metaKey || event.altKey || drag) return;
  event.preventDefault();
  const [axis, direction] = xyKeys[event.key as keyof typeof xyKeys];
  const key = target.dataset[axis] as NumericParam;
  const sign = axis === 'y' && target.dataset.invertY === 'true' ? -direction : direction;
  updateXY({ [key]: state[key] + sign * (event.shiftKey ? 10 : 1) });
});
geometryControls.addEventListener('keyup', event => {
  if ((event.target as HTMLElement).matches('.xy-pad') && !drag && Object.hasOwn(xyKeys, event.key)) finishAdjustment();
});
geometryControls.addEventListener('focusout', event => {
  if ((event.target as HTMLElement).matches('.xy-pad') && !drag) finishAdjustment();
});
geometryControls.addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  const key = (input.dataset.numberParam || input.dataset.xyParam) as NumericParam | undefined;
  if (!key) return;
  const { min, max } = input;
  if (Number.isFinite(input.valueAsNumber) && input.validity.valid) commit({ [key]: input.valueAsNumber });
  else toast(language === 'en' ? `Enter a number from ${min} to ${max} in steps of ${input.step}.` : `Введите число от ${min} до ${max} с шагом ${input.step}.`, true);
  input.value = String(state[key]);
});

$('#pattern-library').addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button');
  if (!button) return;
  if (button.dataset.family) commit(selectFamily(state, button.dataset.family as FamilyId), true);
  if (button.dataset.load) { const item = saved.find(item => item.id === button.dataset.load); if (item) { commit(item.state, true); toast('Сохранённый вариант открыт.'); } }
  if (button.dataset.family || button.dataset.load) showParameters();
  if (button.dataset.delete) { if (writeSaved(saved.filter(item => item.id !== button.dataset.delete))) toast('Вариант удалён из сохранённых.'); }
});
$('#variations-grid').addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-variant]');
  if (button) commit(variants[Number(button.dataset.variant)]);
});
const showParameters = setupMobileWorkspace(() => view, next => {
  if (compactEditor.matches) animationPanel.stop();
  view = next;
  search = '';
  $<HTMLInputElement>('#pattern-search').value = '';
  renderLibrary();
});
$('#pattern-search').addEventListener('input', event => { search = (event.target as HTMLInputElement).value; renderLibrary(); });
compactEditor.addEventListener('change', () => {
  if (compactEditor.matches && $('.editor-grid').dataset.panel === 'library') animationPanel.stop();
  finishAdjustment();
  renderControlFields();
  syncControls(true);
});
const seedInput = $<HTMLInputElement>('#seed');
seedInput.addEventListener('input', () => {
  const seed = seedInput.value.trim();
  if (!seed) return;
  adjustmentStart ??= state;
  state = normalizeState({ ...state, seed, seedStyle: 'structural' });
  queueArtwork();
});
seedInput.addEventListener('change', () => {
  if (!seedInput.value.trim()) {
    cancelAdjustment();
    syncControls();
    toast('Введите непустой seed.', true);
    return;
  }
  finishAdjustment();
});
seedInput.addEventListener('keydown', e => {
  if (e.key === 'Enter' && !e.isComposing) seedInput.blur();
});
for (const key of ['foreground', 'background'] as const) {
  $(`#${key}`).addEventListener('click', () => {
    pickerTarget = key;
    syncColorPicker();
    togglePopup($(`#${key}`), $('#color-picker'), $(compactEditor.matches ? '#picker-s' : '#color-plane'));
  });
  $(`#${key}-hex`).addEventListener('change', event => {
    const value = (event.target as HTMLInputElement).value;
    if (!/^#[0-9a-f]{6}$/i.test(value)) { toast('Цвет задаётся в формате #RRGGBB.', true); syncControls(); return; }
    commit({ [key]: value });
  });
}
let pickerTarget: 'foreground' | 'background' = 'foreground';
const pickerColors: Record<'foreground' | 'background', HSV> = {
  foreground: { h: 0, s: 0, v: 1 }, background: { h: 0, s: 0, v: 1 },
};
function syncColorPicker() {
  for (const key of ['foreground', 'background'] as const) {
    const swatch = $(`#${key}`);
    swatch.style.backgroundColor = state[key];
    swatch.classList.toggle('is-transparent', key === 'background' && state.transparent);
  }
  const hex = state[pickerTarget];
  let hsv = pickerColors[pickerTarget];
  if (writeHSV(hsv) !== hex) hsv = pickerColors[pickerTarget] = readHSV(hex, hsv);
  const plane = $('#color-plane');
  plane.style.setProperty('--hue', String(hsv.h));
  plane.style.setProperty('--saturation', hsv.s * 100 + '%');
  plane.style.setProperty('--brightness', (1 - hsv.v) * 100 + '%');
  plane.setAttribute('aria-label', t('Насыщенность') + ' ' + Math.round(hsv.s * 100) + '%, ' + t('Яркость') + ' ' + Math.round(hsv.v * 100) + '%');
  $<HTMLInputElement>('#picker-hue').value = String(Math.round(hsv.h));
  for (const axis of ['s', 'v'] as const) {
    const value = String(Math.round(100 * hsv[axis]));
    const range = $<HTMLInputElement>(`#picker-${axis}`), entry = $<HTMLInputElement>(`[data-hsv-entry="${axis}"]`);
    range.value = value;
    range.setAttribute('aria-valuetext', value + '%');
    if (document.activeElement !== entry) entry.value = value;
  }
  $('#transparent').parentElement!.hidden = pickerTarget !== 'background';
  $('#picker-title').textContent = t(pickerTarget === 'foreground' ? 'Цвет формы' : 'Цвет фона') + ' / ' + hex;
  for (const input of document.querySelectorAll<HTMLInputElement>('[data-rgb]')) {
    const index = Number(input.dataset.rgb) * 2 + 1;
    const value = parseInt(hex.slice(index, index + 2), 16);
    input.value = String(value);
    input.nextElementSibling!.textContent = String(value);
    input.style.setProperty('--from', hex.slice(0, index) + '00' + hex.slice(index + 2));
    input.style.setProperty('--to', hex.slice(0, index) + 'FF' + hex.slice(index + 2));
  }
}
function changeHSV(change: Partial<HSV>) {
  const color = { ...pickerColors[pickerTarget], ...change };
  pickerColors[pickerTarget] = color;
  updateXY({ [pickerTarget]: writeHSV(color) });
}
$('#picker-close').addEventListener('click', () => closePopup(true));
$('#picker-hue').addEventListener('input', e => changeHSV({ h: (e.target as HTMLInputElement).valueAsNumber }));
$('#color-plane').addEventListener('pointerdown', e => {
  if (e.button !== 0 || !e.isPrimary || drag) return;
  const plane = $('#color-plane'), box = plane.getBoundingClientRect();
  plane.focus({ preventScroll: true });
  beginDrag(e, plane, move => changeHSV({
    s: unitFraction((move.clientX - box.left) / box.width),
    v: 1 - unitFraction((move.clientY - box.top) / box.height),
  }));
});
$('#color-plane').addEventListener('keydown', e => {
  if (!Object.hasOwn(xyKeys, e.key) || e.ctrlKey || e.metaKey || e.altKey || drag) return;
  e.preventDefault();
  const [axis, direction] = xyKeys[e.key as keyof typeof xyKeys];
  const { s, v } = pickerColors[pickerTarget];
  const delta = direction * (e.shiftKey ? 0.1 : 0.01);
  changeHSV(axis === 'x' ? { s: unitFraction(s + delta) } : { v: unitFraction(v - delta) });
});
$('#color-plane').addEventListener('keyup', e => { if (Object.hasOwn(xyKeys, e.key)) finishAdjustment(); });
$('#color-plane').addEventListener('blur', () => { if (!drag) finishAdjustment(); });
$('#color-picker').addEventListener('input', event => {
  const input = event.target as HTMLInputElement;
  if (input.dataset.hsv) { changeHSV({ [input.dataset.hsv]: input.valueAsNumber / 100 }); return; }
  if (input.dataset.rgb === undefined) return;
  const index = Number(input.dataset.rgb) * 2 + 1;
  const hex = state[pickerTarget];
  adjustmentStart ??= state;
  state = { ...state, [pickerTarget]: hex.slice(0, index) + Number(input.value).toString(16).toUpperCase().padStart(2, '0') + hex.slice(index + 2) };
  syncControls(); queueArtwork();
});
$('#color-picker').addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  const axis = input.dataset.hsvEntry as 's' | 'v' | undefined;
  if (axis) {
    if (Number.isFinite(input.valueAsNumber) && input.validity.valid) changeHSV({ [axis]: input.valueAsNumber / 100 });
    else toast(language === 'en' ? 'Enter a whole percentage from 0 to 100.' : 'Введите целое число от 0 до 100%.', true);
    input.value = String(Math.round(pickerColors[pickerTarget][axis] * 100));
  }
  finishAdjustment();
});
$('#color-picker').addEventListener('keydown', event => {
  const input = event.target as HTMLInputElement;
  if (event.key === 'Enter' && input.dataset.hsvEntry) input.blur();
});
function toggleChoices(trigger: HTMLElement, panel: HTMLElement) {
  const selected = panel.querySelector<HTMLElement>('[aria-pressed="true"]');
  togglePopup(trigger, panel, selected ?? undefined);
}
$('#palette-toggle').addEventListener('click', () => toggleChoices($('#palette-toggle'), $('#palettes')));
$('#format-toggle').addEventListener('click', () => toggleChoices($('#format-toggle'), $('#formats')));
geometryControls.addEventListener('click', event => {
  const target = event.target as HTMLElement;
  const trigger = target.closest<HTMLElement>('[data-choice]');
  if (trigger) {
    toggleChoices(trigger, $(`#${trigger.getAttribute('aria-controls')}`));
    return;
  }
  const item = target.closest<HTMLElement>('[data-value]');
  const owner = item?.closest('.pattern-option')?.querySelector<HTMLElement>('[data-choice]');
  if (!item || !owner) return;
  closePopup();
  commit({ [owner.dataset.choice!]: item.dataset.value });
  $(`#${owner.id}`).focus({ preventScroll: true });
});
$('#palettes').addEventListener('click', event => {
  const button = (event.target as Element).closest<HTMLButtonElement>('[data-palette]');
  if (!button) return;
  commit(PALETTES[Number(button.dataset.palette)]);
  closePopup(true);
});
document.querySelectorAll<HTMLButtonElement>('[data-format]').forEach(button => button.addEventListener('click', () => {
  const [w, h] = button.dataset.format!.split(':').map(Number);
  closePopup(true);
  const longest = Math.max(state.width, state.height, 64 * Math.max(w, h) / Math.min(w, h));
  commit({ width: Math.round(longest * w / Math.max(w, h)), height: Math.round(longest * h / Math.max(w, h)) });
}));
$('.format-toolbar').addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.target.blur();
});
for (const key of ['width', 'height'] as const) $(`#${key}`).addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  if (!input.validity.valid || !input.value) { toast('Размер должен быть целым числом от 64 до 16000 px.', true); syncControls(); return; }
  commit({ [key]: Number(input.value) });
});
$('#geometry-controls').addEventListener('change', event => {
  const input = event.target as HTMLInputElement;
  if (input.dataset.gradientTarget) {
    const targets = GRADIENT_TARGETS.filter(target => target === input.dataset.gradientTarget ? input.checked : state.gradientTargets.includes(target));
    commit({ gradientTargets: targets });
  }
});
geometryControls.addEventListener('click', event => {
  if (!(event.target as Element).closest('#gradient-toggle')) return;
  commit({ gradientEnabled: !state.gradientEnabled });
});
$('#transparent').addEventListener('change', event => commit({ transparent: (event.target as HTMLInputElement).checked }));
$('#new-seed').addEventListener('click', () => commit({ seed: newSeed(), seedStyle: 'structural' }));
$('#generate').addEventListener('click', () => commit(randomizeParameters(state, newSeed())));
$('#refresh-variants').addEventListener('click', () => { variationBatch++; renderVariations(); });
$('#studio-drawer').addEventListener('toggle', renderVariations);
$('#reset').addEventListener('click', () => commit(selectFamily({
  ...state, phase: DEFAULT_STATE.phase, size: DEFAULT_STATE.size, animation: DEFAULT_STATE.animation,
  gradientEnabled: DEFAULT_STATE.gradientEnabled, gradientStrength: DEFAULT_STATE.gradientStrength,
  gradientAngle: DEFAULT_STATE.gradientAngle, gradientMultiplier: DEFAULT_STATE.gradientMultiplier, gradientTargets: DEFAULT_STATE.gradientTargets,
}, state.family), true));
$('#random-colors').addEventListener('click', () => commit(randomizeColors(newSeed())));
$('#swap-colors').addEventListener('click', () => commit({ foreground: state.background, background: state.foreground }));
$('#undo').addEventListener('click', () => undo());
$('#redo').addEventListener('click', () => undo(true));
$('#save').addEventListener('click', saveCurrent);
$('#export-svg').addEventListener('click', downloadSvg);
$('#export-options').addEventListener('click', () => togglePopup($('#export-options'), $('#export-menu'), $('#export-still')));
$('#export-still').addEventListener('click', () => { closePopup(true); void downloadSvg(); });
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-motion-format]')) {
  button.onclick = () => { closePopup(true); finishAdjustment(); void animationPanel.export(button.dataset.motionFormat as MotionFormat); };
}
$('#export-json').addEventListener('click', () => { finishAdjustment(); download(exportRecipe(state), 'application/json', 'json'); toast('Рецепт сохранён: параметры, цвета и seed.'); });
$('#import-json').addEventListener('click', () => $<HTMLInputElement>('#recipe-file').click());
$('#recipe-file').addEventListener('change', async event => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    if (file.size > 50000) throw new Error('Файл слишком большой. Выберите рецепт JSON размером до 50 КБ.');
    commit(importRecipe(await file.text()), true); toast('Рецепт загружен. Композиция восстановлена.');
  } catch (error) { toast(error instanceof Error ? error.message : 'Не удалось загрузить рецепт.', true); }
  input.value = '';
});
$('#share').addEventListener('click', async () => {
  finishAdjustment();
  const url = new URL(location.href); url.hash = 'p=' + encodeURIComponent(exportRecipe(state));
  try { await navigator.clipboard.writeText(url.href); toast('Ссылка скопирована. Она восстановит эту композицию.'); }
  catch { window.history.replaceState(null, '', url); toast('Ссылка помещена в адресную строку. Скопируйте адрес браузера.'); }
});
const viewport = $('#canvas-viewport');
let panReady = false;
function releasePan() {
  panReady = false;
  delete viewport.dataset.pan;
  if (drag?.target === viewport) finishAdjustment();
}
document.addEventListener('keydown', event => {
  if (event.code !== 'Space' || event.altKey || event.metaKey || event.ctrlKey || event.isComposing) return;
  if ((event.target as Element).closest('input, textarea, select, [contenteditable="true"]')) return;
  if (!viewport.matches(':hover, :focus')) return;
  if ((event.target as Element).closest('button, a, summary') && !viewport.matches(':hover')) return;
  event.preventDefault();
  panReady = true;
  viewport.dataset.pan = '';
});
document.addEventListener('keyup', event => { if (event.code === 'Space') releasePan(); });
window.addEventListener('blur', releasePan);
viewport.addEventListener('pointerdown', event => {
  if (!panReady || event.button !== 0 || !event.isPrimary || drag) return;
  const bounds = $('#artboard').getBoundingClientRect();
  const { frameX, frameY, zoom } = state;
  const x = event.clientX, y = event.clientY;
  viewport.focus({ preventScroll: true });
  beginDrag(event, viewport, e => updateFrame({
    frameX: frameX - (e.clientX - x) / bounds.width * 100 / zoom,
    frameY: frameY - (e.clientY - y) / bounds.height * 100 / zoom,
  }));
});
viewport.addEventListener('wheel', event => {
  if (!event.ctrlKey) return;
  event.preventDefault();
  if (drag || event.deltaY === 0) return;
  if (!wheelTimer) finishAdjustment();
  const bounds = $('#artboard').getBoundingClientRect();
  const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? bounds.height : 1);
  const change = Math.max(1, Math.round(state.zoom * Math.abs(1 - Math.exp(-delta * 0.002))));
  updateFrame(zoomAbout(state, state.zoom - Math.sign(delta) * change, (event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height));
  clearTimeout(wheelTimer);
  wheelTimer = setTimeout(finishAdjustment, 180);
}, { passive: false });
// The moving guide uses a fixed screen-to-output scale. Regenerate the
// vector source only when the pointer is released.
$('.resize-edges').addEventListener('pointerdown', event => {
  const handle = (event.target as Element).closest<HTMLElement>('[data-edge]');
  if (!handle || drag || !event.isPrimary || event.button !== 0 || panReady) return;
  const edge = handle.dataset.edge!;
  const board = $('#artboard').getBoundingClientRect();
  const stage = $('#stage');
  const area = stage.getBoundingClientRect();
  const start = state, x = event.clientX, y = event.clientY;
  const scale = start.width / board.width;
  const bounded = (value: number) => Math.max(64, Math.min(16000, Math.round(value)));
  beginDrag(event, handle, move => {
    const dx = (move.clientX - x) * scale, dy = (move.clientY - y) * scale;
    const width = bounded(start.width + (edge.includes('e') ? dx : edge.includes('w') ? -dx : 0));
    const height = bounded(start.height + (edge.includes('s') ? dy : edge.includes('n') ? -dy : 0));
    state = { ...start, width, height };
    const left = board.left - area.left + (edge.includes('w') ? (start.width - width) / scale : 0);
    const top = board.top - area.top + (edge.includes('n') ? (start.height - height) / scale : 0);
    stage.dataset.resizing = '';
    stage.style.setProperty('--frame-left', `${left}px`);
    stage.style.setProperty('--frame-top', `${top}px`);
    stage.style.setProperty('--frame-right', `${left + width / scale}px`);
    stage.style.setProperty('--frame-bottom', `${top + height / scale}px`);
    $<HTMLInputElement>('#width').value = String(width);
    $<HTMLInputElement>('#height').value = String(height);
    $('#dimensions-info').textContent = `${width} × ${height} PX`;
  });
});
viewport.addEventListener('keydown', event => {
  if (!Object.hasOwn(xyKeys, event.key) || drag) return;
  event.preventDefault();
  const [axis, dir] = xyKeys[event.key as keyof typeof xyKeys];
  const key = axis === 'x' ? 'frameX' : 'frameY';
  commit({ [key]: state[key] - dir * (event.shiftKey ? 0.1 : 0.01) * 100 / state.zoom });
});
$('#zoom-in').addEventListener('click', () => commit(zoomAbout(state, state.zoom + 25)));
$('#zoom-out').addEventListener('click', () => commit(zoomAbout(state, state.zoom - 25)));
$('#zoom-fit').addEventListener('click', () => commit(INITIAL_FRAME));
$('#toggle-rulers').addEventListener('click', () => {
  showRulers = !showRulers;
  try { localStorage.setItem('ptrnns:rulers', JSON.stringify(showRulers)); } catch { /* Keep this session's preference. */ }
  fitArtwork();
});
window.addEventListener('pagehide', () => { finishAdjustment(); renderer.setPaused(true); });
window.addEventListener('pageshow', () => renderer.setPaused(document.hidden));
document.addEventListener('visibilitychange', () => {
  renderer.setPaused(document.hidden);
  if (!document.hidden) queueArtwork();
});
renderer.setPaused(document.hidden);
new ResizeObserver(fitArtwork).observe($('#canvas-viewport'));
window.addEventListener('hashchange', () => {
  if (!location.hash.startsWith('#p=')) return;
  try { commit(importRecipe(decodeURIComponent(location.hash.slice(3))), true); }
  catch (error) { toast(error instanceof Error ? error.message : 'Не удалось открыть ссылку.', true); }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    pendingTouch = null;
    if (drag || adjustmentStart) cancelAdjustment();
    closePopup(true);
    hideTooltip();
    return;
  }
  const editing = (event.target as Element).closest('input:not([type=range], [type=checkbox]), textarea, select, [contenteditable="true"]');
  const command = event.ctrlKey || event.metaKey;
  if (event.isComposing) return;
  if (!editing && !command && !event.altKey && !document.querySelector('.editor-popup:popover-open')) {
    const shortcuts: Record<string, string> = { '+': 'zoom-in', '=': 'zoom-in', '-': 'zoom-out', KeyF: 'zoom-fit', KeyL: 'toggle-rulers' };
    const action = shortcuts[event.key] ?? shortcuts[event.code];
    if (action && (!event.shiftKey || event.key === '+')) {
      event.preventDefault();
      if (!event.repeat) $(`#${action}`).click();
      return;
    }
  }
  if (!editing && !command && !event.altKey && !event.shiftKey && ['KeyS', 'KeyE'].includes(event.code)) {
    event.preventDefault();
    if (event.repeat) return;
    if (event.code === 'KeyS') saveCurrent(); else downloadSvg();
  } else if (!editing && command && event.code === 'KeyZ') {
    event.preventDefault(); undo(event.shiftKey);
  } else if (!editing && !command && !event.altKey && !event.shiftKey && event.code === 'KeyC' && !event.repeat) {
    event.preventDefault(); commit(randomizeColors(newSeed()));
  } else if (!editing && !command && !event.altKey && event.code === 'KeyR' && !event.repeat) {
    event.preventDefault(); commit(randomizeParameters(state, newSeed()));
  }
});

const tooltip = $('#icon-tooltip');
let tooltipOwner: HTMLElement | null = null;
function hideTooltip() {
  if (tooltip.matches(':popover-open')) tooltip.hidePopover();
  tooltip.hidden = true;
  tooltipOwner?.removeAttribute('aria-describedby');
  tooltipOwner = null;
}
function showTooltip(target: EventTarget | null) {
  const button = target instanceof Element ? target.closest<HTMLElement>('.icon-button, .delete-saved, .palette, .brand, .ink-swatch') : null;
  if (button === tooltipOwner) return;
  hideTooltip();
  if (!button) return;
  tooltipOwner = button;
  button.setAttribute('aria-describedby', tooltip.id);
  tooltip.textContent = button.dataset.tip || button.getAttribute('aria-label');
  tooltip.hidden = false;
  tooltip.showPopover();
  const bounds = button.getBoundingClientRect();
  const x = Math.min(innerWidth - tooltip.offsetWidth - 4, Math.max(4, bounds.left + (bounds.width - tooltip.offsetWidth) / 2));
  const y = bounds.bottom + tooltip.offsetHeight + 4 <= innerHeight ? bounds.bottom + 4 : bounds.top - tooltip.offsetHeight - 4;
  tooltip.style.left = `${x}px`;
  tooltip.style.top = `${y}px`;
}
document.addEventListener('pointerover', e => { if (e.pointerType === 'mouse' && !drag) showTooltip(e.target); });
document.addEventListener('pointerout', e => { if (tooltipOwner && !tooltipOwner.contains(e.relatedTarget as Node | null)) hideTooltip(); });
document.addEventListener('focusin', e => { if ((e.target as Element).matches(':focus-visible')) showTooltip(e.target); });
document.addEventListener('focusout', hideTooltip);
document.addEventListener('pointerdown', hideTooltip, true);
document.addEventListener('scroll', hideTooltip, true);
window.addEventListener('resize', hideTooltip);

renderControlFields(); renderArtwork(); syncControls(); renderLibrary(); renderVariations();
if (initialError || storageMessage) toast(initialError || storageMessage, true);
