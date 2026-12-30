import {tr,uiEnglish} from '../ui/locale';
import {preferenceGet,preferenceSet,preferenceRemove} from '../private/profile-storage';
export type ProfileMode = 'dictionary' | 'split' | 'expanded';

export function profileShell(panel: HTMLElement, trigger: HTMLButtonElement, onClose: () => void, otherTriggers: HTMLButtonElement[] = [], activeTrigger=()=>trigger) {
  const workspace = panel.parentElement!;
  const main = workspace.querySelector('main')!;
  const sidebar = document.querySelector<HTMLElement>('body > aside')!;
  const expand = panel.querySelector<HTMLButtonElement>('.fr-expand')!;
  const close = panel.querySelector<HTMLButtonElement>('.fr-close')!;
  const platinum = document.documentElement.dataset.platinum === '1';
  let opener:HTMLElement|null=null;
  const narrow = matchMedia('(max-width: 1080px)');
  let mode: ProfileMode = 'dictionary';
  let wasOverlay = false;
  let articleScroll = 0;

  const divider = panel.querySelector<HTMLElement>('#fr-resizer')!;
  const storageKey = 'fr-split-width';
  let preferred: number | undefined;
  try {
    const value = Number(preferenceGet(storageKey));
    if (Number.isFinite(value) && value > 0) preferred = value;
  } catch { /* storage unavailable */ }
  const reader = workspace.querySelector<HTMLElement>('#reader-panel')!;
  const compact = () => workspace.dataset.reader === 'reading' || narrow.matches || innerWidth - sidebar.getBoundingClientRect().width < 720;
  const defaultWidth = () => Math.min(550, Math.max(340, innerWidth * .33));
  const bounds = () => ({ min: 340, max: Math.max(340, workspace.clientWidth - 360) });
  let currentWidth = defaultWidth();
  function applyWidth(value = preferred ?? defaultWidth()) {
    const { min, max } = bounds();
    currentWidth = Math.round(Math.max(min, Math.min(max, value)));
    workspace.style.setProperty('--fr-split-width', currentWidth + 'px');
    divider.setAttribute('aria-valuemin', String(min));
    divider.setAttribute('aria-valuemax', String(max));
    divider.setAttribute('aria-valuenow', String(currentWidth));
    divider.setAttribute('aria-valuetext', currentWidth + ' px');
  }
  function saveWidth(value: number | undefined) {
    preferred = value;
    try {
      if (value === undefined) preferenceRemove(storageKey);
      else preferenceSet(storageKey, String(value));
    } catch { /* storage unavailable */ }
    applyWidth();
  }
  let drag: { pointer: number; x: number; width: number } | undefined;
  function endDrag() {
    if (!drag) return;
    const { pointer } = drag;
    drag = undefined;
    if (divider.hasPointerCapture(pointer)) divider.releasePointerCapture(pointer);
    divider.classList.remove('drag');
    document.body.classList.remove('resizing');
    saveWidth(currentWidth);
  }
  divider.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary || divider.hidden) return;
    event.preventDefault();
    divider.focus({preventScroll:true});
    drag = { pointer: event.pointerId, x: event.clientX, width: currentWidth };
    divider.setPointerCapture(event.pointerId);
    divider.classList.add('drag');
    document.body.classList.add('resizing');
  });
  // Listen at the document level as well: dragging must continue over either pane.
  document.addEventListener('pointermove', event => {
    if (drag?.pointer === event.pointerId) applyWidth(drag.width + drag.x - event.clientX);
  }, true);
  for (const type of ['pointerup', 'pointercancel'] as const) {
    document.addEventListener(type, event => { if (drag?.pointer === event.pointerId) endDrag(); }, true);
  }
  divider.addEventListener('lostpointercapture', event => { if (drag?.pointer === event.pointerId) endDrag(); });
  window.addEventListener('blur', endDrag);
  divider.addEventListener('dblclick', () => saveWidth(undefined));
  divider.addEventListener('keydown', event => {
    const { min, max } = bounds();
    if (event.key === 'ArrowLeft') saveWidth(Math.min(max, currentWidth + 24));
    else if (event.key === 'ArrowRight') saveWidth(Math.max(min, currentWidth - 24));
    else if (event.key === 'Home') saveWidth(undefined);
    else if (event.key === 'End') saveWidth(max);
    else return;
    event.preventDefault();
  });

  function render() {
    const visible = mode !== 'dictionary';
    const overlay = visible && (mode === 'expanded' || compact());
    if (overlay || !visible) endDrag();
    applyWidth();
    divider.hidden = !visible || overlay;
    if (!wasOverlay) articleScroll = window.scrollY;
    workspace.dataset.profile = overlay ? 'expanded' : mode;
    panel.hidden = !visible;
    panel.setAttribute('role', overlay ? 'dialog' : 'region');
    if (overlay) panel.setAttribute('aria-modal','true');
    else panel.removeAttribute('aria-modal');
    main.inert = overlay;
    reader.inert = overlay;
    sidebar.inert = overlay;
    for (const handle of document.querySelectorAll<HTMLElement>('#resizer,.mrz,.pd-mobile')) handle.inert = overlay;
    for(const button of [trigger,...otherTriggers])button.setAttribute('aria-expanded',String(visible && activeTrigger()===button));
    const expandLabel = mode === 'expanded' ? tr('Рядом со статьёй') : tr('Развернуть');
    if(platinum){
      close.textContent = workspace.dataset.reader==='reading' ? tr('К тексту')
        : main.querySelector('[data-article-action=analyse]') ? (uiEnglish()?'Back to entry':'К статье') : tr('Назад');
      expand.title=expandLabel;
      expand.setAttribute('aria-label',expandLabel);
      expand.textContent=mode==='expanded'?'◧':'⛶';
    }else{
      close.textContent = compact() ? tr('К словарям') : tr('Закрыть');
      expand.textContent = expandLabel;
    }
    expand.hidden = compact();
    document.documentElement.classList.toggle('profile-overlay', overlay);
    if (!overlay && window.scrollY !== articleScroll) window.scrollTo({top:articleScroll,behavior:'instant'});
    wasOverlay = overlay;
  }
  function hide(restoreFocus = true) {
    if (mode === 'dictionary') return;
    mode = 'dictionary';
    render();
    onClose();
    const previous=opener;
    opener=null;
    if(!restoreFocus)return;
    if(!platinum){activeTrigger().focus({preventScroll:true});return;}
    // The Platinum navigation is rebuilt by a MutationObserver on close.
    queueMicrotask(()=>{
      if(mode!=='dictionary')return;
      const candidates=[previous,main.querySelector<HTMLElement>('[data-article-action=analyse]'),
        ...document.querySelectorAll<HTMLElement>('.pd-nav [data-pd-action=linguistics],.pd-mobile [data-pd-action=search],.pd-mobile-home')];
      const target=candidates.find(node=>{
        if(!node||node.matches(':disabled')||node.closest('[inert]'))return false;
        const box=node.getBoundingClientRect();
        return box.width && box.height && box.right>0 && box.left<innerWidth;
      });
      target?.focus({preventScroll:true});
    });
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
    if (event.shiftKey ? document.activeElement === first || document.activeElement?.id==='fr-title' : document.activeElement === last) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  });
  narrow.addEventListener('change', render);
  let lastWidth = -1;
  const resize = () => {
    const width = workspace.clientWidth;
    if (mode !== 'dictionary' && (mode === 'expanded' || compact()) !== wasOverlay) render();
    else if (width !== lastWidth && !drag) applyWidth();
    lastWidth = width;
  };
  new ResizeObserver(resize).observe(workspace);
  new ResizeObserver(resize).observe(sidebar);
  window.addEventListener('resize', resize);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || mode === 'dictionary' ||
        document.querySelector('dialog[open]') ||
        (!panel.contains(document.activeElement) && ![trigger,...otherTriggers].some(b=>b===document.activeElement))) return;
    event.preventDefault();
    hide();
  });
  return {
    get visible() { return mode !== 'dictionary'; },
    get overlay() { return mode === 'expanded' || compact(); },
    open() {
      opener=document.activeElement?.closest<HTMLElement>('[data-article-action=analyse],[data-pd-action=linguistics],#reader-panel button')??null;
      mode = 'split'; render();
      if(platinum&&wasOverlay)panel.querySelector<HTMLElement>('#fr-title')?.focus({preventScroll:true});
    },
    refresh:render,
    hide,
  };
}
