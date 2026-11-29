// Keep the active panel beside its trigger, even in the scrolling inspector.
let active: { panel: HTMLElement; trigger: HTMLElement } | undefined;

function placePopup() {
  if (!active) return;
  const { panel, trigger } = active;
  const box = trigger.getBoundingClientRect();
  const margin = 8;
  const gap = 4;
  const below = innerHeight - box.bottom - margin - gap;
  const above = box.top - margin - gap;
  const useBelow = below >= panel.scrollHeight + 4 || below >= above;
  panel.style.maxHeight = Math.max(1, useBelow ? below : above) + 'px';
  panel.style.left = Math.max(margin, Math.min(box.left, document.documentElement.clientWidth - panel.offsetWidth - margin)) + 'px';
  panel.style.top = (useBelow ? box.bottom + gap : box.top - gap - panel.offsetHeight) + 'px';
}

export function closePopup(restoreFocus = false) {
  if (!active) return;
  const { panel, trigger } = active;
  active = undefined;
  panel.hidePopover();
  trigger.setAttribute('aria-expanded', 'false');
  if (restoreFocus) trigger.focus({ preventScroll: true });
}

export function togglePopup(trigger: HTMLElement, panel: HTMLElement, initialFocus?: HTMLElement) {
  const same = active?.trigger === trigger;
  closePopup();
  if (same) return;
  active = { panel, trigger };
  trigger.setAttribute('aria-expanded', 'true');
  panel.style.maxHeight = '';
  panel.showPopover({ source: trigger });
  placePopup();
  (initialFocus ?? panel.querySelector<HTMLElement>('button, input'))?.focus({ preventScroll: true });
}

document.addEventListener('pointerdown', e => {
  if (active && !active.panel.contains(e.target as Node) && !active.trigger.contains(e.target as Node)) closePopup();
}, true);
document.addEventListener('focusin', e => {
  if (active && !active.panel.contains(e.target as Node) && !active.trigger.contains(e.target as Node)) closePopup();
});
document.addEventListener('scroll', e => {
  if (!active || active.panel.contains(e.target as Node)) return;
  const trigger = active.trigger.getBoundingClientRect();
  const scroller = active.trigger.closest(document.documentElement.classList.contains('compact-editor') ? '.controls-panel' : '.controls-body')?.getBoundingClientRect();
  if (trigger.bottom < Math.max(0, scroller?.top ?? 0) || trigger.top > Math.min(innerHeight, scroller?.bottom ?? innerHeight)) closePopup();
  else placePopup();
}, true);
window.addEventListener('resize', placePopup);
document.addEventListener('keydown', e => {
  if (!active || !active.panel.matches('.choice-list, .palettes')) return;
  const buttons = Array.from(active.panel.querySelectorAll('button'));
  const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  const stride = active.panel.matches('.palettes') ? getComputedStyle(active.panel).gridTemplateColumns.split(' ').length : 1;
  let next = index;
  switch (e.key) {
    case 'ArrowDown': next += stride; break;
    case 'ArrowUp': next -= stride; break;
    case 'ArrowLeft': next--; break;
    case 'ArrowRight': next++; break;
    case 'Home': next = 0; break;
    case 'End': next = buttons.length - 1; break;
    default: return;
  }
  e.preventDefault();
  buttons[(next + buttons.length) % buttons.length]?.focus();
});
