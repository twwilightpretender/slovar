import { rgbOf, toneColor, toneOf, unifyInline } from './unify';

export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

const SOUND = /\.(wav|mp3|ogg|oga|flac|aac|m4a|spx|opus)$/i;
const RESFILE = /\.(css|png|jpe?g|gif|bmp|svg|webp|ico|ttf|otf|woff2?|js)$/i;

export interface Prepared {
  body: string; // очищенный HTML; ресурсы помечены data-res / data-snd, ссылки на статьи — data-w
  links: string[]; // таблицы стилей, на которые ссылается статья
  styles: string[]; // содержимое её <style>
}

/**
 * Очистка и подготовка HTML из словаря. Скрипты, формы и внешние адреса убираются; ссылки entry:// и
 * относительные становятся переходами по словарю; картинки и звук запрашиваются у словаря по имени.
 */
export function prepare(html: string, unify = false, privateMode = false): Prepared {
  // Template contents have an inert owner document, including during parsing.
  const template = privateMode ? document.createElement('template') : undefined;
  if (template) template.innerHTML = html;
  const doc = template?.content ?? new DOMParser().parseFromString(html, 'text/html');
  const links: string[] = [];
  const styles: string[] = [];
  // Drop inert subtrees and foreign namespaces before collecting CSS or serializing.
  doc.querySelectorAll('template,svg,math').forEach(e=>e.remove());
  doc.querySelectorAll('link').forEach((l) => {
    const rel = (l.getAttribute('rel') ?? '').toLowerCase();
    const href = l.getAttribute('href');
    if (href && rel.includes('stylesheet') && !rel.includes('alternate')) links.push(href);
  });
  if (!privateMode) doc.querySelectorAll('style').forEach((s) => { if (s.textContent) styles.push(s.textContent); });
  doc.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,title,noscript,audio,video,source,frame,frameset,portal,applet,textarea,input,button,select,option').forEach((e) => e.remove());

  doc.querySelectorAll('font[color]').forEach((f) => ((f as HTMLElement).style.color = f.getAttribute('color')!));
  const tags = new Set('HTML HEAD BODY A ABBR ACRONYM ADDRESS ARTICLE ASIDE B BDI BDO BIG BLOCKQUOTE BR CAPTION CENTER CITE CODE COL COLGROUP DD DEL DETAILS DFN DIV DL DT EM FIGCAPTION FIGURE FONT FOOTER H1 H2 H3 H4 H5 H6 HEADER HGROUP HR I IMG INS KBD LABEL LI MAIN MARK MENU NAV OL P PRE Q RP RT RUBY S SAMP SECTION SMALL SPAN STRIKE STRONG SUB SUMMARY SUP TABLE TBODY TD TFOOT TH THEAD TIME TR TT U UL VAR WBR'.split(' '));
  doc.querySelectorAll('*').forEach((el) => {
    if (!tags.has(el.tagName) || el.namespaceURI !== 'http://www.w3.org/1999/xhtml') { el.remove(); return; }
    // Most DSL spans have only a class. Avoid allocating an Attr array and
    // wrapper for every token. Other attributes still take the full filter.
    if (!el.hasAttributes() || (el.attributes.length === 1 && el.hasAttribute('class'))) return;
    for (const a of Array.from(el.attributes)) {
      const n = a.name.toLowerCase(), v = a.value.trim();
      if (n.startsWith('on') || !/^(?:data-res|data-snd|data-w|id|class|title|lang|dir|style|href|src|srcset|poster|color|face|size|width|height|alt|align|valign|border|cellpadding|cellspacing|colspan|rowspan|start|type|value|open|aria-[\w-]+)$/.test(n)) el.removeAttribute(a.name);
      else if (n === 'src') {
        el.removeAttribute(a.name);
        if (/^data:image\/(?:png|jpeg|gif|webp|bmp|avif);base64,/i.test(v) && el.tagName === 'IMG') el.setAttribute('src', v);
        else if (!/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(v) && el.tagName === 'IMG') el.setAttribute('data-res', v); // внешние адреса не грузим
      } else if (n === 'srcset' || n === 'poster') el.removeAttribute(a.name);
      else if (n === 'style') {
        if (/[\\]|url\s*\(|image-set\s*\(|expression|@import|\/\*/i.test(v)) el.removeAttribute(a.name);
        else if (unify) { const u = unifyInline(v); if (u) el.setAttribute('style', u); else el.removeAttribute('style'); }
      } else if ((n === 'face' || n === 'size') && unify && el.tagName === 'FONT') el.removeAttribute(a.name);
      else if (n === 'href') {
        const safeHref = v.replace(/[\u0000-\u0020\u007f]/g, '');
        const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(safeHref)?.[1]?.toLowerCase();
        const entry = /^(entry|bword):\/*(.*)$/i.exec(v);
        const snd = /^(sound|snd):\/*(.*)$/i.exec(v);
        if (entry) {
          el.setAttribute('data-w', decodeSafe(entry[2].replace(/#.*$/, '')));
          el.removeAttribute('href');
        } else if (snd) {
          el.setAttribute('data-snd', decodeSafe(snd[2]));
          el.removeAttribute('href');
        } else if (scheme === 'http' || scheme === 'https') {
          el.setAttribute('target', '_blank');
          el.setAttribute('rel', 'noopener noreferrer');
        } else if (scheme || v.startsWith('//') || v.startsWith('#') || !v) {
          if (scheme) el.removeAttribute('href'); // javascript:, file:, data: и т. п.
        } else { // относительная ссылка: звук, ресурс или другая статья
          const clean = v.replace(/#.*$/, '');
          el.removeAttribute('href');
          if (SOUND.test(clean)) el.setAttribute('data-snd', decodeSafe(clean));
          else if (!RESFILE.test(clean) && clean) el.setAttribute('data-w', decodeSafe(clean));
        }
      }
    }
  });
  doc.querySelectorAll('a.ref:not([data-w])').forEach((a) => a.setAttribute('data-w', (a.textContent ?? '').trim())); // ссылки DSL: адрес = текст
  doc.querySelectorAll('img:not([src]):not([data-res])').forEach((e) => e.remove());
  if (template) {
    doc.querySelectorAll('img').forEach(el => el.remove());
    doc.querySelectorAll('[href],[data-res],[data-snd]').forEach(el => {
      for (const attr of ['href','data-res','data-snd']) el.removeAttribute(attr);
    });
    // Preserve native typography. Dictionary CSS never supplies resource URLs.
    for (const el of doc.querySelectorAll<HTMLElement>('[style]')) {
      for (const name of Array.from(el.style)) {
        if (!/^(?:font-(?:family|size|weight|style|variant)|color|background-color|text-(?:align|indent|decoration-line)|vertical-align|line-height|white-space|letter-spacing|padding|width)$/.test(name))
          el.style.removeProperty(name);
      }
    }
  }
  return { body: template ? template.innerHTML : (doc as Document).body.innerHTML, links, styles };
}

function decodeSafe(s: string): string {
  try { return decodeURIComponent(s); } catch { return s; }
}

/**
 * Цвета без CSS словаря (DSL и др.) подстраиваем под тёмную тему (светлота не ниже 68%).
 * unify — «единые цвета»: цвет сводится к одному из оттенков приложения (см. unify.ts); styled — статья со своим CSS,
 * её в тёмной теме инвертирует фильтр, поэтому цвет задаётся для светлой основы.
 */
export function adaptColors(root: ParentNode, dark: boolean, unify = false, styled = false) {
  // One conversion per distinct color. Reading computed styles between writes
  // forces browsers to restyle long entries once per annotated word.
  const converted = new Map<string,string>();
  root.querySelectorAll<HTMLElement>('[style*="color"]').forEach((el) => {
    if (!el.style.color) return;
    if (!el.dataset.c) el.dataset.c = el.style.color;
    if (unify) {
      const bg = el.style.background || el.style.backgroundColor || el.style.backgroundImage;
      const rgb = bg ? null : rgbOf(el.dataset.c);
      const t = rgb && toneOf(rgb);
      el.style.color = t ? toneColor(t, styled ? 'styled' : dark ? 'dark' : 'light') : el.dataset.c;
      return;
    }
    if (!dark) { el.style.color = el.dataset.c; return; }
    const previous = converted.get(el.dataset.c);
    if (previous) { el.style.color = previous; return; }
    const rgb = rgbOf(el.dataset.c);
    if (!rgb) { el.style.color = el.dataset.c; return; }
    const [r, g, b] = rgb.map(x => x / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    let L = (mx + mn) / 2, h = 0;
    const s = mx === mn ? 0 : L > 0.5 ? (mx - mn) / (2 - mx - mn) : (mx - mn) / (mx + mn);
    if (mx !== mn) {
      const d = mx - mn;
      h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h *= 60;
    }
    L = Math.max(L, 0.68);
    el.style.color = `hsl(${h} ${Math.round(s * 100)}% ${Math.round(L * 100)}%)`;
    converted.set(el.dataset.c, el.style.color);
  });
}

/** CSS is text, never an HTML fragment (including literal closing style tags). */
export function appendStyles(root: ParentNode, sheets: string[]) {
  for (const css of sheets) { const style=document.createElement('style'); style.textContent=css; root.appendChild(style); }
}
