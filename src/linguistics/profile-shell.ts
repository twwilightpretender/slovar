export type ProfileMode = 'dictionary' | 'split' | 'expanded';

export function profileShell(panel: HTMLElement, trigger: HTMLButtonElement, onClose: () => void) {
  const workspace = panel.parentElement!;
  const main = workspace.querySelector('main')!;
  const sidebar = document.querySelector<HTMLElement>('body > aside')!;
  const expand = panel.querySelector<HTMLButtonElement>('.fr-expand')!;
  const close = panel.querySelector<HTMLButtonElement>('.fr-close')!;
  const narrow = matchMedia('(max-width: 1080px)');
  let mode: ProfileMode = 'dictionary';
  let wasOverlay = false;
  let articleScroll = 0;

  function render() {
    const visible = mode !== 'dictionary';
    const overlay = visible && (mode === 'expanded' || narrow.matches);
    if (!wasOverlay) articleScroll = window.scrollY;
    workspace.dataset.profile = overlay ? 'expanded' : mode;
    panel.hidden = !visible;
    panel.setAttribute('role', overlay ? 'dialog' : 'region');
    if (overlay) panel.setAttribute('aria-modal','true');
    else panel.removeAttribute('aria-modal');
    main.inert = overlay;
    sidebar.inert = overlay;
    for (const handle of document.querySelectorAll<HTMLElement>('#resizer,.mrz')) handle.inert = overlay;
    trigger.setAttribute('aria-expanded', String(visible));
    close.textContent = narrow.matches ? 'К словарям' : 'Закрыть';
    expand.textContent = mode === 'expanded' ? 'Рядом со статьёй' : 'Развернуть';
    expand.hidden = narrow.matches;
    document.documentElement.classList.toggle('profile-overlay', overlay);
    if (!overlay && window.scrollY !== articleScroll) window.scrollTo({top:articleScroll,behavior:'instant'});
    wasOverlay = overlay;
  }
  function hide(restoreFocus = true) {
    if (mode === 'dictionary') return;
    mode = 'dictionary';
    render();
    onClose();
    if (restoreFocus) trigger.focus({preventScroll:true});
  }
  close.onclick = () => hide();
  expand.onclick = () => {
    mode = mode === 'expanded' ? 'split' : 'expanded';
    render();
  };
  panel.addEventListener('keydown', event => {
    if (event.key !== 'Tab' || workspace.dataset.profile !== 'expanded') return;
    const stops = [...panel.querySelectorAll<HTMLElement>('button,input,select,a[href],summary')]
      .filter(node => node.getClientRects().length && !node.matches(':disabled'));
    const first = stops[0], last = stops.at(-1);
    if (event.shiftKey ? document.activeElement === first : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  });
  narrow.addEventListener('change', render);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || mode === 'dictionary' ||
        document.querySelector('dialog[open]') ||
        (!panel.contains(document.activeElement) && document.activeElement !== trigger)) return;
    event.preventDefault();
    hide();
  });
  return {
    get visible() { return mode !== 'dictionary'; },
    get overlay() { return mode === 'expanded' || narrow.matches; },
    open() { mode = 'split'; render(); },
    hide,
  };
}
