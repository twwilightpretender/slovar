import { thematicStyle } from '../core/thematic-source';

// Source-specific presentation only. No article data is stored in this code.
// Preserve source order and wording; never infer lexical relations from commas.
export type RowKind = 'heading'|'definition'|'meta'|'synonym'|'antonym'|'theme'|'text'|'example'|'collocation'|'pattern';
export interface LexicalRow {kind:RowKind; text:string}
export interface LexicalGroup {rows:LexicalRow[]}
export type ThesaurusStyle = 'larousse-dsl'|'larousse-mdx'|'larousse-stardict'|'pechoin';

export function thesaurusStyle(id:string):ThesaurusStyle|undefined {
  const name=id.normalize('NFC').toLowerCase();
  if(name.endsWith('fr-fr larousse synonymes et contraires 1.0.dsl'))return 'larousse-dsl';
  const thematic=thematicStyle(id);
  if(thematic==='pechoin')return thematic;
  if(name.endsWith('larousse multidico synonymes.ifo'))return 'larousse-stardict';
  if(name.endsWith('larousse synonymes.mdx'))return 'larousse-mdx';
}

const clean=(value:string)=>value.replace(/\u00a0/g,' ').trim();
const pos=/^(?:nom\b|verbe\b|adjectif\b|adverbe\b|locution\b|pronom\b|préposition\b|interjection\b|conjonction\b|déterminant\b|article\b)/i;
const relation=/^(Syn\.|Ant\.|Synonymes|Contraires|Antonymes)\s*[:|]?\s*(.*)$/i;
const kindOf=(label:string):RowKind=>/^syn/i.test(label)?'synonym':'antonym';
export function structureThesaurus(html:string,style:ThesaurusStyle):LexicalGroup[] {
  const template=document.createElement('template');template.innerHTML=html;const doc=template.content;
  doc.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,noscript,svg,audio,video').forEach(el=>el.remove());
  const groups:LexicalGroup[]=[];
  let current:LexicalGroup={rows:[]};
  const flush=()=>{if(current.rows.length)groups.push(current);current={rows:[]}};
  const add=(kind:RowKind,text:string)=>{if(text.trim())current.rows.push({kind,text:clean(text)})};
  const has=(kind:RowKind)=>current.rows.some(row=>row.kind===kind);
  if(style==='larousse-dsl'||style==='pechoin'){
    for(const node of [...doc.childNodes]){
      const row=clean(node.textContent||'');
      if(!row)continue;
      if(!(node instanceof HTMLElement)){add('text',row);continue;}
      if(style==='pechoin'){
        if(/^[IVXLCDM]+\.$/.test(row)){flush();add('heading',row);}
        else if(node.querySelector('.c-darkgray'))add('heading',row);
        else if(node.querySelector('.com') && node.classList.contains('m2') && node.querySelector('[style*="darkred"]'))add('theme',row);
        else add('text',row);
      }else{
        const match=row.match(relation);
        if(match){add(kindOf(match[1]),match[2]||match[1]);continue;}
        if(/^[IVXLCDM]+\.$/.test(row)){flush();add('heading',row);}
        else if(node.querySelector('.c-purple')){
          if(has('definition')||has('synonym')||has('antonym'))flush();
          add('definition',row);
        }else if(pos.test(row)){if(has('definition'))flush();add('meta',row);}
        else add('text',row);
      }
    }
  }else{
    // BR boundaries are source-defined. Keep blank lines as sense boundaries.
    doc.querySelectorAll('br').forEach(el=>el.replaceWith(document.createTextNode('\n')));
    let pending:RowKind|undefined;
    for(const sourceLine of (doc.textContent||'').replace(/\r/g,'').split('\n')){
      const row=clean(sourceLine);
      if(!row){pending=undefined;continue;}
      if(/\(synonymes\)\s*$/i.test(row)){flush();pending=undefined;add('heading',row);continue;}
      if(pos.test(row)||(/^\(.*\)$/.test(row)&&!has('definition'))){add('meta',row);continue;}
      if(style==='larousse-mdx'){
        // Explicit labels used in the MDX; do not tokenize punctuation inside a phrase.
        const labels=[...row.matchAll(/\b(SYN|CONTR)\s*:\s*/g)];
        if(labels.length){
          if(has('definition')||has('synonym')||has('antonym'))flush();
          const definition=row.slice(0,labels[0].index).replace(/^■\s*/,'').trim();
          add('definition',definition);
          labels.forEach((match,i)=>add(kindOf(match[1]),row.slice(match.index+match[0].length,labels[i+1]?.index??row.length)));
        }else if(row.startsWith('■')){if(has('definition'))flush();add('definition',row.slice(1));}
        else add('text',row);
      }else{
        const match=row.match(relation);
        if(match){pending=kindOf(match[1]);if(match[2])add(pending,match[2]);continue;}
        if(pending&&/^[-–•]\s*/.test(row)){add(pending,row.replace(/^[-–•]\s*/,''));continue;}
        if(has('definition')||has('synonym')||has('antonym'))flush();
        pending=undefined;
        add('definition',row);
      }
    }
  }
  flush();
  return groups;
}
