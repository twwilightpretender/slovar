/** Le Robert & CLE has a native night palette. Use the app's selected theme,
 * rather than the system preference, and do not invert its rendered pixels. */
export function isRobertCle(filename:string):boolean{
  return /^Le_Robert_CLE_Dictionnaire_du_francais\.mdx$/i.test(filename);
}

export function cleThemeCss(css:string):string{
  if(!/prefers-color-scheme\s*:\s*dark/i.test(css))return css;
  const sheet=new CSSStyleSheet();
  sheet.replaceSync(css);
  return [...sheet.cssRules].map(rule=>{
    if(rule instanceof CSSMediaRule && /^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(rule.conditionText)){
      return [...rule.cssRules].map(child=>child instanceof CSSStyleRule
        ? ':host([data-cle-theme="dark"]) :is('+child.selectorText+'){'+child.style.cssText+'}'
        : '').join('\n');
    }
    return rule.cssText;
  }).join('\n');
}
