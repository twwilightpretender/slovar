export const localResource=(name:string)=>!!name && !/^(?:[a-z][a-z0-9+.-]*:|[\\/]{2})/i.test(name.trim()) && !/[\u0000-\u001f\u007f"'()]/.test(name);
/** Ресурсы статей на стороне страницы: blob-ссылки на картинки/звук и подготовка CSS словарей. */
type Fetcher = (dict: number, name: string) => Promise<{ mime: string; data: ArrayBuffer | null }>;

const BS = String.fromCharCode(92);

function joinPath(base: string, rel: string): string {
  if (rel.startsWith('/')) return rel.slice(1);
  const out: string[] = [];
  for (const part of (base ? base + '/' + rel : rel).split('/')) {
    if (part === '..') out.pop();
    else if (part && part !== '.') out.push(part);
  }
  return out.join('/');
}
const dirOf = (p: string) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');

async function replaceAsync(s: string, re: RegExp, fn: (m: RegExpExecArray) => Promise<string>): Promise<string> {
  const parts: (string | Promise<string>)[] = [];
  let last = 0;
  for (let m: RegExpExecArray | null; (m = re.exec(s)); ) {
    parts.push(s.slice(last, m.index), fn(m));
    last = m.index + m[0].length;
  }
  parts.push(s.slice(last));
  return (await Promise.all(parts)).join('');
}

/**
 * Внутри Shadow DOM нет <html>/<body>/:root — правила словаря про них переносим на корень статьи.
 * Правила внутри @media тоже обрабатываются: «заголовок» перед { разбирается только если это не @-правило.
 */
export function scopeCss(css: string): string {
  const html = new RegExp('(^|[\\s,>+~])(html|body)(?![\\w-])', 'gi');
  return css.replace(/([^{}]+)\{/g, (m, sel: string) => {
    if (sel.trim().startsWith('@')) return m;
    return sel.replace(html, '$1.art').replace(/:root/g, '.art') + '{';
  });
}

export class Resources {
  private urls = new Map<string, Promise<string | null>>();
  private css = new Map<string, Promise<string>>();
  private fontStyle?: HTMLStyleElement;
  private generation = 0;
  private blobs = new Set<string>();
  constructor(private fetcher: Fetcher) {}

  reset() {
    this.generation++;
    for (const url of this.blobs) URL.revokeObjectURL(url);
    this.blobs.clear(); this.urls.clear(); this.css.clear();
    this.fontStyle?.remove(); this.fontStyle=undefined;
  }

  /** blob-ссылка на ресурс словаря (null — такого ресурса нет). */
  url(dict: number, name: string): Promise<string | null> {
    const generation=this.generation;
    const k = dict + '\0' + name;
    let p = this.urls.get(k);
    if (!p) {
      p = this.fetcher(dict, name).then(r => {
        if (generation!==this.generation || !r.data) return null;
        const url=URL.createObjectURL(new Blob([r.data], {type:r.mime})); this.blobs.add(url); return url;
      }, () => null);
      this.urls.set(k, p);
    }
    return p;
  }

  async text(dict: number, name: string): Promise<string | null> {
    const generation=this.generation;
    const r = await this.fetcher(dict, name).catch(() => null);
    return generation===this.generation && r?.data ? new TextDecoder('utf-8').decode(r.data) : null;
  }

  /** Таблица стилей словаря по ссылке из статьи: @import раскрыт, url(...) заменены на blob, внешние адреса убраны. */
  stylesheet(dict: number, href: string, depth = 0): Promise<string> {
    if (!localResource(href)) return Promise.resolve('');
    const generation=this.generation;
    const k = dict + '\0' + href + '\0' + depth;
    let p = this.css.get(k);
    if (!p) {
      p = (async () => {
        const text = await this.text(dict, href);
        return text === null || generation!==this.generation ? '' : this.process(dict, text, dirOf(href.split(BS).join('/')), depth);
      })().catch(error=>{console.warn('Dictionary stylesheet omitted',dict,error);return '';});
      this.css.set(k, p);
    }
    return p;
  }

  /** CSS из тегов <style> внутри статьи. */
  inline(dict: number, css: string): Promise<string> {
    return this.process(dict, css, '', 0).catch(error=>{console.warn('Dictionary inline stylesheet omitted',dict,error);return '';});
  }

  private async process(dict: number, css: string, dir: string, depth: number): Promise<string> {
    const generation=this.generation;
    // Decode CSS escapes before examining resource syntax.
    css=css.replace(/\\([0-9a-f]{1,6})\s?|\\([^\r\n])/gi, (_,hex,char)=>hex?String.fromCodePoint(Math.min(parseInt(hex,16)||0xfffd,0x10ffff)):char);
    css = css.replace(/\/\*[\s\S]*?\*\//g, '');
    css = await replaceAsync(css, /@import\s+(?:url\(\s*)?(['"]?)([^'")\s;]+)\1\s*\)?[^;]*;/g, async (m) =>
      generation===this.generation && depth < 3 && localResource(m[2]) ? this.stylesheet(dict, joinPath(dir, m[2]), depth + 1) : '',
    );
    css=css.replace(/@import\b[^;]*(?:;|$)/gi,'');
    css = await replaceAsync(css, /@namespace\s+(?:[\w-]+\s+)?(?:url\(\s*(?:"[^"]*"|'[^']*'|[^()'"]*)\s*\)|"[^"]*"|'[^']*')\s*;|url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, async (m) => {
      // Namespace identifiers are not fetched resources. Keep them intact for selectors.
      if(m[2]===undefined)return m[0];
      const u = m[2].trim();
      if (generation!==this.generation) return 'url("")';
      if (this.blobs.has(u)) return m[0];
      if (!localResource(u)) return 'url("")'; // внешние адреса не грузим
      const b = await this.url(dict, joinPath(dir, u));
      return b ? `url("${b}")` : 'url("")';
    });
    if (generation!==this.generation) return '';
    // image-set accepts bare string URLs; discard those declarations conservatively.
    css=css.replace(/[^{};]+:[^{};]*(?:image-set|expression)\s*\([^{};]*(?:;|(?=}))/gi,'');
    // Let the browser parse declaration boundaries, then keep only URLs we created.
    // This also catches quoted URLs containing punctuation and CSS string URL forms.
    const sheet=new CSSStyleSheet();
    try { sheet.replaceSync(css); } catch { return ''; }
    const clean=(rules:CSSRuleList,drop:(index:number)=>void)=>{
      for(let index=rules.length-1;index>=0;index--){
        const rule=rules[index];
        // CSSOM forbids deleting @namespace while ordinary rules remain.
        // CSSNamespaceRule (type 10) is declarative and cannot initiate a fetch.
        if(rule.type===10)continue;
        if(!('style' in rule)&&!('cssRules' in rule)){drop(index);continue;}
        if('style' in rule){
          const style=(rule as CSSStyleRule).style;
          for(const property of Array.from(style)){
            const value=style.getPropertyValue(property);
            let unsafe=/image-set\s*\(|expression\s*\(|(?:^|[^-])src\s*\(/i.test(value);
            if(/url\s*\(/i.test(value)){
              const remainder=value.replace(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^()\s]*))\s*\)/gi,(_,a,b,c)=>{
                if(!this.blobs.has(a??b??c))unsafe=true;
                return '';
              });
              if(/url\s*\(|\\/i.test(remainder))unsafe=true;
            }
            if(unsafe)style.removeProperty(property);
          }
        }
        if('cssRules' in rule)clean((rule as CSSGroupingRule).cssRules,i=>(rule as CSSGroupingRule).deleteRule(i));
      }
    };
    clean(sheet.cssRules,i=>sheet.deleteRule(i));
    css=Array.from(sheet.cssRules,rule=>rule.cssText).join('\n');
    css = scopeCss(css);
    this.hoistFonts(css);
    return css;
  }

  /** @font-face внутри Shadow DOM работает не во всех браузерах: дублируем правила в документ. */
  private hoistFonts(css: string) {
    const faces = css.match(/@font-face\s*\{[^}]*\}/g);
    if (!faces) return;
    if (!this.fontStyle) {
      this.fontStyle = document.createElement('style');
      document.head.appendChild(this.fontStyle);
    }
    this.fontStyle.textContent += faces.join('\n');
  }
}
