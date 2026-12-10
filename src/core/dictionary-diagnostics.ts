import {csvCell} from './coverage';
import type {Source} from './protocol';

export const findingLabels = {
  emptyMain: 'Файл пуст. Проверьте копию основного файла.',
  emptyIndex: 'Читалка открыла источник с нулём заголовков. Проверьте формат исходного файла.',
  missingIndex: 'Нет индекса StarDict. Проверьте соседний .idx, .idx.gz или .idx.dz.',
  missingBody: 'Нет статей StarDict. Проверьте соседний .dict или .dict.dz.',
  unsupported: 'Для этого формата нет читалки.',
  openFailed: 'Читалка не открыла источник. Подробности в настройках диагностики.',
  opaque: 'Эвристика: заголовок похож на числовой или шестнадцатеричный идентификатор.',
  headingReplacement: 'Эвристика: в заголовке есть символ замены U+FFFD. Проверьте кодировку.',
  sameKey: 'Дополнительные записи с тем же поисковым ключом, включая омонимы и варианты написания.',
  articleRead: 'Не удалось прочитать выбранную запись.',
  articleReplacement: 'Эвристика: в прочитанной статье есть символ замены U+FFFD.',
  missingRedirect: 'Читалка не нашла цель прямой ссылки в этом словаре.',
  ambiguousRedirect: 'У прямой ссылки несколько подходящих записей.',
  missingResource: 'Читалка не нашла локальный файл изображения или звука DSL.',
} as const;
export type Finding = keyof typeof findingLabels;
const kinds = {
  emptyMain:'fault', emptyIndex:'observation', missingIndex:'fault', missingBody:'fault', unsupported:'compatibility', openFailed:'fault',
  opaque:'heuristic', headingReplacement:'heuristic', sameKey:'observation', articleRead:'fault',
  articleReplacement:'heuristic', missingRedirect:'fault', ambiguousRedirect:'observation', missingResource:'fault',
} as const satisfies Record<Finding,string>;
export interface DiagnosticReport {
  version: 1; sourceId:string; format:string; generation:number;
  reader:'ready'|'unsupported'|'failed'; records:number|null; indexComplete:boolean;
  visible:number; hidden:number; sampleLimit:number; sampleSlots:number; attempted:number; skippedHidden:number;
  cancelled:boolean; resources:'unverified'|'dsl-loose-presence'; resourceChecks:number; skippedResourceRefs:number;
  findings:Partial<Record<Finding,{kind:typeof kinds[Finding];count:number;entries:number[]}>>;
}
export function flag(r:DiagnosticReport, code:Finding, entry?:number) {
  const item=r.findings[code]??={kind:kinds[code],count:0,entries:[]};
  item.count++;
  if(entry!==undefined && item.entries.length<5 && !item.entries.includes(entry+1))item.entries.push(entry+1);
}
export function checkFiles(r:DiagnosticReport, source:Source) {
  if(!source.main.size)flag(r,'emptyMain');
  if(r.records===0)flag(r,'emptyIndex');
  if(source.format==='stardict'){
    if(!(source.aux.idx || source.aux['idx.gz'] || source.aux['idx.dz']))flag(r,'missingIndex');
    if(!(source.aux.dict || source.aux['dict.dz']))flag(r,'missingBody');
  }
  if(r.reader==='unsupported')flag(r,'unsupported');
  if(r.reader==='failed')flag(r,'openFailed');
}
export function diagnosticCsv(r:DiagnosticReport) {
  const rows:(string|number)[][]=[['sourceId','field','value','kind','recordNumbers']];
  for(const [k,v] of Object.entries(r)){
    if(k!=='sourceId'&&k!=='findings')rows.push([r.sourceId,k,String(v),'','']);
  }
  for(const [code,item] of Object.entries(r.findings))rows.push([r.sourceId,code,item.count,item.kind,item.entries.join(' ')]);
  return rows.map(row=>row.map(csvCell).join(',')).join('\r\n');
}
