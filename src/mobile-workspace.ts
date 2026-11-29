import { closePopup, togglePopup } from './popup.ts';

export const compactEditor = matchMedia('(max-width: 680px), (max-width: 960px) and (max-height: 520px)');

type LibraryView = 'library' | 'saved';

export function setupMobileWorkspace(getView: () => LibraryView, selectView: (view: LibraryView) => void) {
  const find = (selector: string) => document.querySelector<HTMLElement>(selector)!;
  const header = find('.app-header');
  const nav = find('.main-nav');
  const actions = find('.top-actions');
  const share = find('#share');
  const menu = find('#more-menu');
  const more = find('#more-toggle');
  const languages = find('.language-dock');
  const details = find('.canvas-details');
  const params = find('#show-parameters');
  const libraryTabs = nav.querySelectorAll<HTMLButtonElement>('[data-view]');
  let editing = true;

  function selectPanel() {
    const parametersVisible = compactEditor.matches && editing;
    find('.editor-grid').dataset.panel = parametersVisible ? 'parameters' : 'library';
    const selected = parametersVisible ? params : find(`[data-view="${getView()}"]`);
    for (const button of [params, ...libraryTabs]) {
      button.classList.toggle('active', selected === button);
      button.setAttribute('aria-pressed', String(selected === button));
    }
  }

  function showParameters() {
    if (!compactEditor.matches) return;
    editing = true;
    selectPanel();
    params.focus({ preventScroll: true });
  }

  function syncLayout() {
    closePopup();
    document.documentElement.classList.toggle('compact-editor', compactEditor.matches);
    if (compactEditor.matches) {
      find('.workspace').after(nav);
      header.insertBefore(share, more);
      menu.append(languages);
      find('main').after(actions);
      find('.recipe-dock').before(details);
    } else {
      header.insertBefore(nav, more);
      header.insertBefore(actions, more);
      actions.prepend(share);
      find('.library-panel').append(languages);
      find('.workspace').append(details);
    }
    selectPanel();
  }

  params.addEventListener('click', showParameters);
  for (const tab of libraryTabs) {
    tab.addEventListener('click', () => {
      editing = false;
      selectView(tab.dataset.view as LibraryView);
      selectPanel();
    });
  }
  more.addEventListener('click', () => togglePopup(more, menu, menu.querySelector<HTMLElement>('[aria-pressed=true]') ?? undefined));
  compactEditor.addEventListener('change', syncLayout);
  syncLayout();

  // Safari keeps the layout viewport tall when its software keyboard opens.
  function sizeVisibleArea() {
    const viewport = window.visualViewport;
    if (viewport?.scale === 1) document.documentElement.style.setProperty('--visible-height', viewport.height + 'px');
  }
  window.visualViewport?.addEventListener('resize', sizeVisibleArea);
  sizeVisibleArea();
  return showParameters;
}
