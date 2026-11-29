import { LIMITS, VALUE_LIMITS, isCountParameter, type PatternState } from './engine.ts';
import { INITIAL_AMPLITUDES, WAVEFORMS, PLAYBACK_MODES, EASINGS, SPEED_STEPS, FRAME_RATES, TIMING_LIMITS, type AnimationParameter, type AnimationSettings } from './animation-settings.ts';
import { activeTracks, animationParameters, cycleSeconds, frameCount, trackEndpoint } from './animation.ts';
import { closePopup, togglePopup } from './popup.ts';
import { exportAnimation, MOTION_FORMATS, type MotionFormat } from './animation-download.ts';

interface PanelActions {
  translate(text: string): string;
  language(): string;
  exportOptions: HTMLButtonElement[];
  state(): PatternState;
  commit(settings: AnimationSettings): void;
  draw(): Promise<void>;
  preview(base: PatternState, phase: number): Promise<void>;
  clearPreview(): void;
  download(blob: Blob, state: PatternState, format: MotionFormat): void;
  notify(text: string, error?: boolean): void;
}

export function mountAnimationPanel(root: HTMLDetailsElement, transport: HTMLElement, actions: PanelActions) {
  const t = actions.translate;
  const choice = (id: string, label: string) => `<div class="motion-setting"><span id="${id}-label">${label}</span>
    <button type="button" class="choice-trigger" id="${id}" aria-labelledby="${id}-label ${id}-value" aria-controls="${id}-options" aria-expanded="false">
      <span id="${id}-value"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path fill="currentColor" d="M2 5h3v2h2v2h2V7h2V5h3v3h-2v2h-2v2H6v-2H4V8H2z"/></svg></button>
    <div class="editor-popup choice-list" id="${id}-options" popover="manual" role="group" aria-labelledby="${id}-label"></div></div>`;
  root.insertAdjacentHTML('beforeend', `
    <div class="motion-fields">
      ${choice('motion-add', 'Параметры движения')}
      <div id="motion-tracks"></div>
      ${choice('motion-mode', 'Воспроизведение')}
      ${choice('motion-waveform', 'Тип движения')}
      ${choice('motion-easing', 'Ускорение')}
      <div class="motion-setting"><label for="motion-duration">Длительность, с</label><input id="motion-duration" type="number" min="${TIMING_LIMITS.duration[0]}" max="${TIMING_LIMITS.duration[1]}" step="0.01"></div>
      <div class="motion-setting"><label for="motion-speed">Скорость, ×</label><div class="motion-pager">
        <button type="button" id="motion-slower" aria-label="Медленнее">−</button>
        <input id="motion-speed" aria-label="Скорость, ×" type="number" min="${TIMING_LIMITS.speed[0]}" max="${TIMING_LIMITS.speed[1]}" step="0.01">
        <button type="button" id="motion-faster" aria-label="Быстрее">+</button></div></div>
      ${choice('motion-fps', 'Кадров/с при экспорте')}
      ${choice('motion-format', 'Формат экспорта')}
      <span id="motion-video-note" hidden></span>
      <button type="button" class="button" id="motion-export">Скачать анимацию</button>
      <span id="motion-hint" hidden></span>
      <span id="motion-progress" role="status" hidden></span>
    </div>`);
  const find = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const add = find<HTMLButtonElement>('#motion-add'), rows = find('#motion-tracks');
  const play = transport.querySelector<HTMLButtonElement>('#motion-play')!;
  const seek = transport.querySelector<HTMLInputElement>('#motion-seek')!;
  const clock = transport.querySelector<HTMLElement>('#motion-clock')!;
  const save = find<HTMLButtonElement>('#motion-export'), progress = find('#motion-progress');
  let format: MotionFormat = 'svg';
  const slower = find<HTMLButtonElement>('#motion-slower'), faster = find<HTMLButtonElement>('#motion-faster');
  const choiceValues = new Map<string, string>();
  function updateChoice(id: string, names: Record<string, string>, selected: string, text?: string) {
    const trigger = find<HTMLButtonElement>('#' + id), panel = find('#' + id + '-options');
    find('#' + id + '-value').textContent = text ?? t(names[selected]);
    const signature = JSON.stringify([actions.language(), names, selected]);
    if (choiceValues.get(id) === signature) return;
    choiceValues.set(id, signature);
    panel.replaceChildren(...Object.entries(names).map(([key, name]) => {
      const button = document.createElement('button');
      button.type = 'button'; button.dataset.motionChoice = id; button.dataset.value = key;
      button.setAttribute('aria-pressed', String(key === selected)); button.textContent = t(name);
      return button;
    }));
    trigger.disabled = !Object.keys(names).length;
  }
  const duration = find<HTMLInputElement>('#motion-duration'), speed = find<HTMLInputElement>('#motion-speed');
  let position = 0, playing = false, raf = 0, previousTime = 0;
  let drawing = false, previewActive = false, needsPreview = false, lastClock = -Infinity;
  let jobFormat: MotionFormat = 'svg';
  let layout = '', job: AbortController | undefined;
  let draft: PatternState | undefined;

  let clockFormatter: Intl.NumberFormat, clockLanguage = '';
  function updatePlayButton() {
    play.dataset.playing = String(playing);
    play.setAttribute('aria-label', t(playing ? 'Приостановить анимацию' : 'Воспроизвести анимацию'));
  }

  function updateTransport(time?: number) {
    const period = cycleSeconds(actions.state().animation), seconds = position * period;
    seek.value = String(seconds);
    seek.style.setProperty('--position', (position * 100) + '%');
    if (time !== undefined && time - lastClock < 80) return;
    lastClock = time ?? -Infinity;
    if (clockLanguage !== actions.language()) {
      clockLanguage = actions.language(); clockFormatter = new Intl.NumberFormat(clockLanguage, { maximumFractionDigits: 2 });
    }
    const current = clockFormatter.format(seconds), total = clockFormatter.format(period);
    clock.textContent = `${current} / ${total} ${t('с')}`;
    seek.setAttribute('aria-valuetext', `${current} ${t('из')} ${total} ${t('секунд')}`);
  }

  function schedule() {
    if (!raf) raf = requestAnimationFrame(tick);
  }

  function refresh() {
    if (!previewActive) return false;
    needsPreview = true; schedule();
    return true;
  }

  function tick(time: number) {
    raf = 0;
    if (playing) {
      const period = cycleSeconds(actions.state().animation);
      position = (position + Math.max(0, time - previousTime) / (1000 * period)) % 1;
      previousTime = time;
      updateTransport(time);
      needsPreview = true;
      schedule();
    }
    renderLatest();
  }

  function renderLatest() {
    if (drawing || !needsPreview) return;
    drawing = true;
    needsPreview = false;
    void actions.preview(draft ?? actions.state(), position).finally(() => {
      drawing = false;
      // If a refresh passed while the worker was busy, start the newest frame
      // immediately instead of losing another refresh interval.
      if (needsPreview) renderLatest();
    });
  }

  function rewind() {
    playing = false; previewActive = false; needsPreview = false; draft = undefined; position = 0;
    cancelAnimationFrame(raf); raf = 0;
    actions.clearPreview();
    updatePlayButton(); updateTransport();
  }

  function showOffset(range: HTMLInputElement, key: AnimationParameter, delta: number) {
    const base = actions.state(), start = base[key], target = trackEndpoint(base, key, delta);
    const endpoints = `${start} → ${Number(target.toFixed(2))}`;
    find('[data-endpoints="' + key + '"]').textContent = endpoints;
    range.setAttribute('aria-valuetext', delta + ' · ' + endpoints);
    range.parentElement!.style.setProperty('--range-progress', ((delta - Number(range.min)) * 100 / (Number(range.max) - Number(range.min))) + '%');
  }

  function sync() {
    const state = actions.state(), settings = state.animation;
    const options = animationParameters(state);
    const label = (key: AnimationParameter) => {
      const [name, unit] = options[key]!.split(', ');
      return unit ? `${t(name)}, ${unit}` : t(name);
    };
    const keys = Object.keys(options) as AnimationParameter[];
    const selected = keys.filter(key => settings.tracks[key] !== undefined);
    const structure = JSON.stringify([actions.language(), options, selected]);
    if (structure !== layout) {
      layout = structure;
      rows.innerHTML = selected.length ? `<div class="motion-columns"><span>${t('Параметр')}</span><span>${t('Смещение')}</span></div>` + selected.map(key => {
        const [min, max] = VALUE_LIMITS[key], name = label(key);
        return `<div class="motion-track"><label class="range-track" for="delta-${key}"><span>${name}</span><small data-endpoints="${key}" aria-hidden="true"></small>
          <input type="range" id="delta-${key}" data-delta="${key}" aria-label="${t('Смещение')} · ${name}"></label>
          <input type="number" id="amp-${key}" data-amplitude="${key}" aria-label="${t('Смещение')} · ${name}" min="${min - max}" max="${max - min}" step="0.01">
          <button type="button" data-remove-track="${key}" aria-label="${t('Убрать')} · ${name}">×</button></div>`;
      }).join('') : '';
      updateChoice('motion-add', Object.fromEntries(keys.filter(key => !selected.includes(key)).map(key => [key, label(key)])), '', t('Добавить параметр…'));
    }
    for (const key of selected) {
      const input = find<HTMLInputElement>(`#amp-${key}`);
      if (document.activeElement !== input) input.value = String(settings.tracks[key]);
      const delta = settings.tracks[key]!, range = find<HTMLInputElement>('#delta-' + key);
      const reach = Math.max(INITIAL_AMPLITUDES[key] * 2, Math.abs(LIMITS[key][0]), Math.abs(LIMITS[key][1]), Math.abs(delta));
      range.min = String(-reach); range.max = String(reach);
      range.step = isCountParameter(state.family, key) ? '1' : '0.01';
      range.value = String(delta);
      showOffset(range, key, delta);
    }
    for (const [input, value] of [[duration, settings.duration], [speed, settings.speed]] as const) {
      if (document.activeElement !== input) input.value = String(value);
    }
    updateChoice('motion-waveform', WAVEFORMS, settings.waveform);
    updateChoice('motion-mode', PLAYBACK_MODES, settings.mode);
    updateChoice('motion-easing', EASINGS, settings.easing);
    updateChoice('motion-fps', Object.fromEntries(FRAME_RATES.map(rate => [rate, String(rate)])), String(settings.fps));
    updateChoice('motion-format', MOTION_FORMATS, format);
    slower.disabled = settings.speed <= TIMING_LIMITS.speed[0]; faster.disabled = settings.speed >= TIMING_LIMITS.speed[1];
    const note = find('#motion-video-note');
    note.hidden = !((format === 'mp4' || format === 'webm') && state.transparent);
    note.textContent = t('В видео прозрачность заменяется цветом фона.');
    const inactive = activeTracks(state).length === 0;
    const hint = find('#motion-hint');
    hint.hidden = !inactive;
    if (inactive) hint.textContent = t(selected.length
      ? 'Для движения нужны ненулевая амплитуда и доступный диапазон параметра.'
      : 'Добавьте параметр для предпросмотра и экспорта.');
    if (inactive) stop();
    transport.hidden = inactive || !root.open;
    seek.max = String(cycleSeconds(settings));
    updatePlayButton();
    save.disabled = inactive && !job;
    for (const option of actions.exportOptions) {
      option.disabled = job ? option.dataset.motionFormat !== jobFormat : inactive;
      option.textContent = t(job && !option.disabled ? 'Отменить экспорт' : MOTION_FORMATS[option.dataset.motionFormat as MotionFormat]);
    }
    save.textContent = job ? t('Отменить экспорт') : t('Скачать') + ' ' + t(MOTION_FORMATS[format]);
    updateTransport();
  }

  function change(patch: Partial<AnimationSettings>) {
    draft = undefined;
    actions.commit({ ...actions.state().animation, ...patch });
  }
  root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    if (button.classList.contains('choice-trigger')) {
      const panel = find('#' + button.id + '-options');
      togglePopup(button, panel, panel.querySelector<HTMLElement>('[aria-pressed=true]') ?? undefined);
      return;
    }
    const id = button.dataset.motionChoice, value = button.dataset.value;
    if (!id || !value) return;
    closePopup(true);
    if (id === 'motion-add') {
      const key = value as AnimationParameter;
      change({ tracks: { ...actions.state().animation.tracks, [key]: INITIAL_AMPLITUDES[key] } });
      find<HTMLInputElement>('#amp-' + key).focus();
    } else if (id === 'motion-format') { format = value as MotionFormat; sync(); }
    else if (id === 'motion-fps') change({ fps: Number(value) });
    else change({ [id.slice(7)]: value });
  });
  slower.onclick = () => change({ speed: [...SPEED_STEPS].reverse().find(v => v < actions.state().animation.speed) ?? SPEED_STEPS[0] });
  faster.onclick = () => change({ speed: SPEED_STEPS.find(v => v > actions.state().animation.speed) ?? SPEED_STEPS.at(-1) });
  rows.addEventListener('click', event => {
    const key = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-remove-track]')?.dataset.removeTrack as AnimationParameter | undefined;
    if (!key) return;
    const tracks = { ...actions.state().animation.tracks };
    delete tracks[key];
    change({ tracks });
    add.focus();
  });
  rows.addEventListener('input', event => {
    const range = event.target as HTMLInputElement, key = range.dataset.delta as AnimationParameter;
    if (!key) return;
    const delta = range.valueAsNumber, base = actions.state();
    find<HTMLInputElement>('#amp-' + key).value = range.value;
    showOffset(range, key, delta);
    draft = { ...base, animation: { ...base.animation, tracks: { ...base.animation.tracks, [key]: delta } } };
    refresh();
  });
  rows.addEventListener('change', event => {
    const range = event.target as HTMLInputElement, key = range.dataset.delta as AnimationParameter;
    if (key) change({ tracks: { ...actions.state().animation.tracks, [key]: range.valueAsNumber } });
  });
  rows.addEventListener('pointercancel', () => { draft = undefined; sync(); refresh(); });
  root.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || input.type !== 'number') return;
    const key = input.dataset.amplitude as AnimationParameter | undefined;
    const timing = input === duration ? 'duration' : 'speed';
    if (input.value !== '' && input.validity.valid) {
      if (key) change({ tracks: { ...actions.state().animation.tracks, [key]: input.valueAsNumber } });
      else change({ [timing]: input.valueAsNumber });
    } else actions.notify(actions.language() === 'en' ? `Enter a number from ${input.min} to ${input.max} in steps of ${input.step}.` : `Введите число от ${input.min} до ${input.max} с шагом ${input.step}.`, true);
    const settings = actions.state().animation;
    input.value = String(key ? settings.tracks[key] : settings[timing]);
  });
  root.addEventListener('keydown', event => {
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && event.target.type === 'number') event.target.blur();
  });
  play.addEventListener('click', () => {
    previewActive = true; playing = !playing;
    if (playing && position >= 1) position = 0;
    previousTime = performance.now();
    updatePlayButton(); updateTransport();
    needsPreview = true;
    schedule();
  });
  function seekTo(seconds: number) {
    previewActive = true; playing = false;
    position = Math.max(0, Math.min(1, seconds / cycleSeconds(actions.state().animation)));
    updatePlayButton(); updateTransport();
    needsPreview = true;
    schedule();
  }
  seek.addEventListener('input', () => seekTo(seek.valueAsNumber));
  // Pointer input is continuous. Arrow keys step by one exported frame.
  seek.addEventListener('keydown', event => {
    const period = cycleSeconds(actions.state().animation);
    const step = period / frameCount(actions.state().animation);
    const offsets: Record<string, number> = { ArrowLeft: -step, ArrowDown: -step, ArrowRight: step, ArrowUp: step,
      PageDown: -period / 10, PageUp: period / 10 };
    const offset = offsets[event.key];
    if (offset === undefined && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    seekTo(event.key === 'Home' ? 0 : event.key === 'End' ? period : position * period + offset);
  });
  function stop() {
    if (!previewActive) return;
    rewind(); void actions.draw();
  }
  root.addEventListener('toggle', () => {
    if (!root.open) stop();
    sync();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', () => { stop(); job?.abort(); });
  async function downloadMotion(requested = format) {
    if (job) { job.abort(); return; }
    const snapshot = actions.state(), controller = new AbortController();
    jobFormat = requested; job = controller;
    sync();
    progress.hidden = false;
    progress.textContent = t('Подготовка…');
    try {
      const blob = await exportAnimation(snapshot, requested, percent => { progress.textContent = `${t(MOTION_FORMATS[requested])} · ${percent}%`; }, controller.signal);
      if (!controller.signal.aborted) {
        actions.download(blob, snapshot, requested);
        actions.notify('Анимация готова.');
      }
    } catch (error) {
      if (!controller.signal.aborted) actions.notify(error instanceof Error ? error.message : 'Не удалось экспортировать анимацию.', true);
    } finally {
      job = undefined;
      progress.hidden = true;
      sync();
    }
  }
  save.addEventListener('click', () => void downloadMotion());
  return {
    sync, stop, refresh, rewind, export: downloadMotion,
  };
}
