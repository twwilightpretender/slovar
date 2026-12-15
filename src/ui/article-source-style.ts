import { adaptColors } from './render';
import { fontFaceNames, unifyCss } from './unify';

export interface SourceStyle {
  unifiedFont: boolean;
  unifiedColor: boolean;
  sourceStyles?: HTMLStyleElement[];
}

export function adaptArticleColors(art: HTMLElement, dark: boolean) {
  const unified = art.classList.contains('ap-custom') && art.classList.contains('ap-unified-color');
  if (art.matches('.grimm-native,.cle-native,.oed-native')) return;
  const styled = art.classList.contains('dict');
  if (!styled || art.classList.contains('ap-unified-color')) adaptColors(art, !styled && dark, unified, styled);
}

/** Switch the already-sanitized edition in place, retaining ranges and event handlers.
 * Keep typefaces provided by the publisher or needed for special characters. */
export function sourceStyle(art: HTMLElement, {unifiedFont, unifiedColor, sourceStyles = []}: SourceStyle) {
  const original = sourceStyles.map(style => style.textContent ?? '');
  const faces = fontFaceNames(original.join('\n'));
  const fontOnly = {font: true, color: false};
  const capture = () => Array.from(art.querySelectorAll<HTMLElement>('[style*="font" i],[style*="line-height" i],font[size],font[face]'), node => {
    const style = node.getAttribute('style'), face = node.getAttribute('face'), size = node.getAttribute('size');
    const changed = style && unifyCss(style, faces, fontOnly);
    const keepFace = face && unifyCss('font-family:' + face, faces, fontOnly);
    return (custom: boolean) => {
      if (style && style !== changed) node.setAttribute('style', custom ? changed! : style);
      if (face && !keepFace) custom ? node.removeAttribute('face') : node.setAttribute('face', face);
      if (size) custom ? node.removeAttribute('size') : node.setAttribute('size', size);
    };
  });
  let inline: ReturnType<typeof capture> | undefined;
  let last = '';
  return (custom: boolean) => {
    const {apFont} = art.dataset;
    const font = custom && (unifiedFont || apFont !== 'auto');
    const color = custom && unifiedColor && !art.classList.contains('cle-native');
    const key = [font, color, custom].join('/');
    if (last === key) return;
    const initial = !last;
    last = key;
    for (const name of ['grimm', 'oed', 'tlf']) {
      if (art.classList.contains(name + '-native')) art.classList.toggle(name + '-unified', font);
    }
    sourceStyles.forEach((sheet, i) => {
      const css = font || color ? unifyCss(original[i], faces, {font, color}) : original[i];
      if (sheet.textContent !== css) sheet.textContent = css;
    });
    if (font) inline ??= capture();
    if (inline) for (const apply of inline) apply(font);
    if (!initial) adaptArticleColors(art, document.documentElement.dataset.theme === 'dark');
  };
}
