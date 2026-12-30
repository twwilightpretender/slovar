import './ui/desktop-recover';
import {groupSettings} from './ui/settings-groups';
import {requestText} from './ui/request-text';
import {searchSuggestions} from './ui/search-suggestions';
import {attachCoverage} from './ui/coverage';
import {coverageLemmas} from './linguistics/client';
import {isGdosName,gdosId,gdosAux} from './core/gdos';
import {formatGdos} from './ui/gdos';
import GDOS_CSS from './ui/gdos.css?inline';
import {tr,uiEnglish,localizeStaticShell} from './ui/locale';
import {englishLocalStyle,englishUsageStyle,structureEnglishLocal} from './ui/en-local-format';
import './style.css';
import './ui/workspace.css';
import './ui/visual-polish.css';
import './ui/mobile-load.css';
import {countSignature,parseCounts,parsePresets,estimateSource,summarizeLoad,type SourceLoad} from './ui/mobile-load';
import {platinumPreview,installPlatinum} from './ui/platinum';
import {installInterfaceSwitch} from './ui/interface-mode';
import {installFlashcards} from './ui/platinum-cards';
import {exactCardParts,readingLocation,type Flashcard} from './core/flashcards';
import {catalogueLanguage} from './core/usage-analytics';
import {publicTelemetry,installPublicAnalyticsSettings} from './ui/public-analytics';
import {coverById,coverReserve,setCoverPack} from './ui/platinum-covers';
import {readCoverPack} from './storage/cover-pack';
import { renderHome } from './ui/home';
import { attachLibrary,type LibraryRow } from './ui/library';
import {attachStorageManager} from './ui/storage-manager';
import { attachConceptCompare,type ConceptResult,type ConceptSeed } from './ui/concept-compare';
import { inferredMetadata,metadata,setMetadata,types } from './ui/library-meta';
import { collections,collection } from './ui/library-collections';
import { smartName,smartAcademic,academicCompare,applySmart,undoSmart,stopSmartAcademic } from './ui/smart-librarian';
import { key } from './core/normalize';
import type { ArticlePart, DictStatus, FtHit, Req, Res, Source } from './core/protocol';
import {
  askAccess, canPick, fromDrop, fromFileList, groupSources, hasAccess, loadHandle, pickFolder, saveHandle, walkHandle,
  type Entry,
} from './storage/folder';
import {
  cloudCapabilities, cloudEntries, cloudRevision, discoverCachedClouds, cloudSupported, googleKey, hasBuiltinGoogleKey, isGoogle, listCloud, normalizeLink, planSync, setGoogleKey, syncCloud,
  type CloudItem,
} from './storage/cloud';
import { groupLabel, assign, loadLayout, move, moveGroup, newGroupId, saveLayout, shiftGroup, guessLang } from './ui/layout';
import { planLocalDeletion, askDeletePermission, executeLocalDeletion } from './storage/local-delete';
import { nameKey, readDisplayNames } from './storage/display-names';
import ART_CSS from './ui/article.css?inline';
import ARTICLE_PRESENTATION_CSS from './ui/article-presentation.css?inline';
import {configureArticlePresentation} from './ui/article-presentation';
import CLE_CSS from './ui/robert-cle.css?inline';
import OED_CSS from './ui/oed2.css?inline';
import GRIMM_CSS from './ui/grimm.css?inline';
import {openCorpus} from './ui/corpus-explorer';
import {isBbi,isActivator,isRey,isOxford,isDwdsProfile,isCollins} from './core/renaissance';
import {openHistorical} from './ui/historical-explorer';
import {isTlf,formatTlf} from './ui/tlf-native';
import {lexBefore,lexAfter} from './ui/renaissance';
import {isGrandRobert} from './core/robert-tableaux';
import {linkTableaux,type TableauLookup} from './ui/robert-tableaux';
import {isGrimm2,grimmArticle} from './ui/grimm';
import {isOed2Article,isOed2Sheet} from './ui/oed2';
import { isRobertCle, cleThemeCss } from './ui/robert-cle';
import { buildSearchRegex, parseTerms } from './core/fold';
import { groupDuplicates } from './core/dups';
import { esc, prepare, appendStyles } from './ui/render';
import {adaptArticleColors} from './ui/article-source-style';
import {installArticleSettings} from './ui/article-settings';
import { setting, strings, stringMap, numberMap, record } from './ui/settings';
import { EngineClient } from './ui/engine-client';
import { Resources } from './ui/resources';
import { attachProfile } from './linguistics/panel';
import { readerLemmasFor } from './linguistics/client';
import { languages,profileLanguages,isProfileLanguage,type ReaderLanguage,type ProfileLanguage } from './linguistics/languages';
import { attachReader } from './ui/reader';
import {configureReaderStorage,isReaderStorageEvent} from './ui/reader-storage';
import { roleOf, setRole, resetRole, roleLabels, articleText, type SourceRole, type LocalThesaurusResult } from './ui/thesaurus';
import { thesaurusStyle, structureThesaurus } from './ui/thesaurus-format';
import { isThematicSource, thematicStyle } from './core/thematic-source';
import { refreshThematicMentions, type ThematicLookup, type ThematicScope } from './ui/thematic-mentions';

import {preferenceGet,preferenceSet,counterRequestAllowed,authenticatedProfileIdentity,platinumPreference,savePlatinumPreference,flashcardsAvailable} from './private/profile-storage';
import {PrivateApi} from './private/api';
import {PrivateCatalogue} from './private/catalogue';
import './ui/classic.css';

const privateMode = import.meta.env.MODE === 'private-unified';
const desktopMode=import.meta.env.MODE==='desktop';
let desktop:ReturnType<typeof import('./ui/desktop-client').desktopClient>|undefined;
const privateReader=privateMode&&platinumPreview&&!!authenticatedProfileIdentity();
if(privateReader)configureReaderStorage(authenticatedProfileIdentity());
const readerAvailable=!privateMode||privateReader;
localizeStaticShell();
let catalogue: PrivateCatalogue | undefined;
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const store = {
  get: (k: string, d = '') => { try { return preferenceGet(k) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { preferenceSet(k, v); } catch { /* ok */ } },
};

/* ---------- worker ---------- */
let seq = 0;
let onDict: (idx: number, s: DictStatus) => void = () => {};
const streams = new Map<number, (m: Extract<Res, { t: 'ft' }>) => void>();
const diagnosticProgress=new Map<number,(phase:'index'|'articles',done:number,total:number)=>void>();
const engine = new EngineClient(
  () => new Worker(new URL('./worker/engine.worker.ts', import.meta.url), {type:'module'}),
  m => { if(m.t==='dict')onDict(m.idx,m.status); else if(m.t==='diagnostic-progress')diagnosticProgress.get(m.id)?.(m.phase,m.done,m.total); else if(m.t==='ft')streams.get(m.id)?.(m); },
  error => workerFailed(error),
);
type NoId<T> = T extends unknown ? Omit<T, 'id'> : never;
function call<T extends Res>(m: NoId<Req>): Promise<T> {
  const request = {...m,id:++seq} as Req;
  if (privateMode) return catalogue ? catalogue.request(request) as Promise<T> : Promise.reject(Error(tr('Каталог ещё не загружен.')));
  return engine.call<T>(request);
}

let res = new Resources((dict, name) => call<Extract<Res, { t: 'resource' }>>({ t: 'resource', dict, name }));
let audio: HTMLAudioElement | null = null;
let audioBlob:string|undefined, audioRequest=0;
function stopSound(){audioRequest++;audio?.pause();audio=null;if(audioBlob)URL.revokeObjectURL(audioBlob);audioBlob=undefined;}
async function playSound(dict: number, name: string, control?:HTMLElement) {
  stopSound();const token=audioRequest,generation=ingestGeneration;
  try{
    let u:string|null;
    if(/\.spx$/i.test(name)){
      const r=await call<Extract<Res,{t:'resource'}>>({t:'resource',dict,name});
      if(!r.data)throw Error(tr('Аудиофайл не найден'));
      const {decodeSpeex}=await import('./ui/speex');const wav=await decodeSpeex(new Uint8Array(r.data));
      if(token!==audioRequest||generation!==ingestGeneration)return;
      u=audioBlob=URL.createObjectURL(wav);
    }else u=await res.url(dict,name);
    if(token!==audioRequest||generation!==ingestGeneration)return;
    if(!u)throw Error(tr('Аудиофайл не найден'));
    audio=new Audio(u);await audio.play();if(control)control.title=tr('Воспроизвести');
  }catch(error){if(token!==audioRequest)return;stopSound();if(control){control.title=tr('Не удалось воспроизвести: ')+String(error);control.setAttribute('aria-label',control.title);}const d=document.createElement('dialog');d.className='lex-dialog';const p=document.createElement('p');p.textContent=tr('Не удалось воспроизвести локальную запись: ')+String(error);const b=document.createElement('button');b.textContent=tr('Закрыть');b.onclick=()=>d.close();d.append(p,b);document.body.append(d);d.addEventListener('close',()=>d.remove());d.showModal();}
}

/* ---------- состояние ---------- */
let sources: Source[] = [];
let status: DictStatus[] = [];
let enabled: boolean[] = [];
let ready = false;
let thematicGeneration: number | undefined;
let folderName = '';
const off = new Set<string>(setting('off',strings,[]));
const lay = loadLayout();

const pdIcon=(i:number)=>{const url=coverById(sources[i].id)||coverReserve;return '<img class="pd-cover" alt="" src="'+esc(url)+'">';};
const COLORS = ['--d1', '--d2', '--d3', '--d4', '--d5', '--d6', '--d7', '--d8'];
const color = (i: number) => `var(${COLORS[i % COLORS.length]})`;
const FMT: Record<string, string> = { mdx: 'MDict', dsl: 'DSL', stardict: 'StarDict', slob: 'Slob', bgl: 'BGL', gls: 'GLS' };

/** Название, заданное пользователем в списке слева (id словаря → название). */
const names: Record<string, string> = setting('dnames',stringMap,{});
/** Скрытые словари (id → название на момент скрытия): не загружаются вовсе, возвращаются из «Дубли и скрытые». */
const hidden: Record<string, string> = setting('dhidden',stringMap,{});
/** Группы словарей, которые пользователь отметил как «не дубли» (ключ — отсортированные id через |). */
const notDup = new Set<string>(setting('notdup',strings,[]));
let editingId = '', editValue = ''; // переименование строки списка на месте
let folderNames = new Map<string, string>();
let ingestGeneration = 0;

function dictName(i: number): string {
  return names[sources[i].id] || defaultName(i);
}
function defaultName(i: number): string {
  return folderNames.get(nameKey(sources[i].id)) || smartName(sources[i].id) || origName(i);
}
/** Название из самого словаря (или из имени файла). */
function origName(i: number): string {
  const s = status[i];
  const base = sources[i].main.name.replace(/\.(mdx|dsl(\.dz)?|ifo|slob|bgl|gls)$/i, '');
  const raw = s?.s === 'ready' ? s.title : '';
  if (privateMode) return raw || base;
  const t = raw ? (new DOMParser().parseFromString(raw, 'text/html').documentElement.textContent ?? '').trim() : '';
  return t && !/^title\b/i.test(t) && t.length < 60 ? t : base;
}

/* частота использования словарей: открытие карточки, переход из списка, щелчок внутри статьи */
const usage: Record<string, number> = setting('usage',numberMap,{});
let rankOn = store.get('rank') === '1';
let uniFont = store.get('unifont') === '1'; // «единый шрифт и размер»: у статей со своим CSS убираем шрифты и абсолютные размеры
let uniColor = store.get('unicolor') === '1'; // «единые цвета»: цвета текста сводятся к восьми оттенкам приложения (ui/unify.ts)
const usedInView = new Set<number>(); // в одной показанной статье словарь засчитывается один раз
function useDict(i: number, once = false) {
  if (once) { if (usedInView.has(i)) return; usedInView.add(i); }
  const id = sources[i]?.id;
  if (!id) return;
  usage[id] = (usage[id] ?? 0) + 1;
  if (!privateMode) {
    store.set('usage', JSON.stringify(usage));
    publicTelemetry.record('source_access');
    const st=status[i],n=sources[i].main.name;
    publicTelemetry.record('language_'+catalogueLanguage(id,st?.s==='ready'?st.lang:undefined));
    // Fixed public dictionary-family labels only, never raw filenames or user titles.
    const family=isGdosName(n)?'gdos':isGrimm2(n)?'grimm':isGrandRobert(n)?'grand_robert':isRey(n)?'alain_rey':isDwdsProfile(n)?'dwds':isBbi(n)?'bbi':isActivator(n)?'longman_activator':isOxford(n)?'oxford_collocations':isCollins(n)?'collins':isTlf(n)?'tlf':/^(?:OED|Oxford English Dictionary)(?:[ _.-]|$)/i.test(n)?'oed':'other';
    publicTelemetry.record('dict_'+family);
  }
}

/** Словари, участвующие в поиске: отмечены галочкой и входят в выбранную группу. */
/** Избранные словари: остаются в своих группах, а режим «только избранные» ограничивает ими поиск и список. */
const FAV_SCOPE = '__fav';
const fav = new Set<string>(setting('fav',strings,[]));
const saveFav = () => store.set('fav', JSON.stringify([...fav]));
const favCount = () => sources.filter((s) => fav.has(s.id)).length;
const inScope = (i: number) => !lay.scope || (lay.scope === FAV_SCOPE ? fav.has(sources[i].id) : lay.scope.startsWith('lib:') ? !!collection(lay.scope)?.members.includes(sources[i].id) : lay.of[sources[i].id] === lay.scope);
const normalMask = () => enabled.map((on,i)=>on && roleOf(sources[i].id,origName(i))!=='thesaurus');
const mask = () => normalMask().map((on, i) => on && inScope(i));
function noSearchDictionaries(){
  return ready&&sources.length>0&&status.some(s=>s.s==='ready')&&!mask().some((on,i)=>on&&status[i]?.s==='ready');
}
function setDictionariesEnabled(on:boolean,ids?:ReadonlySet<string>){
  const generation=ingestGeneration,changed:number[]=[];
  const set=(i:number,value:boolean)=>{
    enabled[i]=value;
    if(value)off.delete(sources[i].id);else off.add(sources[i].id);
  };
  const save=()=>{store.set('off',JSON.stringify([...off]));applyLibraryChange();};
  for(let i=0;i<sources.length;i++){
    if(status[i]?.s!=='ready'||enabled[i]===on||(ids&&!ids.has(sources[i].id)))continue;
    changed.push(i);set(i,on);
  }
  if(!changed.length)return;
  save();
  return ()=>{
    if(ingestGeneration!==generation)return;
    for(const i of changed)if(enabled[i]===on)set(i,!on);
    save();
  };
}
const thesaurusMask = () => enabled.map((on,i)=>on && roleOf(sources[i].id,origName(i))!=='dictionary');
function academicIds(ids:string[],idx:Map<string,number>,gid:string){
  if(!gid.startsWith('auto:')||!ids.some(smartAcademic))return ids;
  const info=new Map(ids.map(id=>{const i=idx.get(id)!;return [id,{meta:sourceMeta(i).value,name:dictName(i)}] as const;}));
  return ids.sort((a,b)=>Number(smartAcademic(b))-Number(smartAcademic(a))||(smartAcademic(a)&&smartAcademic(b)?academicCompare(info.get(a)!,info.get(b)!):0));
}
/** Порядок показа словарей: ручные группы сохраняются, академический режим — отдельный слой. */
function displayOrder(): number[] {
  const idx = new Map(sources.map((s, i) => [s.id, i]));
  const out: number[] = [];
  for (const g of lay.groups) {
    const ids = lay.order.filter((id) => lay.of[id] === g.id && idx.has(id));
    if (rankOn) ids.sort((a, b) => (usage[b] ?? 0) - (usage[a] ?? 0));
    else academicIds(ids,idx,g.id);
    for (const id of ids) out.push(idx.get(id)!);
  }
  for (let i = 0; i < sources.length; i++) if (!out.includes(i)) out.push(i);
  return out;
}

/* ---------- загрузка словарей ---------- */
let activeDirectory:FileSystemDirectoryHandle|undefined;
let activeCloudLink:string|undefined;
let deletingSource=false;
let mobileSelection: Set<string> | undefined;
const mobileCloud = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (touchUI && innerWidth <= 900);
const mobileChoiceKey = (link:string) => 'mobile-cloud-selection:'+link;
const mobileCountsKey = (link:string) => 'mobile-cloud-counts:'+link;
const mobilePendingKey = (link:string) => 'mobile-cloud-pending:'+link;
const mobileGoodKey = (link:string) => 'mobile-cloud-good:'+link;
const mobilePresetsKey = (link:string) => 'mobile-cloud-presets:'+link;
let mobileLoadAttempt:{link:string;ids:string[]}|undefined;


async function ingest(entries: Entry[], label: string, root?:FileSystemDirectoryHandle) {
  if (privateMode) return;
  const generation = ++ingestGeneration;
  mobileSwitch.hidden=true;
  if(!label.startsWith('☁ ')){activeCloudLink=undefined;mobileSelection=undefined;mobileLoadAttempt=undefined;}
  activeDirectory=root??(entries===lastEntries?activeDirectory:undefined);
  articleSeq++; dismissSuggestions(); ready=false; thematicGeneration=undefined;
  out.replaceChildren(); stopSound(); res.reset();
  res=new Resources((dict,name)=>call<Extract<Res,{t:'resource'}>>({t:'resource',dict,name}));
  streams.clear(); ftId=0; engine.restart();
  const groupedSources = groupSources(entries);
  const [displayNames, covers] = await Promise.all([readDisplayNames(entries), readCoverPack(entries, groupedSources.map(s=>s.id))]);
  if (generation !== ingestGeneration) return;
  folderNames = displayNames;setCoverPack(covers);
  resetReaderLookup();
  articleSeq++;
  lastEntries = entries;
  lastLabel = label;
  folderName = label;
  sources = groupedSources.filter((x) => !hidden[x.id] && (!label.startsWith('☁ ') || !mobileSelection || mobileSelection.has(x.id)));
  status = sources.map(() => ({ s: 'queued' }) as DictStatus);
  enabled = sources.map((s) => !off.has(s.id));
  window.dispatchEvent(new Event('library-source-changed'));
  ready = false;
  thematicGeneration = undefined;
  refreshThematicMentions();
  q.disabled = true;
  q.placeholder = tr('Идёт загрузка словарей…');
  out.innerHTML = '<div class="empty" role="status" id="dict-load-progress">'+tr('Открываю словари…')+'</div>';
  renderDicts();
  const snapshot = sources;
  onDict = (i, s) => {
    if(generation!==ingestGeneration)return;
    if(desktopMode&&s.s==='error')window.platinumDesktop?.fault?.('dictionary');
    status[i] = s; renderDicts();
    const progress=document.getElementById('dict-load-progress');
    if(progress){
      const n=status.filter(x=>x.s==='ready'||x.s==='error'||x.s==='skipped').length;
      progress.textContent=n===sources.length ? 'Собираю общий поисковый индекс…' : 'Открываю словари: '+n+' из '+sources.length;
    }
  };
  const loading = call<Extract<Res, { t: 'loaded' }>>({ t: 'load', sources });
  if (!sources.length) {
    out.innerHTML = '<div class="empty pd-ui-label">'+tr('В этой папке не нашлось словарей (нужны файлы .mdx, .dsl, .ifo, .slob, .bgl, .gls).')+'</div>';
    welcome();
  }
  const r = await loading.catch(error => {
    if (snapshot === sources && generation === ingestGeneration) workerFailed(error instanceof Error?error:new Error(String(error)));
  });
  if (!r || snapshot !== sources || !sources.length) return;
  ready = true;
  thematicGeneration = r.id;
  refreshThematicMentions();
  lastPhases = (walkMs ? `обход папки ${fmtMs(walkMs)}, ` : '') + `открытие словарей/кэшей ${fmtMs(r.phases.readers)}, ` + (r.phases.merged !== undefined
    ? `готовый общий индекс из кэша ${fmtMs(r.phases.merged)}`
    : `нормализация ключей ${fmtMs(r.phases.keys)}, сортировка ${fmtMs(r.phases.sort)} (индекс собран заново и сохранён)`);
  recordLoad(r.ms, r.total);
  if(mobileLoadAttempt && label.startsWith('☁ ')){
    const {link,ids}=mobileLoadAttempt;
    const counts=parseCounts(store.get(mobileCountsKey(link)));
    status.forEach((st,i)=>{if(st.s==='ready'&&st.count>0)counts[sources[i].id]={signature:countSignature(sources[i]),count:st.count};});
    store.set(mobileCountsKey(link),JSON.stringify(counts));
    const good=status.every(st=>st.s==='ready')&&r.total>0;
    if(good){store.set(mobileGoodKey(link),JSON.stringify(ids));store.set(mobilePendingKey(link),'');}
    mobileLoadAttempt=undefined;
  }
  mobileSwitch.hidden=!(activeCloudLink && mobileSelection && sources.length);
  finishCatalogue(r.total, r.ms);
}

function finishCatalogue(total: number, ms?: number) {
  assign(lay, sources.map((s, i) => {
    return { id: s.id, lang: sourceMeta(i).value.from };
  }));
  if (lay.scope === FAV_SCOPE ? !favCount() : lay.scope.startsWith('lib:') ? !collection(lay.scope) : lay.scope && !lay.groups.some((g) => g.id === lay.scope)) lay.scope = '';
  if (!privateMode) saveLayout(lay);
  const n = status.filter((s) => s.s === 'ready').length;
  $('#status').textContent = `${tr('Готово: ')}${n}${tr(' из ')}${sources.length}${tr(' словарей, ')}${total.toLocaleString('ru')}${tr(' заголовков')}${ms === undefined ? '' : ', '+(ms / 1000).toFixed(1)+tr(' с')}.`;
  q.disabled = false;
  q.placeholder = tr('Слово…');
  if (!touchUI&&!platinumPreview) q.focus(); // Platinum navigation never opens the keyboard automatically
  welcome();
  renderDicts();
  renderScope();
  window.dispatchEvent(new Event('library-source-changed'));
}

/** Словари, в которых есть статья для показанного слова (подсвечиваются в списке). */
function workerFailed(error:Error) {
  ready=false; thematicGeneration=undefined; articleSeq++;
  streams.clear(); ftId=0; stopSound();
  out.replaceChildren(); res.reset();
  q.disabled=true; q.placeholder=tr('Словари недоступны'); dismissSuggestions();
  const message=document.createElement('p'); message.setAttribute('role','alert');
  message.textContent=(privateMode ? tr('Ошибка каталога: ') : tr('Ошибка словарного worker: '))+error.message;
  const retry=document.createElement('button'); retry.className='btn'; retry.id='worker-retry'; retry.textContent=tr('Повторить загрузку словарей');
  retry.onclick=()=>{if(privateMode)void start();else if(mobileCloud()&&lastLabel.startsWith('☁ '))void openCachedCloud(store.get(CLOUD_KEY));else void ingest(lastEntries,lastLabel);};
  out.append(message,retry); $('#status').textContent=tr('Ошибка словарей. Можно повторить загрузку.');
}

const have = new Set<number>();

function dictRow(i: number): string {
  const s = sources[i], st = status[i];
  let sub = `${FMT[s.format] ?? s.format}${s.folder ? ' · ' + esc(s.folder) : ''}`;
  let bar = '', cls = '';
  if (st.s === 'indexing') bar = `<div class="bar"><i style="width:${Math.round((st.done / Math.max(1, st.total)) * 100)}%"></i></div>`;
  if (st.s === 'queued') sub = tr('в очереди');
  if (st.s === 'indexing') sub = tr('индексация…');
  if (st.s === 'ready') sub = `${st.count.toLocaleString('ru')}${tr(' слов · ')}${FMT[s.format]}${st.fromCache ? tr(' · из кэша') : ''}`;
  if (st.s === 'skipped') { sub = esc(st.reason); cls = ' skip'; }
  if (st.s === 'error') { sub = `<span class="err">${esc(st.reason)}</span>`; cls = ' skip'; }
  if (roleOf(s.id,origName(i))!=='dictionary') sub += ' · '+tr(roleLabels[roleOf(s.id,origName(i))]);
  const language = sourceLanguage(i);
  const has = have.has(i) ? ' has' : '';
  const tip = have.size ? (have.has(i) ? tr('Перейти к статье в этом словаре') : tr('В этом словаре нет статьи для текущего слова')) : tr('Перетащите, чтобы переставить');
  return `<div class="dict${enabled[i] && !cls ? '' : ' off'}${cls}${has}" draggable="${editingId === s.id ? 'false' : 'true'}" data-id="${esc(s.id)}" data-i="${i}" data-ready="${st.s==='ready'}" title="${tip}">${platinumPreview?pdIcon(i):`<span class="dot" style="background:${color(i)}"></span>`}<span class="nm">${editingId === s.id ? `<input class="rename" value="${esc(editValue)}" maxlength="80" spellcheck="false" aria-label="${tr('Название словаря')}">` : esc(dictName(i))}<small><span class="dict-language">${esc(language)}</span>${sub}</small>${bar}</span><button type="button" class="star${fav.has(s.id) ? ' on' : ''}" data-star="${i}" title="${fav.has(s.id) ? tr('Убрать из избранного') : tr('В избранное')}" aria-label="${tr('Избранное')}" aria-pressed="${fav.has(s.id)}">${fav.has(s.id) ? '★' : '☆'}</button><button type="button" class="pen" data-ui-icon="edit" data-pen="${i}" title="${tr('Переименовать')}" aria-label="${tr('Переименовать словарь')}">✎</button><label class="sw" title="${tr('Включить или выключить словарь')}"><input type="checkbox" aria-label="${tr('Включить словарь: ')}${esc(dictName(i))}" data-i="${i}" ${enabled[i] ? 'checked' : ''}><span></span></label></div>`;
}

function renderDicts() {
  renderScopeSummary();
  const idx = new Map(sources.map((s, i) => [s.id, i]));
  const favMode = lay.scope === FAV_SCOPE;
  let html = folderName ? `<div class="folder-name" data-ui-icon="folder">${esc(folderName)}</div>` : '';
  if (sources.length) html += `<button type="button" class="chip favmode${favMode ? ' on' : ''}" id="favmode" title="${favCount() ? tr('Показывать и искать только в избранных словарях') : tr('Отметьте словари звёздочкой ☆')}">${tr('★ Только избранные ')}<span class="tag">${favCount()}</span></button>`;
  const placed = new Set<number>();
  for (const g of lay.groups) {
    const members = (rankOn?lay.order.filter((id) => lay.of[id] === g.id && idx.has(id)):academicIds(lay.order.filter((id) => lay.of[id] === g.id && idx.has(id)),idx,g.id)).map((id) => idx.get(id)!).filter((i) => !favMode || fav.has(sources[i].id));
    if (!members.length && (g.id.startsWith('auto:') || favMode)) continue;
    members.forEach((i) => placed.add(i));
    const on = members.filter((i) => enabled[i]).length;
    html += `<div class="ghead" draggable="true" data-g="${g.id}"><span class="caret">${g.collapsed ? '▸' : '▾'}</span><span class="gname" title="${tr('Двойной щелчок — переименовать, перетащите — переставить группу')}">${esc(groupLabel(g))}</span><span class="gmv"><button type="button" data-gmove="-1" title="${tr('Группа выше')}" aria-label="${tr('Группа выше')}">▲</button><button type="button" data-gmove="1" title="${tr('Группа ниже')}" aria-label="${tr('Группа ниже')}">▼</button></span><span class="tag">${on}/${members.length}</span>${members.length ? '' : `<button class="gx" data-del="${g.id}" title="${tr('Удалить пустую группу')}">✕</button>`}</div>`;
    if (!g.collapsed) html += members.map(dictRow).join('');
  }
  html += sources.map((_, i) => i).filter((i) => !placed.has(i) && (!favMode || fav.has(sources[i].id))).map(dictRow).join(''); // пока группы не назначены
  if (sources.length && lay.groups.length && !favMode) html += '<button class="chip addgrp" id="addgrp">'+tr('＋ Группа')+'</button>';
  const el = $('#dictlist');
  el.innerHTML = html;
  if (have.size) el.setAttribute('data-art', ''); else el.removeAttribute('data-art');
  refreshHome();
}

function renderScopeSummary(){
  const group=lay.scope===FAV_SCOPE?tr('Избранные'):lay.scope.startsWith('lib:')?collection(lay.scope)?.name:lay.groups.find(g=>g.id===lay.scope);
  const label=(typeof group==='object'?groupLabel(group):group)||tr('Все включённые');
  const count=mask().filter((on,i)=>on&&status[i]?.s==='ready').length;
  const data=$('#scope').dataset;
  data.pdScopeLabel=label;data.pdScopeCount=String(count);
  data.pdReadyCount=String(status.filter(s=>s.s==='ready').length);
  data.pdScopeActive=String(!!lay.scope);
  data.pdCustomScope=String(Boolean(group)&&lay.scope!==FAV_SCOPE);
}
function renderScope() {
  renderScopeSummary();
  const el = $('#scope');
  const have = lay.groups.filter((g) => Object.entries(lay.of).some(([id, gid]) => gid === g.id && sources.some((s) => s.id === id)));
  const favs = favCount() ? [{ id: FAV_SCOPE, name: tr('★ Избранные') }] : [];
  const saved=collections().map(c=>({id:c.id,name:c.name}));
  if (!lay.scope && have.length < 2 && !favs.length&&!saved.length) { el.innerHTML = ''; return; }
  el.innerHTML = '<span class="scope-label">'+tr('Искать в:')+'</span>' + [{ id: '', name: tr('Всех') }, ...favs, ...have.map(g=>({...g,name:groupLabel(g)})),...saved].map((g) => `<button class="${lay.scope === g.id ? 'on' : ''}" data-scope="${g.id}" aria-pressed="${lay.scope===g.id}"><span class="${g.id&&g.id!==FAV_SCOPE?'pd-value':''}">${esc(g.name)}</span></button>`).join('');
}

/* ---------- поиск и подсказки ---------- */
const q = $<HTMLInputElement>('#q'), sug = $('#sug'), out = $('#out');
const readerResult = $('#reader-lookup');
let readerSeq = 0, readerWord = '';
let readerWordLanguage:ReaderLanguage='none';
function resetReaderLookup() {
  readerSeq++;
  readerWord = '';
  readerWordLanguage='none';
  readerResult.hidden = true;
  readerResult.querySelector('p')!.textContent = '';
  readerResult.querySelector('div')!.replaceChildren();
  out.hidden = false;
}
const touchUI = matchMedia('(hover: none) and (pointer: coarse)').matches; // телефон или планшет без мыши
let qSeq = 0;
let recent: string[] = setting('recent',strings,[]);

const suggestions=searchSuggestions(q,sug,dictName,color,hit=>{
  publicTelemetry.record('search_submitted');
  void show(hit.h,q.value.trim());
});
function dismissSuggestions(){
  qSeq++; // Discard pending worker replies as well as the visible choices.
  suggestions.close();
}
let pending: Promise<void> = Promise.resolve(); // последний запущенный поиск; Enter ждёт его
function renderSug(keepArticle=false): Promise<void> {
  pending = doSug(keepArticle).catch(()=>{});
  return pending;
}
let sugExact = false; // последний поиск нашёл слово как есть (а не «возможно, вы имели в виду»)
async function doSug(keepArticle:boolean) {
  const mine = ++qSeq;
  if(!keepArticle)articleSeq++; // новый ввод отменяет ещё не отрисованную статью
  stopAnchor();
  sugExact = false;
  const v=q.value.trim();
  suggestions.close();
  if(textMode||!v||!ready)return;
  const r = await call<Extract<Res, { t: 'search' }>>({ t: 'search', q: v, enabled: mask() }).catch(error => {
    if(privateMode&&mine===qSeq)suggestions.render([],v,tr('Ошибка поиска: ')+String(error));
    throw error;
  });
  if (mine !== qSeq) return;
  publicTelemetry.record('search_completed');
  if (!r.items.length) {
    suggestions.render([],v,noSearchDictionaries()?tr('Для поиска не выбрано ни одного словаря.'):tr('Ничего не найдено. Попробуйте без апострофа или дефиса.'));
    return;
  }
  sugExact = !r.fuzzy || r.items.some(i=>i.k===key(v));
  suggestions.render(r.items,v,sugExact?'':tr('Возможно, вы имели в виду:'));
}

/* ---------- статья ---------- */
const isDark = () => document.documentElement.dataset.theme === 'dark';
/** Цвета статей без собственного CSS подстраиваются под тему (внутри Shadow DOM карточек). */
function adaptAll() {
  out.querySelectorAll<HTMLElement>('.card .body').forEach((host) => {
    if(host.classList.contains('grimm-native')) { host.dataset.grimmTheme=isDark()?'dark':'light'; return; }
    if(host.classList.contains('oed-native')) { host.dataset.oedTheme=isDark()?'dark':'light'; return; }
    if(host.classList.contains('cle-native')) { host.dataset.cleTheme=isDark()?'dark':'light'; return; }
    const art = host.shadowRoot?.querySelector<HTMLElement>('.art');
    if (art) adaptArticleColors(art, isDark());
  });
}

let shownWord = '';
let shownFromReader: {exact?: boolean;localReader?:boolean} | undefined;
let morphologyQuery = '';
let articleSeq = 0;
let stopAnchor = () => {};
let clickedCard: HTMLElement | null = null;
const articleLine = () => Math.max(0, document.querySelector('.search')!.getBoundingClientRect().bottom) + 18;
const sourceOf = (card?: HTMLElement) => sources[+(card?.querySelector<HTMLElement>('.body')?.dataset.dict ?? -1)]?.id;
function viewedSource(): string | undefined {
  const line = articleLine();
  const visible = (card: HTMLElement) => {
    const r = card.getBoundingClientRect();
    return card.isConnected && r.bottom > line && r.top < innerHeight;
  };
  if (clickedCard && visible(clickedCard)) return sourceOf(clickedCard);
  const cards = [...out.querySelectorAll<HTMLElement>('.card')];
  return sourceOf(cards.find(card => {
    const r = card.getBoundingClientRect();
    return r.top <= line && r.bottom > line;
  }) ?? cards.find(visible));
}
function anchorArticle(source: string | undefined) {
  stopAnchor();
  const card = [...out.querySelectorAll<HTMLElement>('.card')].find(card => sourceOf(card) === source);
  if (!source || !card) { window.scrollTo({ top: 0 }); return; }
  card.classList.remove('closed');
  const align = () => window.scrollBy({ top: card.getBoundingClientRect().top - articleLine() });
  align();
  // Ресурсы и шрифты словарей могут изменить высоту предыдущих карточек.
  const observer = new ResizeObserver(align);
  out.querySelectorAll('.card').forEach(el => observer.observe(el));
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
  const stop = () => {
    observer.disconnect();
    clearTimeout(timer);
    events.forEach(event => document.removeEventListener(event, stop, true));
    stopAnchor = () => {};
  };
  const timer = window.setTimeout(stop, 5000);
  events.forEach(event => document.addEventListener(event, stop, { capture: true, passive: true }));
  stopAnchor = stop;
}
async function show(h: string, original = h, source?: string, lookup?: {exact?: boolean; parts?: ArticlePart[]; current?:()=>boolean;localReader?:boolean;scoped?:boolean}, keepInput=false,trackView=true) {
  const mine = ++articleSeq;
  resetReaderLookup();
  stopAnchor();
  // An autocomplete prefix is not a word to analyse. Keep real inflections
  // selected in a text when we open their dictionary lemma.
  morphologyQuery = !lookup&&h.length>original.length&&key(h).startsWith(key(original))?h:original;
  frenchProfile.follow(morphologyQuery);
  shownWord = h;
  shownFromReader = lookup && {exact:lookup.exact,localReader:lookup.localReader};
  cancelFt();
  clearHighlights();
  const scoped=!lookup||!!lookup.scoped;
  const emptyScope=scoped&&noSearchDictionaries();
  if(!keepInput&&!emptyScope)q.value = ''; // слово найдено — строка поиска готова к следующему вводу (само слово видно в заголовке статьи)
  dismissSuggestions();
  if(emptyScope){
    if(have.size){have.clear();renderDicts();}
    out.innerHTML='<div class="result"><h1>'+esc(h)+'</h1><p class="sub">'+tr('Для поиска не выбрано ни одного словаря.')+'</p></div>';
    if(lay.scope)offerScopeReset();
    if(sources.some((s,i)=>status[i]?.s==='ready'&&roleOf(s.id,origName(i))!=='thesaurus')){
      const enable=document.createElement('button');enable.id='enable-search';enable.className='btn';
      enable.textContent=tr('Включить все словари');
      enable.onclick=()=>{
        const word=q.value.trim()||h;
        if(lay.scope){lay.scope='';saveLayout(lay);renderScope();}
        const changed=setDictionariesEnabled(true);
        if(!changed||word!==h)void show(word,word,undefined,undefined,true);
      };
      out.firstElementChild!.append(enable);
    }
    return;
  }
  if(!lookup?.localReader){
    recent = [h, ...recent.filter((x) => x !== h)].slice(0, 8);
    store.set('recent', JSON.stringify(recent));
    renderRecent();
  }
  // Do not leave the home screen (or an unrelated old article) in place while opening.
  out.innerHTML = '<div class="empty pd-ui-label article-loading" role="status">'+tr('Открываю «')+'<span class="pd-value">'+esc(h)+'</span>»…</div>';
  let parts: ArticlePart[] = [];
  try { parts = lookup?.parts ?? await article(h, scoped ? mask() : normalMask(), lookup?.exact); }
  catch (e) { if (mine === articleSeq) out.innerHTML = `<div class="empty">${tr('Не удалось прочитать статью: ')}${esc(String(e))}</div>`; return; }
  if (mine !== articleSeq) return;
  usedInView.clear();
  const pos = new Map(displayOrder().map((d, n) => [d, n]));
  parts.sort((a, b) => pos.get(a.dict)! - pos.get(b.dict)!);

  // у каждой статьи — своя таблица стилей словаря (из MDD, ZIP, Slob или файла рядом)
  const sourceSnapshot=sources, resourceGeneration=ingestGeneration, resources=res;
  const built = await Promise.all(parts.map(async (p) => {
    const css: string[] = [];
    const seen = new Set<string>();
    const bodies: string[] = [];const refs:{heading:string;entryId?:number;failed?:boolean}[]=[];
    let oed=false;
    const grimm=sourceSnapshot[p.dict].format==='gls'&&isGrimm2(sourceSnapshot[p.dict].main.name);
    const gdos=isGdosName(sourceSnapshot[p.dict].main.name);
    for (const x of p.entries) {
      if (mine!==articleSeq || resourceGeneration!==ingestGeneration) return null;
      let pr:ReturnType<typeof prepare>;
      try {pr=prepare(lexBefore(sourceSnapshot[p.dict].main.name,x.html),false,privateMode);}
      catch(error){
        console.warn('Dictionary entry preparation failed',sourceSnapshot[p.dict]?.id,error);
        refs.push({heading:x.h,failed:true});bodies.push('<div class="entry article-error">'+tr('Не удалось безопасно отобразить эту статью.')+'</div>');
        continue;
      }
      const nativeOed=isOed2Article(sourceSnapshot[p.dict].main.name,pr.links,pr.body);
      oed ||= nativeOed;
      for (const href of pr.links) if (!(nativeOed&&isOed2Sheet(href))&&!seen.has(href)) { seen.add(href); const c = await resources.stylesheet(p.dict, href); if (mine!==articleSeq || resourceGeneration!==ingestGeneration) return null; if (c) css.push(c); }
      for (const st of pr.styles) { const c = await resources.inline(p.dict, st); if (mine!==articleSeq || resourceGeneration!==ingestGeneration) return null; if (c) css.push(c); }
      refs.push({heading:x.h,entryId:x.entryId});bodies.push(`<div class="entry">${grimm?grimmArticle(pr.body):privateMode?pr.body:isGrandRobert(sourceSnapshot[p.dict].main.name)?linkTableaux(pr.body):lexAfter(sourceSnapshot[p.dict].main.name,pr.body,x.h,!!sourceSnapshot[p.dict].aux['abbr'])}</div>`);
    }
    if(privateMode&&oed){
      const original=await resources.inline(p.dict,
        '@font-face{font-family:"Slovar OED Georgia";src:url("images/georgia.ttf") format("truetype")}'+
        '@font-face{font-family:"Slovar OED Times";src:url("images/times.ttf") format("truetype")}'+
        '@font-face{font-family:"Charis SIL";src:url("images/charissil-r.ttf") format("truetype")}'+
        '@font-face{font-family:"OALECD8";src:url("images/oalecd8.ttf") format("truetype")}'+
        '.art.oed-native:not(.oed-unified){font-family:"Slovar OED Georgia","Slovar OED Times",Georgia,serif}');
      if(original)css.push(original);
    }
    if (mine!==articleSeq || resourceGeneration!==ingestGeneration) return null;
    let cle = isRobertCle(sourceSnapshot[p.dict].main.name) && (privateMode || css.length > 0) && bodies.some(body=>/class=["'][^"']*\brobert\b/.test(body));
    try{
      if(cle) css.forEach((c,i)=>css[i]=cleThemeCss(c));
    }catch(error){
      console.warn('Dictionary appearance fallback',sourceSnapshot[p.dict].id,error);
      css.length=0;cle=false;
    }
    return { dict: p.dict, css, styled: css.length > 0||cle||oed||grimm, cle, oed, grimm, gdos, html: bodies.join(''),refs };
  })).then(items=>items.filter((p):p is NonNullable<typeof p>=>p!==null));
  if (mine !== articleSeq || resourceGeneration!==ingestGeneration || lookup?.current?.()===false) return;
  clickedCard = null;

  const cards = built.map((p) => `<section class="card"><header>${platinumPreview?pdIcon(p.dict):`<span class="dot" style="background:${color(p.dict)}"></span>`}<b>${esc(dictName(p.dict))}</b><small>${esc(sources[p.dict].folder)}</small><svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></header><div class="body" data-dict="${p.dict}"></div></section>`).join('');
  out.innerHTML = `<div class="result"><h1>${esc(h)}</h1><p class="sub">${parts.length ? `${tr('Найдено в словарях: ')}${parts.length}` : tr('В выбранных словарях такого слова нет.')}</p>${cards}</div>`;
  if(!parts.length&&scoped&&lay.scope)offerScopeReset();
  if(platinumPreview)attachArticleActions(out.querySelector<HTMLElement>('.result h1')!);
  out.querySelectorAll<HTMLElement>('.card .body').forEach((host, i) => {
    const p = built[i];
    const root = host.attachShadow({ mode: 'open' });
    if(p.cle)host.dataset.cleTheme=isDark()?'dark':'light';
    if(p.oed)host.dataset.oedTheme=isDark()?'dark':'light';
    if(p.grimm)host.dataset.grimmTheme=isDark()?'dark':'light';
    appendStyles(root,[ART_CSS,...p.css,...(p.cle?[CLE_CSS]:[]),...(p.oed?[OED_CSS]:[]),...(p.grimm?[GRIMM_CSS]:[]),...(p.gdos?[GDOS_CSS]:[])]);
    const art=document.createElement('div'); art.className=`art${p.styled?' dict':''}${p.cle?' cle-native':''}${p.oed?' oed-native':''}${p.grimm?' grimm-native':''}`;
    art.innerHTML=p.html;
    if(p.gdos){art.classList.add('gdos-native');formatGdos(art);}
    if(p.oed){const b=document.createElement('button');b.className='historical-open';b.textContent='OED Historical Explorer';b.onclick=()=>openHistorical(art);root.append(b);}
    if(isTlf(sourceSnapshot[p.dict].main.name))formatTlf(art);
    const appearance=configureArticlePresentation(art,sourceSnapshot[p.dict].main.name,{
      sourceId:sourceSnapshot[p.dict].id, sourceTitle:origName(p.dict), headings:p.refs.map(ref=>ref.heading),
      sourceStyles:Array.from(root.querySelectorAll('style')).slice(1,p.css.length+1), unifiedFont:uniFont, unifiedColor:uniColor,
    });
    if(appearance){appendStyles(root,[ARTICLE_PRESENTATION_CSS]);root.append(appearance);}
    root.append(art);
    const continuation=parts.find(part=>part.dict===p.dict)?.more;
    if(continuation&&!privateMode){
      const more=document.createElement('button');more.type='button';more.className='article-more';
      more.textContent=tr('Показать ещё статьи')+' · '+continuation.loaded+'/'+continuation.total;
      more.onclick=async()=>{more.disabled=true;try{
        const updated=await article(h,sourceSnapshot.map((_,di)=>di===p.dict),lookup?.exact,continuation.loaded+8);
        if(mine!==articleSeq||resourceGeneration!==ingestGeneration||!host.isConnected)return;
        if(!updated.length)throw Error('Article unavailable');
        await show(h,original,sourceSnapshot[p.dict].id,{...lookup,parts:parts.map(part=>part.dict===p.dict?updated[0]:part)},true);
      }catch(e){if(host.isConnected){more.disabled=false;more.textContent=tr('Не удалось прочитать статью: ')+String(e);}}};
      root.append(more);
    }
    if(platinumPreview&&flashcards){const entries=Array.from(art.children).filter((n):n is HTMLElement=>n instanceof HTMLElement&&n.classList.contains('entry'));if(entries.length===p.refs.length)flashcards.attach(host,entries.flatMap((node,j)=>p.refs[j].failed?[]:[{node,ref:{sourceId:sourceSnapshot[p.dict].id,sourceName:dictName(p.dict),heading:p.refs[j].heading,...(p.refs[j].entryId===undefined?{}:{entryId:p.refs[j].entryId})}}]));}
    host.classList.toggle('cle-native',p.cle);
    host.classList.toggle('oed-native',p.oed);
    host.classList.toggle('grimm-native',p.grimm);
    host.classList.toggle('styled', p.styled);
    root.querySelectorAll<HTMLImageElement>('img[data-res]').forEach(async (img) => {
      img.addEventListener('load', () => { if ((img.naturalWidth <= 48 && img.naturalHeight <= 48) || (img.naturalHeight <= 24 && img.naturalWidth <= 160)) img.classList.add('glyph'); }); // значки транскрипции
      const u = await resources.url(p.dict, img.dataset.res!);
      if (resourceGeneration!==ingestGeneration || mine!==articleSeq || !host.isConnected) return;
      if (u) img.src = u; else img.style.display = 'none';
    });
  });
  adaptAll();
  have.clear();
  built.forEach((p) => have.add(p.dict));
  renderDicts();
  anchorArticle(source);
  if(trackView&&built.length)publicTelemetry.record('article_view');
}

async function openLex(di:number,kind:string,key:string){
  const generation=thematicGeneration,source=sources[di],request=articleSeq;if(generation===undefined||!source)return;
  const current=()=>generation===thematicGeneration&&request===articleSeq&&sources[di]===source;
  async function exact(h:string,entry?:number,anchor?:string){
    if(!current()||(dlg&&!dlg.open))return;
    const parts=entry===undefined?await article(h,sources.map((_,i)=>i===di),true):(await call<Extract<Res,{t:'source-entry'}>>({t:'source-entry',generation:generation!,sourceId:source.id,entry})).parts;
    if(!current()||(dlg&&!dlg.open)||!parts.some(p=>p.entries.some(e=>e.h===h)))return;
    dlg?.close();await show(h,h,undefined,{parts,exact:true,current:()=>generation===thematicGeneration});
    if(anchor&&generation===thematicGeneration){
      const target=out.querySelector<HTMLElement>('.body[data-dict="'+di+'"]')?.shadowRoot?.getElementById(anchor);
      if(target)window.scrollBy({top:target.getBoundingClientRect().top-articleLine()});
    }
  }
  let dlg:HTMLDialogElement|undefined;
  try{
    if(kind==='dwds'){openCorpus(key,w=>article(w,sources.map((_,i)=>i===di),true),current);return;}
    if(kind==='bbi-help'||kind==='rey-link'){await exact(key);return;}
    if(kind==='collins-link'){
      const parts=await article(key,sources.map((_,i)=>i===di),true);if(!current())return;
      const matches=parts.flatMap(p=>p.entries).filter(x=>x.h===key);
      if(matches.length){await show(key,key,undefined,{parts:parts.map(p=>({...p,entries:p.entries.filter(e=>e.h===key)})).filter(p=>p.entries.length),exact:true,current:()=>generation===thematicGeneration});return;}
      // An absent or differently spelled target remains an unresolved source link.
    }
    dlg=document.createElement('dialog');dlg.className='lex-dialog';dlg.setAttribute('aria-label',kind==='bbi'?'BBI Verb Patterns':kind==='rey'?'Histoire des mots':kind==='legend'?tr('Сокращения'):kind==='oxford'?'Oxford Collocations':kind==='collins-link'?'Collins':'Longman Activator');
    const close=document.createElement('button');close.type='button';close.className='chip';close.textContent=tr('Закрыть');close.onclick=()=>dlg?.close();
    const status=document.createElement('p');status.setAttribute('role','status');status.textContent=tr('Строю локальный индекс…');
    dlg.append(close,status);document.body.append(dlg);dlg.addEventListener('close',()=>dlg?.remove(),{once:true});dlg.showModal();
    if(kind==='collins-link'){status.textContent=tr('Нет точного заголовка Collins: ')+key;return;}
    if(kind==='oxford'&&key==='oxford-home'){
      const title=document.createElement('h2');title.textContent='Oxford Collocations';dlg.insertBefore(title,status);status.textContent=tr('Введите точный размеченный коллокат.');
      const input=document.createElement('input');input.setAttribute('aria-label',tr('Коллокат'));input.placeholder=tr('Например, profound');
      const go=document.createElement('button');go.type='button';go.className='btn';go.textContent=tr('Найти');const run=()=>{const word=input.value.trim();if(word){dlg?.close();void openLex(di,'oxford',word);}};go.onclick=run;input.onkeydown=e=>{if(e.key==='Enter')run();};dlg.append(input,go);return;
    }
    const result=(await call<Extract<Res,{t:'lex-index'}>>({t:'lex-index',generation,sourceId:source.id,key})).result;
    if(!current()||!dlg.open){dlg.close();return;}
    if(kind==='activator'&&result.target){await exact(result.target.h,result.target.entry,key);return;}
    const heading=document.createElement('h2');heading.textContent=kind==='bbi'?'BBI · '+key:kind==='rey'||kind==='legend'||kind==='oxford'?result.title:tr('Longman · обратные отсылки');
    dlg.insertBefore(heading,status);
    if(result.options){const options=document.createElement('div');options.className='lex-results';for(const item of result.options){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=item.label;b.onclick=()=>{dlg?.close();void openLex(di,kind,item.key);};options.append(b);}dlg.append(options);}
    if(result.target&&kind==='rey'){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=tr('Оригинальная статья');b.onclick=()=>void exact(result.target!.h,result.target!.entry);dlg.append(b);}
    if(result.rows){
      const filter=document.createElement('input');filter.type='search';filter.placeholder=tr('Поиск по тексту…');filter.setAttribute('aria-label',tr('Поиск по справочнику'));
      const note=document.createElement('p');note.className='sub';note.textContent=kind==='legend'?tr('Справочник именно этого издания. Точное совпадение пометы имеет приоритет; остальные результаты — текстовый поиск.'):tr('Оригинальные строки справочного аппарата. Хронология сопоставляет датировки и тексты-свидетельства, а не утверждает дату первого употребления.');dlg.append(note);
      const list=document.createElement('div');list.className='lex-text-results';const more=document.createElement('button');more.type='button';more.textContent=tr('Ещё');more.className='chip';let limit=100;
      const normalize=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
      const render=()=>{const raw=filter.value.trim(),q=normalize(raw),exactRows=kind==='legend'?result.rows!.filter(r=>r.label===raw):[];const items=exactRows.length?exactRows:result.rows!.filter(r=>!q||normalize(r.label+' '+r.text).includes(q));list.replaceChildren();for(const r of items.slice(0,limit)){const p=document.createElement('p');if(r.label){const b=document.createElement('b');b.textContent=r.label+' — ';p.append(b);}p.append(document.createTextNode(r.text));list.append(p);}status.textContent=items.length+tr(' из ')+result.rows!.length+tr(' строк источника')+(result.failed?tr(' · не прочитано: ')+result.failed:'');more.hidden=items.length<=limit;};
      if(kind==='legend')filter.value=key.slice(7);
      filter.oninput=()=>{limit=100;render();};more.onclick=()=>{limit+=100;render();};dlg.append(filter,list,more);render();return;
    }
    if(result.definition){const p=document.createElement('p');p.textContent=result.definition;dlg.append(p);}
    status.textContent=(result.ambiguous?tr('Неоднозначный якорь. '):'')+result.hits.length+tr(' записей с исходной отсылкой')+(result.failed?tr(' · не прочитано: ')+result.failed:'');
    if(kind==='activator'&&!result.target)status.textContent=tr('Цель не определена однозначно. ')+status.textContent;
    const filter=document.createElement('input');filter.type='search';filter.placeholder=tr('Фильтр заголовков…');filter.setAttribute('aria-label',tr('Фильтр заголовков'));const list=document.createElement('div');list.className='lex-results';
    const more=document.createElement('button');more.type='button';more.textContent=tr('Ещё');more.className='chip';let limit=100;
    const render=()=>{const q=filter.value.toLowerCase(),items=result.hits.filter(h=>h.h.toLowerCase().includes(q));list.replaceChildren();for(const hit of items.slice(0,limit)){const b=document.createElement('button');b.type='button';b.className='chip';b.textContent=hit.h;b.onclick=()=>{if(kind==='rey'&&key==='rey-home'){dlg?.close();void openLex(di,kind,hit.h);}else void exact(hit.h,hit.entry).catch(e=>status.textContent=String(e));};list.append(b);}more.hidden=items.length<=limit;};
    filter.oninput=()=>{limit=100;render();};more.onclick=()=>{limit+=100;render();};dlg.append(filter,list,more);render();
  }catch(e){if(dlg?.open){const status=dlg.querySelector('[role=status]');if(status)status.textContent=String(e);}else console.warn('Lexical navigation',e);}
}
async function article(h: string, enabled: boolean[], exact?: boolean,limit?:number) {
  return (await call<Extract<Res, {t: 'article'}>>({t:'article', h, enabled, exact,limit})).parts;
}

async function lookupThesauri(word: string,language?:string): Promise<LocalThesaurusResult> {
  const available=thesaurusMask().map((on,i)=>{
    const needsIndex = !privateMode && status[i]?.s==='ready' && isThematicSource(sources[i])
      && thematicStyle(sources[i].id)==='dornseiff' && sources[i].format==='dsl';
    return on && !needsIndex && (!language || ['other',language].includes(sourceMeta(i).value.from));
  });
  const count=available.filter(Boolean).length;
  if(!ready)return {count,articles:[],unavailable:true};
  if(!count)return {count,articles:[]};
  const snapshot=sources;
  const found=await article(word,available,true);
  if(snapshot!==sources)return {count,articles:[],unavailable:true};
  return {count,articles:found.flatMap(part=>part.entries.map(entry=>{
    const style=thesaurusStyle(snapshot[part.dict].id);
    const english=englishLocalStyle(snapshot[part.dict].id);
    return {source:dictName(part.dict),heading:entry.h,text:articleText(entry.html),
      groups:english&&(english==='mw-synonyms'||english==='activator')?structureEnglishLocal(entry.html,english):style?structureThesaurus(entry.html,style):undefined,thematic:isThematicSource(snapshot[part.dict])};
  }))};
}
// Usage routing is separate from thesaurus roles. Respect source enablement,
 // explicit language/type metadata and exact source identity; no global group changes.
async function lookupEnglishUsage(word:string,kind:'usage'|'activator'='usage'):Promise<LocalThesaurusResult>{
 const snapshot=sources,generation=ingestGeneration;
 const available=enabled.map((on,i)=>{
  if(!on||status[i]?.s!=='ready')return false;
  const meta=sourceMeta(i),known=englishUsageStyle(snapshot[i].id);
  if(kind==='activator')return englishLocalStyle(snapshot[i].id)==='activator'&&meta.value.from==='en'&&roleOf(snapshot[i].id,origName(i))!=='dictionary';
  return meta.value.type==='usage'&&(meta.value.from==='en'||(known&&!meta.manual&&meta.value.from==='other'))&&(known||meta.manual)&&roleOf(snapshot[i].id,origName(i))!=='thesaurus';
 });
 const count=available.filter(Boolean).length;
 if(!ready)return {count,articles:[],unavailable:true};
 if(!count)return {count,articles:[]};
 const found=await article(word,available,true);
 if(snapshot!==sources||generation!==ingestGeneration)return {count,articles:[],unavailable:true};
 return {count,articles:found.flatMap(part=>part.entries.map(entry=>{
  const style=englishLocalStyle(snapshot[part.dict].id);
  return {source:dictName(part.dict),heading:entry.h,text:articleText(entry.html),groups:style&&(kind==='activator'||englishUsageStyle(snapshot[part.dict].id))?structureEnglishLocal(entry.html,style):undefined};
 }))};
}
function thematicSources(language?:string,scope?:ThematicScope) {
  if (privateMode || thematicGeneration === undefined) return [];
  const mask = thesaurusMask();
  return sources.filter((source, i) => mask[i] && status[i]?.s === 'ready' && isThematicSource(source) && (!scope||(thematicStyle(source.id)==='dornseiff')===(scope==='dornseiff')) && (!language||['other',language].includes(sourceMeta(i).value.from)));
}
const thematicName = (source: Source) => names[source.id] || folderNames.get(nameKey(source.id)) || source.main.name;
const thematicLookup: ThematicLookup = {
  available: (language,scope) => thematicSources(language,scope).length > 0,
  async search(q,language,scope) {
    const generation = thematicGeneration;
    const sourceIds = thematicSources(language,scope).map(source => source.id);
    if (generation === undefined || !sourceIds.length) return [];
    const response = await call<Extract<Res, { t: 'thematic-search' }>>({ t: 'thematic-search', generation, q, sourceIds });
    if (generation !== thematicGeneration) return [];
    const active = new Map(thematicSources(language,scope).map(source => [source.id, source]));
    return response.hits.flatMap(hit => {
      const source = active.get(hit.sourceId);
      return source ? [{ ...hit, source: thematicName(source) }] : [];
    });
  },
  async open({ generation, sourceId, entry },language) {
    const available = () => generation === thematicGeneration && thematicSources(language).find(source => source.id === sourceId);
    if (!available()) return null;
    const response = await call<Extract<Res, { t: 'thematic-article' }>>({ t: 'thematic-article', generation, sourceId, entry });
    const source = available();
    return source && response.article ? { ...response.article, source: thematicName(source) } : null;
  },
};
async function lookupFromReader(word: string, language:ReaderLanguage) {
  if(privateReader&&(!word.trim()||word.length>256))return;
  const id = ++readerSeq;
  articleSeq++;
  stopAnchor();
  cancelFt();
  dismissSuggestions();
  readerWord = word;
  readerWordLanguage=language;
  const message = readerResult.querySelector('p')!;
  const choices = readerResult.querySelector('div')!;
  choices.replaceChildren();
  readerResult.hidden = false;
  out.hidden = ready;
  window.scrollTo({top:0, behavior:'instant'});
  const available = normalMask();
  const searchable = ready && available.some((on, i) => on && status[i]?.s === 'ready');
  const lead = searchable ? '«' + word + tr('». Точного совпадения нет.') :
    '«' + word + tr('». Для поиска подключите или включите словари.');
  message.textContent = tr('Поиск «') + word + '»…';
  try {
    const parts = searchable ? await article(word, available, true) : [];
    if (id !== readerSeq) return;
    if (parts.length) { await show(word, word, undefined, {exact:true, parts,localReader:privateReader}); return; }
    if (!isProfileLanguage(language)) { message.textContent = lead; return; }
    if(language==='la'||language==='grc'){
      const analyse=document.createElement('button');
      analyse.type='button';analyse.className='chip';
      analyse.textContent=tr('Разобрать')+' · '+languages[language].label;
      analyse.onclick=()=>frenchProfile.analyseClassical(word,language);
      choices.append(analyse);
    }
    const candidates = await readerLemmasFor(language,word);
    if (id !== readerSeq) return;
    if (!candidates) {
      message.textContent = lead + tr(' Для поиска начальных форм подключите пакет через ')+languages[language].label+'.';
      return;
    }
    if (!candidates.length) { message.textContent = lead + tr(' Начальные формы не найдены.'); return; }
    message.textContent = lead + tr(' Выберите начальную форму.');
    for (const {lemma, categories} of candidates) {
      const option = document.createElement('button');
      option.type = 'button';
      option.className = 'chip';
      option.lang = language;
      option.textContent = lemma + ' · ' + categories.join(', ');
      option.disabled = !searchable;
      option.onclick = () => void show(lemma, word, undefined, {localReader:privateReader});
      choices.append(option);
    }
  } catch (error) {
    if (id === readerSeq) message.textContent = tr('Не удалось найти «') + word + '». ' + String(error);
  }
}
function renderRecent() {
  $('#recent').innerHTML = recent.length ? '<span class="pd-recent-label">'+tr('Недавнее:')+'</span>' + recent.map((w) => `<button data-w="${esc(w)}">${esc(w)}</button>`).join('') : '';
}

/* ---------- стартовые экраны ---------- */
function sourceLanguage(i:number){
  const m=sourceMeta(i).value;
  const code=(v:string)=>v==='other'?'?':v.toUpperCase();
  return code(m.from)+(m.to!==m.from&&m.to!=='other'?(m.bidirectional?'↔':'→')+code(m.to):'');
}
let readerController:Awaited<ReturnType<typeof attachReader>>|undefined;
function refreshHome(){
  const target=out.querySelector<HTMLElement>('.home-dashboard');
  if(!target)return;
  renderHome(target,{
    connected:ready,count:sources.length,enabled:enabled.filter(Boolean).length,recent,
    favorites:sources.flatMap((source,i)=>fav.has(source.id)?[{id:source.id,title:dictName(i),language:sourceLanguage(i),kind:tr(types[sourceMeta(i).value.type]),ready:status[i]?.s==='ready'}]:[]),
    readerReady:privateReader||!!readerController, hideReader:!readerAvailable,
    read:id=>{closeDrawer();if(privateReader)void openPrivateReader(id);else void readerController?.openDocument(id);},
    dictionary:id=>{closeDrawer();if(id)library.openSource(id);else library.openList();},
    search:word=>{if(ready)void show(word);},
    focusSearch:()=>{if(!q.disabled)q.focus();}
  });
}
function appendHome(){
  if(!out.querySelector('.home-dashboard')){
    const target=document.createElement('div');target.className='home-dashboard';out.append(target);
  }
  refreshHome();
}
function welcome(){
  if(have.size){have.clear();renderDicts();}
  if(ready)out.replaceChildren();
  appendHome();
}
function goHome(){
  frenchProfile.close(false);$('#reader-close').click();closeDrawer();
  if(!ready){if(out.querySelector('.home-dashboard'))refreshHome();return;}
  articleSeq++;cancelFt();stopAnchor();clearHighlights();
  q.value='';dismissSuggestions();
  if(textMode){setMode(false);q.blur();}
  resetReaderLookup();shownWord='';morphologyQuery='';shownFromReader=undefined;
  welcome();window.scrollTo({top:0,behavior:'instant'});
}

async function start() {
  if (privateMode) {
    q.disabled = true; q.placeholder = tr('Загрузка каталога…');
    out.textContent = q.placeholder;
    try {
      const api = await PrivateApi.connect(fetch,counterRequestAllowed);
      catalogue = new PrivateCatalogue(api, ++ingestGeneration);
      sources = catalogue.sources;
      status = catalogue.status;
      enabled = sources.map(s => !off.has(s.id));
      ready = true; thematicGeneration = catalogue.generation;
      folderName = tr('Серверная библиотека');
      finishCatalogue(api.sources.reduce((total,row) => total + row.count,0));
      if (!sources.length) { q.disabled = true; q.placeholder = tr('Серверный каталог пуст'); }
    } catch (error) { workerFailed(error instanceof Error ? error : Error(String(error))); }
    return;
  }
  q.placeholder = uiEnglish()?'Add dictionaries':'Добавьте словари';
  if(desktopMode){
    const {desktopClient}=await import('./ui/desktop-client');
    const lookup=async(word:string,quick=false)=>{
      if(!ready||!sources.length)return null;
      const snapshot=sources,generation=ingestGeneration;
      const parts=await article(word,normalMask(),false,quick?8:24);
      if(snapshot!==sources||generation!==ingestGeneration)return null;
      // A lookup can have several homographs from one dictionary. Keep the
      // exact hit in the renderer, never forward file names or HTML to the popup.
      return parts.flatMap(({dict,entries})=>entries.map(entry=>{
        const sourceId=snapshot[dict].id;
        return {
          source:dictName(dict),heading:entry.h,text:articleText(entry.html).slice(0,quick?2500:320),
          open:async()=>{
            document.querySelector<HTMLButtonElement>('#pd-launcher [data-pd-action=search]')?.click();
            if(generation!==ingestGeneration||!ready||sources[dict]?.id!==sourceId||!normalMask()[dict]){
              if(!ready||q.disabled){
                alert(uiEnglish()?'The dictionary is unavailable. Reconnect it in Library.':'Словарь недоступен. Подключите его в библиотеке.');
                return;
              }
              if(confirm(uiEnglish()?'This source is unavailable. Search the current selection?':'Источник недоступен. Искать в выбранных словарях?'))await show(entry.h);
              return;
            }
            await show(entry.h,entry.h,sourceId,{parts:[{dict,entries:[entry]}],exact:true,current:()=>generation===ingestGeneration});
          }
        };
      })).slice(0,quick?16:24);
    };
    desktop=desktopClient({ingest,lookup,
      reader:async()=>readerStarting,
      dictionaries:()=>ready?sources.filter((_,i)=>status[i]?.s==='ready'):[],
      language:id=>{
        const i=sources.findIndex(s=>s.id===id),st=status[i];
        const lang=catalogueLanguage(id,st?.s==='ready'?st.lang:undefined);
        return lang==='other'?guessLang(id):lang;
      },
      visit:async(id,offset,quote)=>{
      const reader=await readerStarting;
      return reader?reader.openDocument(id,offset,quote):false;
    },noFolder:dropScreen,restore:()=>{
      if(ready&&recent.length&&workspace.dataset.reader!=='reading')void show(recent[0]);
    },reviewOne:flashcards?.reviewOne,startDeck:flashcards?.startDeck,openFile:async file=>{
      const reader=await readerStarting;
      if(reader)await reader.openFile(file);
    }});
    if(import.meta.env.VITE_PLATINUM_BETA==='1'&&'platinumBeta' in window){
      (await import('./beta/panel')).installBeta(async required=>!readerStarting&&!required||!!(await readerStarting)?.snapshot());
    }
    (await import('./ui/desktop-quick')).installDesktopQuick(word=>lookup(word,true),desktop.openQuick);
    await desktop.init();
    return;
  }
  const cl = store.get(CLOUD_KEY);
  if (store.get('src') === 'cloud' && cloudSupported()) {
    if(cl&&await openCachedCloud(cl))return;
    if(!await recoverCachedClouds())cloudScreen(tr('Нет сохранённой библиотеки в этом хранилище.'));
    return;
  }
  const h = await loadHandle();
  if (h) {
    if (await hasAccess(h)) { await openHandle(h); return; }
    out.innerHTML = `<div class="drop"><h2>${tr('С возвращением')}</h2><p>${tr('Прошлая папка: ')}<b class="pd-value">${esc(h.name)}</b></p><p>${tr('Браузер просит подтвердить доступ — файлы остаются на вашем компьютере.')}</p>
      <button class="btn" id="resume">${tr('Продолжить с этой папкой')}</button><button class="btn alt" id="other">${tr('Выбрать другую')}</button></div>`;
    $('#resume').onclick = async () => { if (await askAccess(h)) await openHandle(h); };
    $('#other').onclick = pick;
    appendHome();
    return;
  }
  if(cloudSupported()&&!store.get('src')&&await recoverCachedClouds())return;
  dropScreen();
}

function dropScreen() {
  const en=uiEnglish(),web=!desktopMode&&!privateMode;
  const guide=web?`<div class="web-starter">
    <a class="btn" id="web-starter" href="help.html#starter" target="_blank" rel="noopener">${en?'How to add 8 free dictionaries (RU)':'Как добавить 8 бесплатных словарей'}</a>
    <p>${en?'Download the ZIP, extract it, then choose the Platinum-Start folder.':'Скачайте ZIP, распакуйте и выберите папку Platinum-Start.'}</p>
    ${platinumPreview?`<button class="btn alt" id="web-textbook">${en?'Read without dictionaries':'Почитать без словарей'}</button>`:''}
  </div>`:'';
  out.innerHTML = `<div class="drop" id="drop"><h2>${tr('Подключите словари')}</h2>
    ${guide}
    <p>${desktopMode?(en?'Dictionaries stay in the folder you choose.':'Словари остаются в выбранной папке.'):(en?'Already have dictionaries? Files stay on this device.':'Уже есть свои словари? Файлы останутся на этом устройстве.')}</p>
    ${desktopMode?'<button class="btn" id="pick-starter">'+tr('Подключить 8 словарей')+'</button>':''}
    ${canPick()||desktopMode ? '<button class="btn" id="pick">'+tr('Выбрать папку…')+'</button>' : ''}
    <button class="btn ${canPick() ? 'alt' : ''}" id="pick2">${canPick() ? tr('Другой способ') : tr('Выбрать папку…')}</button>
    ${touchUI?'':'<p class="folder-drag-hint">'+tr('Или перетащите папку со словарями сюда.')+'</p>'}
    ${cloudSupported()?'<p><button class="btn alt" id="recover-cloud">'+tr('Найти скачанные словари')+'</button></p>':''}
    ${standaloneStorageNotice()}
    <p><button class="btn alt" id="cloudbtn" style="margin-top:6px">${tr('☁ Подключить из облака по ссылке')}</button></p>
    ${canPick()||desktopMode?'':'<p>'+(en?'You may need to select the folder again next time.':'При следующем запуске может понадобиться снова выбрать папку.')+'</p>'}
    ${import.meta.env.DEV ? `<div class="devbox">Разработка: <input id="devf" value="${esc(new URLSearchParams(location.search).get('dev') ?? 'GrandRobert')}" size="30"> <button class="btn alt" id="dev" style="margin:0">Загрузить из F:\\словари</button></div>` : ''}
  </div>`;
  appendHome();
  document.getElementById('web-textbook')?.addEventListener('click',()=>window.dispatchEvent(new Event('platinum-textbook')));
  const pk = document.getElementById('pick');
  if (pk) pk.onclick = pick;
  if(desktopMode){
    const starter=$<HTMLButtonElement>('#pick-starter');
    starter.onclick=async()=>{
      starter.disabled=true;starter.textContent=tr('Устанавливаем словари…');
      try{await desktop?.starter();}
      finally{starter.disabled=false;starter.textContent=tr('Подключить 8 словарей');}
    };
    $('#cloudbtn').parentElement?.remove();
    document.getElementById('recover-cloud')?.parentElement?.remove();
    $('#pick2').hidden=true;
  }else $('#cloudbtn').onclick = () => cloudScreen();
  document.getElementById('recover-cloud')?.addEventListener('click',()=>void recoverCachedClouds().then(ok=>{if(!ok)cloudScreen(tr('Нет сохранённой библиотеки в этом хранилище.'));}));
  $('#pick2').onclick = () => $<HTMLInputElement>('#fallback').click();
  if (import.meta.env.DEV) {
    $('#dev').onclick = () => devLoad($<HTMLInputElement>('#devf').value);
    if (new URLSearchParams(location.search).has('dev')) devLoad($<HTMLInputElement>('#devf').value);
  }
}

async function pick() {
  if(desktopMode)return desktop?.pick();
  try {
    const h = await pickFolder();
    store.set('src', 'dir');
    await saveHandle(h);
    await openHandle(h);
  } catch (e) {
    if ((e as Error).name !== 'AbortError') out.insertAdjacentHTML('afterbegin', `<div class="empty">${esc(String(e))}</div>`);
  }
}
async function openHandle(h: FileSystemDirectoryHandle) {
  activeDirectory=undefined;
  q.placeholder = tr('Читаю список файлов…');
  const t = performance.now();
  const entries = await walkHandle(h);
  walkMs = performance.now() - t;
  await ingest(entries, h.name,h);
  walkMs = 0;
}
let walkMs = 0; // сколько заняло чтение списка файлов папки (показывается в диагностике)

/** Только в разработке: берёт файлы с dev-сервера, чтобы не вызывать окно выбора папки. */
async function devLoad(filter: string) {
  activeDirectory=undefined;
  const list: { p: string; size: number; mtime: number }[] = await (await fetch('/__dicts/list')).json();
  const want = filter.split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const pick = list.filter((x) => (!want.length || want.some((w) => x.p.toLowerCase().includes(w))));
  const entries: Entry[] = [];
  for (const x of pick) {
    const blob = await (await fetch('/__dicts/file?p=' + encodeURIComponent(x.p))).blob();
    entries.push({ path: x.p, file: new File([blob], x.p.split('/').pop()!, { lastModified: x.mtime }) });
  }
  await ingest(entries, 'dev: ' + (filter || tr('всё')));
}

/* ---------- словари из облака ---------- */
const CLOUD_KEY = 'cloudlink';
const mb = (n: number) => (n / 1048576).toFixed(n < 10485760 ? 1 : 0) + tr(' МБ');
let cloudAbort: AbortController | null = null;
let cloudSyncing=false;
let cloudDraft:string|undefined;

function standaloneStorageNotice(){
 const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
 const standalone=matchMedia('(display-mode: standalone)').matches||(navigator as Navigator&{standalone?:boolean}).standalone===true;
 return ios&&standalone?'<p class="hint">'+tr('На iPhone приложение с экрана «Домой» хранит словари отдельно от браузера. Если библиотека уже скачана в Safari, откройте её там. Не удаляйте сохранённые данные.')+'</p>':'';
}
async function recoverCachedClouds():Promise<boolean>{
 const gen=++cloudGen;
 cloudAbort?.abort();
 const cached=await discoverCachedClouds().catch(()=>[]);
 if(gen!==cloudGen)return true;
 if(!cached.length)return false;
 if(cached.length===1)return openCachedCloud(cached[0].link,tr('Скачанная библиотека восстановлена.'));
 out.innerHTML='<div class="drop"><h2>'+tr('Скачанные библиотеки')+'</h2><p>'+tr('Выберите существующую библиотеку. Повторная загрузка не нужна.')+'</p><div id="cached-cloud-list"></div><button class="btn alt" id="cached-cloud-back">'+tr('Назад')+'</button></div>';
 const list=$('#cached-cloud-list');
 for(const item of cached){const b=document.createElement('button');b.type='button';b.className='btn alt';b.textContent=item.name+' · '+mb(item.bytes);b.onclick=()=>void openCachedCloud(item.link).then(ok=>{if(!ok)cloudScreen(tr('Нет сохранённой библиотеки в этом хранилище.'));});list.append(b);}
 $('#cached-cloud-back').onclick=()=>cloudScreen();
 return true;
}

// The entire downloaded collection stays on disk. A small active subset keeps iOS
// from having to build a multi-million-entry in-memory index on every launch.
async function openCachedCloud(link:string, notice=''):Promise<boolean> {
  const gen=++cloudGen;
  cloudAbort?.abort();
  const cached=await cloudEntries(link).catch(()=>null);
  if(gen!==cloudGen)return true;
  if(!cached){
    const known=(await discoverCachedClouds().catch(()=>[])).some(item=>item.link===link);
    if(gen!==cloudGen)return true;
    if(!known)return false;
    store.set(CLOUD_KEY,link);store.set('src','cloud');
    mobileSelection=undefined;mobileLoadAttempt=undefined;
    activeCloudLink=link;cloudDraft=undefined;await ingest([], '☁ '+tr('Скачанная библиотека'));
    cloudScreen(tr('Нет скачанных словарей. Их можно вернуть в хранилище.'));return true;
  }
  store.set(CLOUD_KEY,link);store.set('src','cloud');
  await openCloudEntries(link,cached,notice);
  return true;
}
async function openCloudEntries(link:string,cached:{name:string;entries:Entry[]},notice='') {
  activeCloudLink=link;cloudDraft=undefined;store.set(CLOUD_KEY,link);store.set('src','cloud');
  const allFiles=groupSources(cached.entries),all=allFiles.filter(s=>!hidden[s.id]&&s.format!=='bgl');
  mobileSwitch.disabled=false;
  mobileSwitch.hidden=true;
  const label='☁ '+cached.name;
  if(!allFiles.length){
    mobileSelection=undefined;mobileLoadAttempt=undefined;
    await ingest(cached.entries,label);cloudScreen(tr('Нет скачанных словарей. Их можно вернуть в хранилище.'));return;
  }
  if(!mobileCloud()||!all.length){
    mobileSelection=undefined;mobileLoadAttempt=undefined;
    await ingest(cached.entries,label);
    if(notice)$('#status').textContent=notice+' '+$('#status').textContent;
    return;
  }
  const generation=++ingestGeneration; articleSeq++; dismissSuggestions(); ready=false; thematicGeneration=undefined;
  mobileLoadAttempt=undefined;
  engine.restart(); stopSound(); res.reset(); streams.clear(); ftId=0;
  q.disabled=true; q.placeholder='Выберите словари…';
  sources=[];status=[];enabled=[];renderDicts();
  window.dispatchEvent(new Event('library-source-changed'));
  out.innerHTML='<div class="empty" role="status">Оцениваю скачанную библиотеку…</div>';
  const [display,covers]=await Promise.all([readDisplayNames(cached.entries),readCoverPack(cached.entries,allFiles.map(s=>s.id))]);
  if(generation!==ingestGeneration)return;
  setCoverPack(covers);
  await showMobilePicker(link,cached,label,all,display,notice);
}

// The in-session picker uses the complete, already opened snapshot. Re-reading
// another cache or restarting the worker here would discard the current library
// before the user has made a choice.
async function showMobilePicker(link:string,cached:{name:string;entries:Entry[]},label:string,all:Source[],display:Map<string,string>,notice:string,dialog?:HTMLDialogElement){
  const generation=ingestGeneration;
  const current=()=>generation===ingestGeneration&&(!dialog||dialog.open);
  const known=parseCounts(store.get(mobileCountsKey(link)));
  const estimates=new Map<string,SourceLoad>();
  for(let i=0;i<all.length;i+=4){
    await Promise.all(all.slice(i,i+4).map(async src=>estimates.set(src.id,await estimateSource(src,known[src.id]))));
    if(!current())return;
  }
  const available=new Set(all.map(s=>s.id));
  const existing=(ids:string[])=>ids.filter(id=>available.has(id));
  const old=existing(setting(mobileChoiceKey(link),strings,[]));
  const pending=existing(setting(mobilePendingKey(link),strings,[]));
  const good=existing(setting(mobileGoodKey(link),strings,[]));
  // An interrupted startup is not automatically retried, even if the previous selection was huge.
  const selected=new Set(dialog ? existing(sources.map(s=>s.id)) : pending.length?good:old);
  let presets=parsePresets(store.get(mobilePresetsKey(link)));
  const size=cached.entries.reduce((n,e)=>n+e.file.size,0);
  const container=dialog??out;
  container.innerHTML='<div class="drop mobile-cloud-picker"><h2>Скачанная библиотека</h2><p>'+esc(cached.name)+' · '+all.length+' словарей · '+mb(size)+'</p><p>В поиск попадут только выбранные словари. Остальные останутся на устройстве.</p><div id="mobile-cloud-recovery"></div><div class="mobile-summary"><div class="mobile-meter-head"><span>Оценка нагрузки</span><strong id="mobile-cloud-level"></strong></div><div class="mobile-meter" id="mobile-cloud-meter" role="meter" aria-label="Условная нагрузка на индекс" aria-valuemin="0" aria-valuemax="100"><i></i></div><p id="mobile-cloud-count" role="status"></p><p class="mobile-warning" id="mobile-cloud-warning"></p></div><div class="mobile-actions">'+(dialog?'<button class="btn alt" id="mobile-cloud-cancel">Отмена</button>':'')+'<button class="btn" id="mobile-cloud-open">Открыть выбранные</button><button class="btn alt" id="mobile-cloud-sync">Обновить из облака</button><button class="btn alt" id="mobile-cloud-storage">Хранилище</button></div><details class="mobile-presets"><summary>Мои наборы словарей</summary><div class="mobile-actions"><select id="mobile-cloud-preset" aria-label="Сохранённые наборы"></select><button class="chip" id="mobile-cloud-use">Выбрать</button><button class="chip" id="mobile-cloud-delete">Удалить</button></div><div class="mobile-actions"><input id="mobile-cloud-name" maxlength="60" placeholder="Например, Повседневный"><button class="chip" id="mobile-cloud-save">Сохранить набор</button></div><p id="mobile-cloud-preset-status" role="status"></p></details><input class="linkin" id="mobile-cloud-filter" placeholder="Название или язык…"><div class="mobile-actions"><button class="chip" id="mobile-cloud-all">Выбрать все</button><button class="chip" id="mobile-cloud-none">Снять выбор</button></div><div id="mobile-cloud-list"></div></div>';
  if(dialog){
    const cancel=$('#mobile-cloud-cancel');
    cancel.onclick=()=>dialog.close();
    cancel.focus({preventScroll:true});
  }
  if(notice){const p=document.createElement('p');p.textContent=notice;container.querySelector('.mobile-cloud-picker')!.append(p);}
  const list=$('#mobile-cloud-list'),filter=$<HTMLInputElement>('#mobile-cloud-filter'),open=$<HTMLButtonElement>('#mobile-cloud-open');
  const preset=$<HTMLSelectElement>('#mobile-cloud-preset'),nameInput=$<HTMLInputElement>('#mobile-cloud-name');
  const format=(n:number)=>n.toLocaleString('ru');
  const replaceSelection=(ids:string[])=>{selected.clear();existing(ids).forEach(id=>selected.add(id));refresh();};
  function renderPresets(){
    preset.replaceChildren(new Option('Выберите набор',''));
    presets.forEach((p,i)=>preset.add(new Option(p.name+' · '+existing(p.ids).length+' словарей',String(i))));
    $('#mobile-cloud-use').toggleAttribute('disabled',!presets.length);
    $('#mobile-cloud-delete').toggleAttribute('disabled',!presets.length);
  }
  function refresh(){
    const load=summarizeLoad(selected,estimates),levels=['Низкая','Умеренная','Высокая','Очень высокая'];
    $('#mobile-cloud-level').textContent=load.n?levels[load.level]:'Не выбрано';
    $('#mobile-cloud-count').textContent='Выбрано '+load.n+' из '+all.length+' · '+(load.estimated?'≈ ':'')+format(load.count)+' заголовков';
    const meter=$('#mobile-cloud-meter');meter.dataset.level=String(load.level);meter.setAttribute('aria-valuenow',String(Math.round(load.percent)));meter.setAttribute('aria-valuetext',load.n?levels[load.level]:'Не выбрано');meter.querySelector('i')!.style.width=load.percent+'%';
    $('#mobile-cloud-warning').textContent=(load.level>=2?'Возможен вылет iOS при индексации. Лучше начать с меньшего набора. ':'')+'Условная оценка индекса, не измерение RAM. '+(load.estimated?'Приблизительно оценены '+load.estimated+' словарей.':'Число заголовков известно.');
    open.disabled=!selected.size;
    $('#mobile-cloud-save').toggleAttribute('disabled',!selected.size);
    list.replaceChildren();
    const term=filter.value.trim().toLowerCase();
    for(const src of all){
      const name=names[src.id]||display.get(nameKey(src.id))||smartName(src.id)||src.main.name;
      if(term&&!(name+' '+src.id).toLowerCase().includes(term))continue;
      const row=document.createElement('label');row.className='mobile-source';
      const box=document.createElement('input');box.type='checkbox';box.checked=selected.has(src.id);
      box.onchange=()=>{if(box.checked)selected.add(src.id);else selected.delete(src.id);refresh();};
      const text=document.createElement('span');text.textContent=name;
      const est=estimates.get(src.id)!;
      const detail=document.createElement('small');detail.textContent=(est.basis==='estimated'?'≈ ':'')+format(est.count)+' заголовков · '+(FMT[src.format]||src.format)+' · '+mb(src.main.size);
      const folder=document.createElement('small');folder.textContent=src.folder;text.append(detail,folder);
      row.append(box);if(platinumPreview){const img=document.createElement('img');img.className='pd-cover';img.alt='';img.src=coverById(src.id);row.append(img);}row.append(text);list.append(row);
    }
  }
  if(!dialog&&pending.length){
    const recovery=$('#mobile-cloud-recovery');recovery.className='mobile-recovery';
    const p=document.createElement('p');p.textContent='Предыдущая загрузка не завершилась. Возможно, не хватило памяти или приложение было закрыто. '+(good.length?'Восстановлен последний успешно открытый набор.':'Выберите несколько небольших словарей.');
    const retry=document.createElement('button');retry.className='chip';retry.textContent='Вернуть предыдущий выбор';retry.onclick=()=>replaceSelection(pending);
    recovery.append(p,retry);
  }
  filter.oninput=refresh;
  $('#mobile-cloud-all').onclick=()=>replaceSelection(all.map(s=>s.id));
  $('#mobile-cloud-none').onclick=()=>replaceSelection([]);
  $('#mobile-cloud-use').onclick=()=>{if(preset.value!==''){const p=presets[Number(preset.value)];if(p){replaceSelection(p.ids);nameInput.value=p.name;}}};
  $('#mobile-cloud-save').onclick=()=>{
    const name=nameInput.value.trim();if(!name||!selected.size){$('#mobile-cloud-preset-status').textContent='Введите название набора.';return;}
    const idx=presets.findIndex(p=>p.name.toLowerCase()===name.toLowerCase());
    if(idx>=0&&!confirm('Заменить набор «'+presets[idx].name+'»?'))return;
    if(idx<0&&presets.length>=30){$('#mobile-cloud-preset-status').textContent='Сохранено 30 наборов. Удалите ненужный.';return;}
    const next={name,ids:[...selected]};if(idx>=0)presets[idx]=next;else presets.push(next);
    store.set(mobilePresetsKey(link),JSON.stringify(presets));renderPresets();preset.value=String(idx>=0?idx:presets.length-1);$('#mobile-cloud-preset-status').textContent='Набор сохранён.';
  };
  $('#mobile-cloud-delete').onclick=()=>{
    if(preset.value==='')return;const idx=Number(preset.value);if(!presets[idx]||!confirm('Удалить набор «'+presets[idx].name+'»? Файлы словарей останутся.'))return;
    presets.splice(idx,1);store.set(mobilePresetsKey(link),JSON.stringify(presets));renderPresets();$('#mobile-cloud-preset-status').textContent='Удалён только набор.';
  };
  open.onclick=()=>{
    if(!selected.size||!current())return;
    if(dialog&&selected.size===sources.length&&sources.every(s=>selected.has(s.id))){
      dialog.close();return;
    }
    const load=summarizeLoad(selected,estimates);
    if(load.level>=2&&!confirm('Тяжёлый набор: '+format(load.count)+' заголовков. iOS может завершить приложение. Открыть всё равно?'))return;
    dialog?.close();
    const ids=[...selected];mobileSelection=new Set(ids);mobileLoadAttempt={link,ids};
    store.set(mobileChoiceKey(link),JSON.stringify(ids));store.set(mobilePendingKey(link),JSON.stringify(ids));
    void ingest(cached.entries,label);
  };
  $('#mobile-cloud-sync').onclick=()=>{dialog?.close();void openCloud(link);};
  $('#mobile-cloud-storage').onclick=()=>{dialog?.close();storageManager?.open();};
  renderPresets();refresh();
}
const mobileSwitch=document.createElement('button');
mobileSwitch.id='mobile-cloud-switch';
mobileSwitch.className='chip pd-ui-label';mobileSwitch.textContent='Выбрать скачанные словари';mobileSwitch.hidden=true;
if(!desktopMode&&!privateMode){
  $('#dictlist').before(mobileSwitch);
  mobileSwitch.onclick=()=>{
    if(mobileSwitch.hidden||mobileSwitch.disabled||!ready||!activeCloudLink||!mobileSelection||!lastLabel.startsWith('☁ '))return;
    const all=groupSources(lastEntries).filter(s=>!hidden[s.id]&&s.format!=='bgl');
    if(!all.length)return;
    closeDrawer();
    const dialog=document.createElement('dialog');
    dialog.className='mobile-cloud-dialog';
    dialog.setAttribute('aria-label','Выбрать скачанные словари');
    dialog.textContent='Оцениваю скачанную библиотеку…';
    document.body.append(dialog);
    const dismiss=()=>dialog.close();
    window.addEventListener('library-source-changed',dismiss);
    dialog.onclose=()=>{window.removeEventListener('library-source-changed',dismiss);dialog.remove();};
    dialog.showModal();
    const cached={name:lastLabel.slice(2),entries:lastEntries};
    void showMobilePicker(activeCloudLink,cached,lastLabel,all,folderNames,'',dialog).catch(()=>{
      if(dialog.open){dialog.close();$('#status').textContent='Не удалось открыть список. Текущие словари остались в поиске.';}
    });
  };
}
function cloudScreen(msg = '', busy = false) {
  mobileSwitch.disabled=busy;
  const saved = cloudDraft??store.get(CLOUD_KEY);
  out.innerHTML = `<div class="drop cloud"><h2>${tr('Словари из облака')}</h2>
    <p>${tr('Вставьте ссылку на папку Яндекс.Диска или Google Диска (доступ «по ссылке»). Нужные файлы скачаются один раз в память этого браузера, дальше словари работают быстро и без интернета.')}</p>
    <input id="clink" class="linkin" placeholder="https://disk.yandex.ru/d/…  или  https://drive.google.com/drive/folders/…" value="${esc(saved)}" spellcheck="false" ${busy ? 'disabled' : ''}>
    ${hasBuiltinGoogleKey ? '' : `<details class="gk" ${googleKey() ? '' : 'open'}><summary>${tr('Ключ для Google Диска')}</summary><input id="gkey" class="linkin" placeholder="${tr('ключ Google API (только для ссылок Google)')}" value="${esc(googleKey())}" spellcheck="false" ${busy ? 'disabled' : ''}></details>`}
    <div><button class="btn" id="cgo" ${busy ? 'disabled' : ''}>${tr('Подключить')}</button><button class="btn alt" id="cback">${busy ? tr('Отмена') : tr('Назад')}</button></div>
    ${msg ? `<p class="cerr">${esc(msg)}</p>` : ''}
    <div id="cprog"></div>
    ${!busy?standaloneStorageNotice():''}
    ${!busy&&cloudSupported()?'<p><button class="btn alt" id="recover-cloud">'+tr('Найти скачанные словари')+'</button></p>':''}
    ${saved && !busy ? '<p><button class="btn alt" id="copen">Открыть уже скачанное (без интернета)</button></p>' : ''}
    ${!busy&&cloudSupported()?'<p><button class="btn alt" id="cstorage">'+tr('Локальное хранилище')+'</button></p>':''}
  </div>`;
  $('#cback').onclick = () => { if (busy) cloudAbort?.abort(); else if (ready) welcome(); else dropScreen(); };
  const go = document.getElementById('cgo');
  if (go) go.onclick = () => {
    const link = normalizeLink($<HTMLInputElement>('#clink').value);
    if (!link) { cloudScreen(tr('Это не похоже на ссылку на папку Яндекс.Диска (disk.yandex.ru/d/…) или Google Диска (drive.google.com/drive/folders/…).')); return; }
    const gk = document.getElementById('gkey') as HTMLInputElement | null;
    if (gk && gk.value.trim()) setGoogleKey(gk.value);
    if (isGoogle(link) && !googleKey()) { cloudScreen(tr('Для Google Диска нужен ключ API: раскройте «Ключ для Google Диска» и вставьте его.')); return; }
    openCloud(link);
  };
  document.getElementById('recover-cloud')?.addEventListener('click',()=>void recoverCachedClouds().then(ok=>{if(!ok)cloudScreen(tr('Нет сохранённой библиотеки в этом хранилище.'));}));
  const co=document.getElementById('copen');
  if(co)co.onclick=()=>void openCachedCloud(saved).then(ok=>{if(!ok)cloudScreen('Нет сохранённых словарей.');});
  document.getElementById('cstorage')?.addEventListener('click',()=>storageManager?.open());
}

/** Синхронизирует облачную папку с хранилищем браузера и загружает словари. */
let cloudGen = 0; // номер запуска: устаревший запуск (экран уже сменился) тихо заканчивается
async function openCloud(link: string) {
  if(cloudSyncing)return;
  cloudSyncing=true;
  try{await runCloudSync(link);}finally{cloudSyncing=false;}
}
async function runCloudSync(link:string){
  cloudDraft=link;
  if (!cloudSupported()) { cloudScreen(tr('В этом браузере нет нужного хранилища для облака. Откройте «Диагностику» в настройках и пришлите отчёт.')); return; }
  cloudAbort?.abort(); // прежний запуск (если был) прекращаем
  const gen = ++cloudGen;
  const stale = () => gen !== cloudGen;
  cloudAbort = new AbortController();
  const signal = cloudAbort.signal;
  mobileSwitch.disabled=true;
  cloudScreen('', true);
  const prog = $('#cprog');
  prog.innerHTML = '<p>'+tr('Получаю список файлов…')+'</p>';
  q.placeholder = tr('Подключаю облако…');
  const fromCache = async (why: string) => {
    const have = await cloudEntries(link).catch(()=>null);
    if (!have) return false;
    if(stale())return true;
    await openCloudEntries(link,have,why);
    return true;
  };
  let remote: { name: string; items: CloudItem[] },revision:string;
  try {
    revision=await cloudRevision(link);
    remote = await listCloud(link, signal, (folders,files)=>{
      if(!stale()&&prog.isConnected)prog.textContent='Обход облака: '+folders+' папок, '+files+' файлов';
    });
  } catch (e) {
    if (stale()) return;
    if (await fromCache(tr('Нет связи с облаком, использую скачанное.'))) return;
    cloudScreen(signal.aborted ? '' : (e as Error).message || String(e));
    return;
  }
  if (stale()) return;
  if(signal.aborted){if(!await fromCache('Обновление отменено.'))cloudScreen();return;}
  if (!remote.items.length) { cloudScreen(tr('В этой папке не нашлось словарей (нужны файлы .mdx, .dsl, .ifo, .slob, .gls).')); return; }
  let plan:Awaited<ReturnType<typeof planSync>>;
  try{plan=await planSync(link,remote);}
  catch(e){if(!stale()&&!await fromCache('Не удалось проверить обновление.'))cloudScreen('Ошибка хранилища: '+String(e));return;}
  if (stale()) return;
  if(signal.aborted){if(!await fromCache('Обновление отменено.'))cloudScreen();return;}
  let failed: { path: string; message: string }[] = [];
  if (plan.todo.length || plan.gone.length) {
    const est = await navigator.storage.estimate?.().catch(()=>undefined);
    if(stale())return;
    if(signal.aborted){if(!await fromCache('Обновление отменено.'))cloudScreen();return;}
    if (est?.quota && est.usage !== undefined && est.quota - est.usage < plan.bytes * 1.1) {
      cloudScreen(`Не хватает места в браузере: нужно ${mb(plan.bytes)}, свободно ${mb(Math.max(0, est.quota - est.usage))}.`);
      return;
    }
    prog.innerHTML = `<p>Нужно скачать: ${plan.todo.length} файл(ов), ${mb(plan.bytes)}</p><div class="bar"><i id="cbar"></i></div><p id="ctxt" class="cfile">Подключаюсь к облаку…</p>`;
    try {
      failed = await syncCloud(link, remote, (p) => {
        const bar = document.getElementById('cbar'), tx = document.getElementById('ctxt');
        if (stale() || !bar || !tx) return; // экран уже сменился
        bar.style.width = (p.total ? Math.min(100, (p.done / p.total) * 100) : 100).toFixed(1) + '%';
        tx.textContent = `${mb(p.done)} из ${mb(p.total)} · готово файлов: ${p.fileNo} из ${p.files} · ${p.file.slice(p.file.lastIndexOf('/') + 1)}` + (p.note ? `
⚠ ${p.note}` : '');
      }, signal,revision);
    } catch (e) {
      if (stale()) return;
      if (signal.aborted) { if (await fromCache(tr('Обновление отменено.'))) return; cloudScreen(); return; }
      cloudScreen(tr('Ошибка при скачивании: ') + ((e as Error).message || String(e)));
      return;
    }
  }
  if (stale()) return;
  const have = await cloudEntries(link);
  if (stale()) return;
  if (!have) {
    if(!failed.length&&(await discoverCachedClouds().catch(()=>[])).some(item=>item.link===link)){if(!stale())await openCachedCloud(link);return;}
    cloudScreen(failed.length ? tr('Не удалось скачать ни одного файла: ') + failed.map((f) => f.path).join(', ') : tr('Не удалось прочитать скачанные файлы.'));
    return;
  }
  await openCloudEntries(link,have);
  if (failed.length) {
    const names = failed.map((f) => f.path.slice(f.path.lastIndexOf('/') + 1));
    $('#status').textContent = `⚠ Не скачано (${failed.length}): ${names.join(', ')}. Не удалось полностью обновить комплект; предыдущая версия сохранена, если она была скачана. Повторите через «☁ Облако». ` + $('#status').textContent;
  }
}

/* ---------- поиск по тексту статей ---------- */
let textMode = false;
let ftAll = store.get('ftall') === '1'; // «все слова» вместо «фразы»
let ftTerms: string[] = [];
let ftId = 0;
let ftSnapshot = '';
let ftQuery = '';

function setMode(on: boolean) {
  if (privateMode && on) return;
  textMode = on;
  const b = $('#mode');
  b.textContent = on ? tr('Текст') : tr('Слова');
  b.classList.toggle('on', on);
  $('#modeAll').hidden = !on;
  q.placeholder = on ? tr('Текст статей… Enter — искать') : tr('Слово…');
  dismissSuggestions();
  q.focus({ preventScroll: true });
}
function cancelFt() {
  if (!ftId) return;
  engine.post({ t: 'ftcancel', id: ftId });
  streams.delete(ftId);
  ftId = 0;
}
const plural = (n: number, a: string, b: string, c: string) => {
  if(uiEnglish())return n===1?a:c;
  const m = n % 100, d = n % 10;
  return m >= 11 && m <= 14 ? c : d === 1 ? a : d >= 2 && d <= 4 ? b : c;
};
const num = (n: number) => n.toLocaleString('ru');

function hitHtml(h: FtHit): string {
  const sn = h.sn.map((s) => `<div class="ftsn">${s.l ? '…' : ''}${s.segs.map(([t, hl]) => (hl ? `<mark>${esc(t)}</mark>` : esc(t))).join('')}${s.r ? '…' : ''}</div>`).join('');
  return `<div class="fthit" data-ft="${h.dict}" data-h="${esc(h.h)}"><b class="fth">${esc(h.h)}</b>${sn}</div>`;
}

function startTextSearch(raw: string) {
  if (privateMode) { $('#status').textContent = tr('Полнотекстовый поиск на сервере недоступен.'); return; }
  if (!ready) return;
  resetReaderLookup();
  const text = raw.trim();
  cancelFt();
  dismissSuggestions();
  ftQuery = text;
  clearHighlights();
  ftTerms = parseTerms(text, ftAll);
  if (have.size) { have.clear(); renderDicts(); }
  if (!ftTerms.some((t) => buildSearchRegex(t))) { out.innerHTML = '<div class="empty pd-ui-label">'+tr('Введите хотя бы одно слово из двух и более символов.')+'</div>'; return; }
  const mk = mask();
  const order = displayOrder().filter((i) => mk[i] && status[i]?.s === 'ready');
  if (!order.length) { out.innerHTML = '<div class="empty pd-ui-label">'+tr('Нет включённых словарей для поиска. Включите словари или выберите группу.')+'</div>'; return; }
  const id = ++seq;
  ftId = id;
  out.innerHTML = `<div class="result ft"><h1>${tr('Поиск по тексту')}</h1><p class="sub">${ftAll && ftTerms.length > 1 ? tr('все слова: ') + ftTerms.map((t) => '«' + esc(t) + '»').join(' + ') : '«' + esc(text) + '»'} в ${order.length} ${plural(order.length, tr('словаре'), tr('словарях'), tr('словарях'))} · регистр, диакритика, дефисы и апострофы не важны</p><div class="ftprog" id="ftprog"></div><div id="ftres"></div></div>`;
  const prog = $('#ftprog'), resEl = $('#ftres');
  const bodies = new Map<number, HTMLElement>();
  const counts = new Map<number, number>();
  let total = 0;
  const t0 = performance.now();
  prog.innerHTML = tr('Начинаю…');
  streams.set(id, (m) => {
    for (const h of m.hits) {
      let body = bodies.get(h.dict);
      if (!body) {
        const sec = document.createElement('section');
        sec.className = 'card';
        sec.innerHTML = `<header><span class="dot" style="background:${color(h.dict)}"></span><b>${esc(dictName(h.dict))}</b><small class="ftn"></small><svg class="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></header><div class="ftlist"></div>`;
        resEl.appendChild(sec);
        body = sec.querySelector<HTMLElement>('.ftlist')!;
        bodies.set(h.dict, body);
      }
      body.insertAdjacentHTML('beforeend', hitHtml(h));
      const c = (counts.get(h.dict) ?? 0) + 1;
      counts.set(h.dict, c);
      body.closest('.card')!.querySelector('.ftn')!.textContent = String(c);
      total++;
    }
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    if (m.finished) {
      streams.delete(id);
      if (ftId === id) ftId = 0;
      prog.innerHTML = `${m.stopped ? tr('Остановлено') : tr('Готово')} за ${secs} с: просмотрено ${num(m.scanned)} ${plural(m.scanned, tr('статья'), tr('статьи'), tr('статей'))}, найдено ${num(total)}${m.capped ? `. Показаны первые ${num(total)}: уточните фразу или выберите группу словарей` : ''}.`;
      if (!total) resEl.innerHTML = '<div class="empty pd-ui-label">'+tr('Ничего не найдено. Проверьте написание или поищите по части фразы; поиск идёт только в включённых словарях выбранной группы.')+'</div>';
    } else {
      const pct = Math.round(((m.dictNo + m.done / Math.max(1, m.total)) / Math.max(1, m.dictCount)) * 100);
      prog.innerHTML = `<div class="ftline">Просматриваю «${esc(dictName(m.dict))}» (${m.dictNo + 1}${tr(' из ')}${m.dictCount}) · найдено ${num(total)} · ${secs} с <button class="chip" id="ftstop">${tr('Остановить')}</button></div><div class="bar"><i style="width:${pct}%"></i></div>`;
    }
  });
  engine.post({ t: 'ftsearch', id, q: text, all: ftAll, enabled: mk, order });
}

async function openFromHit(dict: number, h: string) {
  cancelFt();
  const y = window.scrollY;
  ftSnapshot = out.innerHTML;
  await show(h);
  const back = document.createElement('a');
  back.className = 'backlink';
  back.dataset.back = String(y);
  back.textContent = `${tr('← К результатам поиска «')}${ftQuery}»`;
  out.querySelector('.result')?.prepend(back);
  const first = highlightTerms(dict);
  if (first) { // прокрутить к первому найденному месту в этом словаре
    const card = first.startContainer.parentElement?.getRootNode() instanceof ShadowRoot ? ((first.startContainer.getRootNode() as ShadowRoot).host.closest('.card') as HTMLElement | null) : null;
    card?.classList.remove('closed');
    window.scrollTo({ top: Math.max(0, first.getBoundingClientRect().top + window.scrollY - 190) });
  } else jumpToDict(dict);
}

/* подсветка найденного прямо в открытой статье (CSS Custom Highlight API) */
function clearHighlights() {
  (CSS as unknown as { highlights?: Map<string, unknown> }).highlights?.delete('ft');
}
function rangesIn(root: Element, res: RegExp[]): Range[] {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: { n: Text; start: number }[] = [];
  let text = '', lastBlock: Element | null = null;
  for (let n = w.nextNode() as Text | null; n; n = w.nextNode() as Text | null) {
    const blk = n.parentElement?.closest('div,p,li,tr,td,th,h1,h2,h3,h4,h5,h6,dt,dd,table,ul,ol') ?? root;
    if (lastBlock && blk !== lastBlock) text += ' '; // как при поиске: между блоками пробел
    lastBlock = blk;
    nodes.push({ n, start: text.length });
    text += n.data;
  }
  const at = (pos: number) => { // узел, в котором лежит символ с номером pos
    let lo = 0, hi = nodes.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (nodes[m].start <= pos) lo = m; else hi = m - 1; }
    return nodes[lo];
  };
  const out: Range[] = [];
  for (const re of res) {
    for (const m of text.matchAll(re)) {
      if (!m[0] || out.length >= 600) continue;
      const a = at(m.index), z = at(m.index + m[0].length - 1);
      const r = new Range();
      r.setStart(a.n, m.index - a.start);
      r.setEnd(z.n, Math.min(z.n.length, m.index + m[0].length - z.start));
      out.push(r);
    }
  }
  return out.sort((x, y) => x.compareBoundaryPoints(Range.START_TO_START, y));
}
/** Подсвечивает части запроса во всех карточках; возвращает первое совпадение в карточке словаря dict. */
function highlightTerms(dict: number): Range | null {
  const api = (CSS as unknown as { highlights?: Map<string, unknown> }).highlights;
  const H = (window as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!api || !H) return null;
  const res = ftTerms.map((t) => buildSearchRegex(t, 'giu')).filter((r): r is RegExp => !!r);
  const all: Range[] = [];
  let first: Range | null = null;
  out.querySelectorAll<HTMLElement>('.card .body').forEach((host) => {
    const art = host.shadowRoot?.querySelector('.art');
    if (!art) return;
    const rs = rangesIn(art, res);
    all.push(...rs);
    if (!first && +host.dataset.dict! === dict && rs.length) first = rs[0];
  });
  api.set('ft', new H(...all));
  return first;
}

const ARTICLE_CONTROL = 'a,button,input,textarea,select,label,summary,img,svg,video,audio,[data-w],[data-snd],[role="button"],[contenteditable]:not([contenteditable="false"])';
function articleSelection(root: ShadowRoot): Selection | null {
  return (root as ShadowRoot & { getSelection?: () => Selection | null }).getSelection?.() ?? window.getSelection();
}
// Native selection can omit apostrophes/hyphens. Expand the actual text caret.
function clickedWord(e: MouseEvent, root: ShadowRoot): string | undefined {
  const doc = document as Document & {
    caretPositionFromPoint?: (x: number, y: number, options: { shadowRoots: ShadowRoot[] }) => { offsetNode: Node; offset: number } | null;
  };
  const caret = doc.caretPositionFromPoint?.(e.clientX, e.clientY, { shadowRoots: [root] });
  const selection = articleSelection(root);
  let node = caret?.offsetNode, offset = caret?.offset;
  if (!node || node.getRootNode() !== root) {
    node = selection?.focusNode ?? undefined;
    offset = selection?.focusOffset;
  }
  if (!node || node.nodeType !== Node.TEXT_NODE || node.getRootNode() !== root || offset === undefined) return;
  if (node.parentElement?.closest(ARTICLE_CONTROL)) return;
  for (const match of (node.textContent ?? '').matchAll(/[\p{L}\p{M}]+(?:['’‘ʼ\u1fbd\u1fbf\-‐‑][\p{L}\p{M}]+)*/gu)) {
    if (offset < match.index || offset > match.index + match[0].length) continue;
    const range = document.createRange();
    range.setStart(node, match.index);
    range.setEnd(node, match.index + match[0].length);
    // Never use stale selection, or selection retargeted to the shadow host.
    if ([...range.getClientRects()].some(r => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom)) return match[0];
  }
}
let articlePointerType = '';
out.addEventListener('pointerdown', e => { articlePointerType = e.pointerType; });
out.addEventListener('dblclick', (e) => {
  if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || articlePointerType === 'touch') return;
  const target = e.composedPath()[0];
  if (!(target instanceof Element) || target.closest(ARTICLE_CONTROL) || (target as HTMLElement).isContentEditable) return;
  const root = target.getRootNode();
  if (!(root instanceof ShadowRoot) || !root.host.matches('.card .body')) return;
  const word = clickedWord(e, root);
  if (!word) return;
  const source = sourceOf(root.host.closest<HTMLElement>('.card')!);
  // Focus the existing search without moving the viewport; keep suggestions available on a miss.
  focusSearch();
  q.value = word;
  void renderSug();
  openPasted(word, source);
});

document.addEventListener('click', (e) => {
  const t = (e.composedPath()[0] ?? e.target) as HTMLElement;
  const hit = t.closest?.<HTMLElement>('.fthit');
  if (hit) { openFromHit(+hit.dataset.ft!, hit.dataset.h!); return; }
  if (t.closest?.('#ftstop')) { cancelFt(); $('#ftprog').textContent = tr('Остановлено.'); return; }
  const bk = t.closest?.<HTMLElement>('[data-back]');
  if (bk) { clearHighlights(); out.innerHTML = ftSnapshot; have.clear(); renderDicts(); window.scrollTo({ top: +bk.dataset.back! }); }
});
$('#mode').onclick = () => setMode(!textMode);
function setAll(on: boolean) {
  ftAll = on;
  store.set('ftall', on ? '1' : '');
  $('#modeAll').textContent = on ? tr('Все слова') : tr('Фраза');
  $('#modeAll').classList.toggle('on', on);
}
$('#modeAll').onclick = () => { setAll(!ftAll); q.focus({ preventScroll: true }); };
setAll(ftAll);

/* ---------- диагностика ---------- */
interface LoadRec { at: string; ms: number; total: number; dicts: number; built: number; cached: number; cold: boolean }
const history: LoadRec[] = setting('loads',(v):v is LoadRec[]=>Array.isArray(v)&&v.every(x=>record(x)&&typeof x.at==='string'&&typeof x.cold==='boolean'&&['ms','total','dicts','built','cached'].every(k=>typeof x[k]==='number'&&Number.isFinite(x[k])&&x[k]>=0)),[]);
let lastEntries: Entry[] = [];
let lastLabel = '';
let lastLoad: LoadRec | null = null;
let nextIsCold = false;

let lastPhases = '';
function recordLoad(ms: number, total: number) {
  const ready = status.filter((s): s is Extract<DictStatus, { s: 'ready' }> => s.s === 'ready');
  const cached = ready.filter((s) => s.fromCache).length;
  lastLoad = { at: new Date().toLocaleString('ru'), ms, total, dicts: ready.length, built: ready.length - cached, cached, cold: nextIsCold };
  nextIsCold = false;
  history.unshift(lastLoad);
  history.length = Math.min(history.length, 8);
  store.set('loads', JSON.stringify(history));
}

const fmtMs = (ms: number) => (ms >= 1000 ? (ms / 1000).toFixed(1) + tr(' с') : ms + tr(' мс'));

async function report(): Promise<string> {
  const ready = status.map((s, i) => [s, i] as const).filter(([s]) => s.s === 'ready') as [Extract<DictStatus, { s: 'ready' }>, number][];
  const bad = status.map((s, i) => [s, i] as const).filter(([s]) => s.s === 'skipped' || s.s === 'error');
  const st = await call<Extract<Res, { t: 'stats' }>>({ t: 'stats' }).catch(() => null);
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  let storage = tr('недоступно');
  try { const e = await navigator.storage.estimate(); storage = `занято ${Math.round((e.usage ?? 0) / 1e6)} МБ из ${Math.round((e.quota ?? 0) / 1e9)} ГБ (кэш индекса и данные сайта)`; } catch { /* нет API */ }
  const slow = [...ready].filter(([s]) => !s.fromCache).sort((a, b) => b[0].ms - a[0].ms).slice(0, 5);
  const L: string[] = [];
  L.push(`Папка: ${folderName || '—'}`);
  L.push(`Словарей найдено: ${sources.length}; открыто: ${ready.length}; не открыто: ${bad.length}`);
  L.push(`Заголовков в общем индексе: ${(st?.entries ?? 0).toLocaleString('ru')}`);
  if (lastLoad) L.push(`Последняя загрузка: ${fmtMs(lastLoad.ms)} (${lastLoad.cold ? tr('после сброса кэша') : lastLoad.built ? tr('часть словарей читалась заново') : tr('всё из кэша')}); из кэша: ${lastLoad.cached}, построено заново: ${lastLoad.built}`);
  if (lastPhases) L.push(`Из чего сложилось: ${lastPhases}`);
  if (slow.length) L.push(`Дольше всего строились: ${slow.map(([s, i]) => `${dictName(i)} — ${fmtMs(s.ms)}`).join('; ')}`);
  L.push(`Память (JS): страница ~${mem ? Math.round(mem.usedJSHeapSize / 1e6) : '?'} МБ${st && st.heapMB >= 0 ? `, обработчик поиска ~${st.heapMB} МБ` : ''}. Полный расход вкладки смотрите в диспетчере задач Chrome (Shift+Esc), строка с этой вкладкой.`);
  L.push(`Хранилище: ${storage}`);
  if (bad.length) {
    L.push('', tr('Не открылись:'));
    for (const [s, i] of bad) L.push(`  • ${sources[i].main.name}: ${s.s === 'skipped' || s.s === 'error' ? s.reason : ''}`);
  }
  if (history.length) {
    L.push('', tr('История загрузок:'));
    for (const h of history) L.push(`  • ${h.at}: ${fmtMs(h.ms)}, ${h.total.toLocaleString('ru')} заголовков, из кэша ${h.cached}/построено ${h.built}${h.cold ? tr(' (после сброса кэша)') : ''}`);
  }
  L.push('', ...(await capabilityLines()));
  return L.join('\n');
}

/** Что умеет этот браузер (для облака, установки и хранилища). Полезно, когда что-то не работает на телефоне. */
async function capabilityLines(): Promise<string[]> {
  const c = cloudCapabilities();
  const yn = (b: boolean) => (b ? tr('да') : tr('нет'));
  let quota = '?';
  let persisted = '?';
  try { const e = await navigator.storage.estimate(); quota = `занято ${Math.round((e.usage ?? 0) / 1048576)} МБ из ${Math.round((e.quota ?? 0) / 1048576)} МБ`; } catch { /* нет сведений */ }
  try { persisted = yn(await navigator.storage.persisted()); } catch { /* нет сведений */ }
  const standalone = matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
  return [
    tr('Возможности браузера:'),
    `  память сайта (OPFS): ${yn(c.opfs)}; запись напрямую: ${yn(c.createWritable)}; запасная запись через рабочий поток: ${yn(c.syncAccess)}`,
    `  облако поддерживается: ${yn(cloudSupported())}; выбор папки на диске: ${yn(canPick())}`,
    `  хранилище сайта: ${quota}; защищено от автоочистки: ${persisted}`,
    `  как приложение (с экрана «Домой»): ${yn(standalone)}; служба кэширования: ${yn('serviceWorker' in navigator)}; распаковка (DecompressionStream): ${yn('DecompressionStream' in window)}`,
    `  экран: ${innerWidth}×${innerHeight}, плотность ${devicePixelRatio}, касание: ${yn(touchUI)}`,
    `  браузер: ${navigator.userAgent}`,
  ];
}

async function showDiag() {
  if (!sources.length) {
    const lines = [tr('Словари ещё не подключены.'), '', ...(await capabilityLines())].join('\n');
    out.innerHTML = `<div class="result diagnostic-report"><h1>${tr('Диагностика')}</h1><p class="sub">${tr('Если что-то не получается, скопируйте этот отчёт и пришлите.')}</p><pre class="diag">${esc(lines)}</pre><button class="btn" id="copyd">${tr('Скопировать отчёт')}</button></div>`;
    $('#copyd').onclick = async () => { try { await navigator.clipboard.writeText(lines); $('#copyd').textContent = tr('Скопировано'); } catch { /* нет доступа к буферу */ } };
    return;
  }
  const text = await report();
  out.innerHTML = `<div class="result diagnostic-report"><h1>${tr('Диагностика')}</h1><p class="sub">${tr('Для проверки на всей библиотеке: нажмите «Сбросить кэш…», дождитесь строки «Готово» и скопируйте отчёт.')}</p>
    <section class="card"><div class="body" style="padding:18px 22px"><pre class="diag">${esc(text)}</pre>
    ${privateMode?'':'<button class="btn" id="dinspect">'+tr('Проверка словаря')+'</button>'}
    <button class="btn alt" id="dcopy" style="margin:12px 8px 0 0">${tr('Скопировать отчёт')}</button><button class="btn alt" id="dcold" style="margin:12px 0 0">${tr('Сбросить кэш индекса и перечитать')}</button></div></section></div>`;
  if(!privateMode)$('#dinspect').onclick=()=>library.diagnostics();
  $('#dcopy').onclick = async () => { try { await navigator.clipboard.writeText(text); $('#dcopy').textContent = tr('Скопировано'); } catch { /* нет доступа к буферу */ } };
  $('#dcold').onclick = async () => {
    $('#dcold').textContent = tr('Перечитываю…');
    nextIsCold = true;
    await call({ t: 'clear' });
    await ingest(lastEntries, lastLabel);
    await showDiag();
  };
}

/* ---------- события ---------- */
q.addEventListener('input', () => { resetReaderLookup(); void renderSug(); });
q.addEventListener('keydown', (e) => {
  if(e.isComposing)return;
  if (e.key === 'Enter' && (textMode || e.shiftKey)) { e.preventDefault(); startTextSearch(q.value); return; }
  if ((e.key==='ArrowDown'||e.key==='ArrowUp')&&!textMode&&q.value.trim()) {
    e.preventDefault();
    if(sug.classList.contains('open'))suggestions.move(e.key==='ArrowDown'?1:-1);
    else void renderSug();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const mine=qSeq,word=q.value.trim();
    if(word)publicTelemetry.record('search_submitted');
    pending.then(()=>{if(word&&mine===qSeq&&q.value.trim()===word)void show(suggestions.selected?.h||word,word);});
  } else if (e.key === 'Escape') dismissSuggestions();
});
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.altKey &&
    !e.composedPath().some(node=>node instanceof HTMLElement&&(node.isContentEditable||node.matches('input,textarea,select,dialog,#fr-panel,#reader-panel'))) &&
    !document.querySelector('dialog[open]') &&
    !q.disabled && q.getClientRects().length) { e.preventDefault(); q.focus(); q.select(); }
});
/* вставка слова (Ctrl+V) сразу открывает статью: ни щелчка в строку поиска, ни Enter не нужно.
   Открываем, только если слово найдено как есть: догадку «возможно, вы имели в виду» молча не открываем. Длинный текст и несколько строк — это не слово, они просто попадают в строку. */
function openPasted(text: string, source?: string) {
  const v = text.trim();
  if (!v || v.length > 60 || /[\r\n]/.test(v) || textMode || !ready) return;
  const mine = qSeq;
  pending.then(() => { if (mine === qSeq && q.value.trim() === v && sugExact && suggestions.first) void show(suggestions.first.h, v, source); });
}
q.addEventListener('paste', () => {
  const source = viewedSource(); // до асинхронного поиска и изменения фокуса
  const before = qSeq;
  setTimeout(() => { if (qSeq === before + 1) openPasted(q.value, source); }, 0);
});
document.addEventListener('paste', (e) => { // вставка, когда курсор не в строке поиска
  const a = document.activeElement as HTMLElement | null;
  if (q.disabled || !q.getClientRects().length || a === q || a?.closest('#fr-panel,#reader-panel') ||
    (e.target as HTMLElement)?.closest?.('#reader-panel') || document.querySelector('dialog[open]')) return;
  if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  if (e.composedPath().some(node => node instanceof HTMLElement && (node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName)))) return;
  const t = e.clipboardData?.getData('text') ?? '';
  if (!t.trim()) return;
  const source = viewedSource();
  e.preventDefault();
  resetReaderLookup();
  if (!touchUI) focusSearch(); // сначала фокус (его обработчик запускает поиск), потом текст
  q.value = t.trim();
  void renderSug();
  openPasted(q.value, source);
});
/* курсор сам возвращается в строку поиска: не надо листать наверх */
const focusSearch = () => { if (!q.disabled && document.activeElement !== q) q.focus({ preventScroll: true }); };
const INTERACTIVE = '#fr-panel,#reader-panel,#scrim,a,button,input,textarea,select,label,summary,[data-w],[data-snd],[data-scope],[data-del],[data-back],.fthit,.mode,#modeAll,#dictlist .dict,.ghead,.card>header,.sw,.btn,.chip,#resizer,.mrz,.sug,.tips,.recent button';
document.addEventListener('click', (e) => {
  if ((e as PointerEvent).pointerType === 'touch'||platinumPreview&&matchMedia('(hover: none) and (pointer: coarse)').matches) return; // на сенсорном экране не вызываем клавиатуру
  if (window.getSelection()?.toString()) return; // человек выделяет текст
  const t = (e.composedPath()[0] ?? e.target) as Element;
  // Keep the native caret during the first click of a double click or drag.
  // Starting to type still focuses search via the keydown handler.
  if (t.getRootNode() instanceof ShadowRoot) return;
  if (t.closest?.(INTERACTIVE)) return;
  focusSearch();
});
document.addEventListener('keydown', (e) => { // начал печатать, не глядя, куда сфокусирован курсор
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1 || e.key === ' ' || e.key === '/') return;
  const a = document.activeElement as HTMLElement | null;
  if (e.composedPath().some(node => node instanceof HTMLElement && node.isContentEditable)) return;
  if (a && (a.closest('#fr-panel,#reader-panel') || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return;
  focusSearch();
});

q.addEventListener('focus',()=>{if(q.value.trim()&&!sug.classList.contains('open'))void renderSug();});
const searchBox=q.closest('.sbox')!;
function leaveSuggestions(){
  setTimeout(()=>{
    if(!searchBox.contains(document.activeElement)&&!sug.contains(document.activeElement))dismissSuggestions();
  },120);
}
searchBox.addEventListener('focusout',leaveSuggestions);
sug.addEventListener('focusout',leaveSuggestions);
sug.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    e.preventDefault();q.focus({preventScroll:true});dismissSuggestions();
  }
});
document.addEventListener('click', (e) => {
  const t = (e.composedPath()[0] ?? e.target) as HTMLElement; // клики внутри Shadow DOM карточек
  const inHost = (t.getRootNode() as ShadowRoot).host as HTMLElement | undefined;
  const card = inHost?.closest<HTMLElement>('.card') ?? t.closest<HTMLElement>('.card');
  if (card) clickedCard = card;
  if (inHost?.dataset?.dict !== undefined && !window.getSelection()?.toString()) useDict(+inHost.dataset.dict, true); // щелчок внутри статьи словаря
  const lex=t.closest?.<HTMLElement>('[data-lex-key]');
  if(lex&&inHost?.dataset.dict!==undefined){
    const di=Number(inHost.dataset.dict),source=sources[di];
    if(source&&(isBbi(source.main.name)||isActivator(source.main.name)||isRey(source.main.name)||isOxford(source.main.name)||isDwdsProfile(source.main.name)||isCollins(source.main.name)||source.aux['abbr'])){e.preventDefault();void openLex(di,lex.dataset.lexKind!,lex.dataset.lexKey!);return;}
  }
  const tableau=t.closest?.<HTMLElement>('[data-tableau]');
  if(tableau&&inHost?.dataset.dict!==undefined){const source=sources[Number(inHost.dataset.dict)];if(source&&isGrandRobert(source.main.name)){e.preventDefault();frenchProfile.openTableaux({id:source.id,title:tableau.dataset.tableau!});return;}}
  const sn = t.closest?.<HTMLElement>('[data-snd]');
  if (sn) {
    const dict = +((sn.getRootNode() as ShadowRoot).host as HTMLElement | undefined)?.dataset.dict!;
    if (!Number.isNaN(dict)) { e.preventDefault(); playSound(dict, sn.dataset.snd!,sn); }
    return;
  }
  const w = t.closest?.<HTMLElement>('[data-w]');
  if (w) { e.preventDefault(); if (ready) {
    const target=w.dataset.w!,di=Number(inHost?.dataset.dict),source=sources[di];
    if(!privateMode&&source&&isGdosName(source.main.name)&&(gdosId(target)||gdosAux(target))){
      const generation=thematicGeneration,request=articleSeq;
      void article(target,sources.map((_,i)=>i===di),true).then(parts=>{
        if(generation!==thematicGeneration||request!==articleSeq||sources[di]!==source)return;
        const h=parts[0]?.entries[0]?.h;if(h)void show(h,h,undefined,{parts,exact:true,current:()=>generation===thematicGeneration&&sources[di]===source});
      }).catch(console.warn);
    }else show(target);
  } return; }
  const tq = t.closest?.<HTMLElement>('[data-q]');
  if (tq) { q.value = tq.dataset.q!; q.focus(); renderSug(); return; }
  const h = t.closest?.('.card>header');
  if (h) {
    const card = h.parentElement!;
    card.classList.toggle('closed');
    const d = (card.querySelector('.body') as HTMLElement | null)?.dataset.dict;
    if (!card.classList.contains('closed') && d !== undefined) useDict(+d, true); // раскрыл карточку = интересуется этим словарём
  }
});
$('#dictlist').addEventListener('change', (e) => {
  if (!(e.target as HTMLElement).matches('.sw input')) return;
  const i = +(e.target as HTMLInputElement).dataset.i!;
  enabled[i] = (e.target as HTMLInputElement).checked;
  if (isThematicSource(sources[i])) refreshThematicMentions();
  if (enabled[i]) off.delete(sources[i].id); else off.add(sources[i].id);
  store.set('off', JSON.stringify([...off]));
  renderDicts();
  refreshSearchScope();
});

/* ---------- переименование словарей в списке ---------- */
function startRename(id: string) {
  const i = sources.findIndex((x) => x.id === id);
  if (i < 0) return;
  editingId = id;
  editValue = dictName(i);
  renderDicts();
  const inp = $('#dictlist').querySelector<HTMLInputElement>('.rename');
  inp?.focus();
  inp?.select();
}
function renameSource(id:string,value:string){
 const i=sources.findIndex(s=>s.id===id);if(i<0)return;
 const v=value.trim().replace(/\s+/g,' ').slice(0,80);
 if(v&&v!==defaultName(i))names[id]=v;else delete names[id];
 store.set('dnames',JSON.stringify(names));
 const b=out.querySelector<HTMLElement>(`.card .body[data-dict="${i}"]`)?.closest('.card')?.querySelector('header b');
 if(b)b.textContent=dictName(i);
 renderDicts();
}
function commitRename(save: boolean) {
  if (!editingId) return;
  const id = editingId;
  editingId = '';
  const i = sources.findIndex((x) => x.id === id);
  if (save && i >= 0) {
    renameSource(id,editValue);
  }
  renderDicts();
}
$('#dictlist').addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.matches('.rename')) editValue = t.value; });
$('#dictlist').addEventListener('keydown', (e) => {
  const t = e.target as HTMLElement;
  if (!t.matches('.rename')) return;
  if (e.key === 'Enter') { e.preventDefault(); commitRename(true); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); commitRename(false); }
});
$('#dictlist').addEventListener('focusout', (e) => { if ((e.target as HTMLElement).matches('.rename')) commitRename(true); });

/* ---------- дубли и скрытые словари ---------- */
const saveHidden = () => store.set('dhidden', JSON.stringify(hidden));
interface DupMember { i: number; id: string; name: string; fmt: string; count: number; mb: number; folder: string }
/** Группы словарей, похожих на один и тот же словарь (правила в core/dups.ts); отмеченные «не дубли» пропускаются. */
function findDupGroups(): DupMember[][] {
  const m: DupMember[] = [];
  sources.forEach((src, i) => {
    const st = status[i];
    if (st?.s === 'ready') m.push({ i, id: src.id, name: origName(i), fmt: FMT[src.format] ?? src.format, count: st.count, mb: src.main.size / 1048576, folder: src.folder });
  });
  return groupDuplicates(m).filter((g) => !notDup.has(g.map((x) => x.id).sort().join('|')));
}
const FMT_PREF: Record<string, number> = { MDict: 0, StarDict: 1, Slob: 2, DSL: 3 }; // какой вариант оставлять по умолчанию (компактнее и с ресурсами)

function showDups() {
  if (privateMode) { $('#status').textContent=tr('Сравнение локальных файлов недоступно.'); return; }
  if (!ready) { out.innerHTML = '<div class="empty pd-ui-label">'+tr('Сначала дождитесь загрузки словарей.')+'</div>'; return; }
  const groups = findDupGroups().map((g) => [...g].sort((a, b) => (FMT_PREF[a.fmt] ?? 9) - (FMT_PREF[b.fmt] ?? 9) || a.mb - b.mb));
  const hid = Object.entries(hidden);
  const row = (x: DupMember, gi: number, k: number) => `<label class="duprow"><input type="radio" name="dg${gi}" value="${esc(x.id)}" ${k === 0 ? 'checked' : ''}><span><b>${esc(x.name)}</b><small>${esc(x.fmt)} · ${x.count.toLocaleString('ru')}${tr(' слов · ')}${x.mb < 10 ? x.mb.toFixed(1) : Math.round(x.mb)} МБ${x.folder ? ' · ' + esc(x.folder) : ''}</small></span></label>`;
  out.innerHTML = `<div class="result duplicate-review"><h1>${tr('Дубли и скрытые словари')}</h1>
    <p class="sub">${groups.length ? `Похожих групп: ${groups.length}. В каждой отметьте словарь, который оставить: остальные скроются из списка и не будут загружаться (файлы не удаляются).` : tr('Одинаковых словарей не нашлось.')}</p>
    ${groups.map((g, gi) => `<div class="dupg" data-g="${gi}">${g.map((x, k) => row(x, gi, k)).join('')}<button type="button" class="chip" data-notdup="${gi}">${tr('Это не дубли')}</button></div>`).join('')}
    ${groups.length ? '<button class="btn" id="duphide">'+tr('Скрыть лишние')+'</button>' : ''}
    <h2 class="dupH">Скрытые словари</h2>
    ${hid.length ? hid.map(([id, nm]) => `<div class="duphid"><span>${esc(nm)}<small>${esc(id)}</small></span><button type="button" class="chip" data-unhide="${esc(id)}">Вернуть</button></div>`).join('') : '<p class="sub">'+tr('Скрытых нет.')+'</p>'}
  </div>`;
  out.querySelectorAll<HTMLElement>('[data-notdup]').forEach((b) => b.addEventListener('click', () => {
    notDup.add(groups[+b.dataset.notdup!].map((x) => x.id).sort().join('|'));
    store.set('notdup', JSON.stringify([...notDup]));
    showDups();
  }));
  out.querySelectorAll<HTMLElement>('[data-unhide]').forEach((b) => b.addEventListener('click', async () => {
    delete hidden[b.dataset.unhide!];
    saveHidden();
    await ingest(lastEntries, lastLabel); // загружается снова вместе с вернувшимся словарём
    showDups();
  }));
  const hide = document.getElementById('duphide');
  if (hide) hide.onclick = async () => {
    groups.forEach((g, gi) => {
      const keep = (out.querySelector<HTMLInputElement>(`input[name="dg${gi}"]:checked`)?.value) ?? g[0].id;
      for (const x of g) if (x.id !== keep) hidden[x.id] = x.name;
    });
    saveHidden();
    await ingest(lastEntries, lastLabel);
    showDups();
  };
}

/* ---------- группы: сворачивание, переименование, перетаскивание ---------- */
const dl = $('#dictlist');
const saveRender = () => { saveLayout(lay); renderDicts(); renderScope(); };
/** Переход к статье слова в выбранном словаре (как в GoldenDict). */
function jumpToDict(i: number) {
  const host = out.querySelector<HTMLElement>(`.card .body[data-dict="${i}"]`);
  const card = host?.closest<HTMLElement>('.card');
  if (!card) return;
  useDict(i, true);
  closeDrawer();
  clickedCard = card;
  anchorArticle(sourceOf(card));
  card.classList.remove('flash');
  void card.offsetWidth; // перезапуск анимации
  card.classList.add('flash');
}

dl.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('.rename')) return;
  const pen = t.closest<HTMLElement>('.pen');
  if (pen) { startRename(sources[+pen.dataset.pen!].id); return; }
  const star = t.closest<HTMLElement>('.star');
  if (star) {
    const id = sources[+star.dataset.star!].id;
    if (fav.has(id)) fav.delete(id); else fav.add(id);
    saveFav();
    const wasFavorites=lay.scope===FAV_SCOPE;
    if (lay.scope === FAV_SCOPE && !favCount()) lay.scope = ''; // убрали последний: режим выключается
    saveLayout(lay); renderDicts(); renderScope();
    if(wasFavorites)refreshSearchScope();
    return;
  }
  const row = t.closest<HTMLElement>('.dict');
  if (row && !t.closest('.sw')) { if (have.has(+row.dataset.i!)) jumpToDict(+row.dataset.i!); return; }
  if (t.closest('#favmode')) {
    if (!favCount()) { $('#status').textContent = tr('Отметьте нужные словари звёздочкой ☆ справа от названия.'); return; }
    lay.scope = lay.scope === FAV_SCOPE ? '' : FAV_SCOPE;
    saveLayout(lay); renderDicts(); renderScope();
    refreshSearchScope();
    return;
  }
  const gmv = t.closest<HTMLElement>('[data-gmove]');
  if (gmv) { const gid = gmv.closest<HTMLElement>('.ghead')!.dataset.g!; shiftGroup(lay, gid, +gmv.dataset.gmove! as -1 | 1, visibleGroupIds()); saveRender(); return; }
  const del = t.closest<HTMLElement>('[data-del]');
  if (del) {
    lay.groups = lay.groups.filter((g) => g.id !== del.dataset.del);
    const active=lay.scope===del.dataset.del;
    if(active)lay.scope='';
    saveRender();
    if(active)refreshSearchScope();
    return;
  }
  if (t.closest('#addgrp')) {
    const name = (await requestText(tr('Название новой группы')))?.trim();
    if (name) { lay.groups.push({ id: newGroupId(), name }); saveRender(); }
    return;
  }
  const gh = t.closest<HTMLElement>('.ghead');
  if (gh) { const g = lay.groups.find((x) => x.id === gh.dataset.g); if (g) { g.collapsed = !g.collapsed; saveRender(); } }
});
dl.addEventListener('dblclick', async (e) => {
  const nmEl = (e.target as HTMLElement).closest<HTMLElement>('.dict .nm');
  if (nmEl && !(e.target as HTMLElement).closest('.rename')) { const id = nmEl.closest<HTMLElement>('.dict')!.dataset.id!; startRename(id); return; } // двойной щелчок по названию словаря
  const gh = (e.target as HTMLElement).closest<HTMLElement>('.ghead');
  const g = gh && lay.groups.find((x) => x.id === gh.dataset.g);
  if (!g) return;
  const name = (await requestText(tr('Название группы'), g.name))?.trim();
  if (name) g.name = name;
  saveRender();
});
/** Группы, показанные сейчас в списке (пустые автоматические скрыты). */
function visibleGroupIds(): string[] {
  const idx = new Set(sources.map((s) => s.id));
  return lay.groups
    .filter((g) => !g.id.startsWith('auto:') || lay.order.some((id) => lay.of[id] === g.id && idx.has(id)))
    .map((g) => g.id);
}
let dragId = '';
let dragGroup = '', dropAfter = false;
const clearGroupMarks = () => dl.querySelectorAll('.gover-before,.gover-after').forEach((x) => x.classList.remove('gover-before', 'gover-after'));
dl.addEventListener('dragstart', (e) => {
  const head = (e.target as HTMLElement).closest<HTMLElement>('.ghead');
  if (head && !(e.target as HTMLElement).closest('.dict')) {
    dragGroup = head.dataset.g!;
    e.dataTransfer!.effectAllowed = 'move';
    e.dataTransfer!.setData('text/plain', dragGroup);
    head.classList.add('dragging');
    setTimeout(() => dl.classList.add('gdrag'), 0); // на время переноса списки словарей сворачиваются: видны только группы
    return;
  }
  const row = (e.target as HTMLElement).closest<HTMLElement>('.dict');
  if (!row) return;
  dragId = row.dataset.id!;
  e.dataTransfer!.effectAllowed = 'move';
  e.dataTransfer!.setData('text/plain', dragId);
  row.classList.add('dragging');
});
dl.addEventListener('dragend', () => { dragId = ''; dragGroup = ''; dl.classList.remove('gdrag'); clearGroupMarks(); dl.querySelectorAll('.dragging,.dragover').forEach((x) => x.classList.remove('dragging', 'dragover')); });
dl.addEventListener('dragover', (e) => {
  if (dragGroup) {
    const h = (e.target as HTMLElement).closest<HTMLElement>('.ghead');
    if (!h || h.dataset.g === dragGroup) return;
    e.preventDefault();
    const r = h.getBoundingClientRect();
    dropAfter = e.clientY > r.top + r.height / 2;
    clearGroupMarks();
    h.classList.add(dropAfter ? 'gover-after' : 'gover-before');
    return;
  }
  if (!dragId) return;
  const t = (e.target as HTMLElement).closest<HTMLElement>('.dict,.ghead');
  if (!t) return;
  e.preventDefault();
  dl.querySelectorAll('.dragover').forEach((x) => x !== t && x.classList.remove('dragover'));
  t.classList.add('dragover');
});
dl.addEventListener('drop', (e) => {
  if (dragGroup) {
    const h = (e.target as HTMLElement).closest<HTMLElement>('.ghead');
    if (h) { e.preventDefault(); moveGroup(lay, dragGroup, h.dataset.g!, dropAfter); }
    dragGroup = '';
    dl.classList.remove('gdrag');
    saveRender();
    return;
  }
  if (!dragId) return;
  const t = (e.target as HTMLElement).closest<HTMLElement>('.dict,.ghead');
  if (!t) return;
  e.preventDefault();
  if(!stopSmartAcademic()){dragId='';return;}
  if (t.classList.contains('ghead')) move(lay, dragId, t.dataset.g!, null);
  else if (t.dataset.id !== dragId) move(lay, dragId, lay.of[t.dataset.id!], t.dataset.id!);
  dragId = '';
  saveRender();
  if(lay.scope)refreshSearchScope();
});
function refreshSearchScope(){
  // The field normally clears after Enter. Re-run the displayed word independently
  // of a newer, unsubmitted suggestion and keep private reader words out of history.
  const rerun=!out.hidden&&!!shownWord&&!!out.querySelector('.result:not(.ft),.article-loading');
  if(rerun)void show(shownWord,morphologyQuery||shownWord,undefined,
    shownFromReader?.localReader?{...shownFromReader,scoped:true}:undefined,true,false);
  if(q.value.trim()&&(!rerun||q.value.trim()!==shownWord))void renderSug(rerun);
}
function chooseSearchScope(id:string){
  lay.scope=id;saveLayout(lay);
  for(const button of document.querySelectorAll<HTMLElement>('#scope [data-scope]')){
    const selected=button.dataset.scope===id;
    button.classList.toggle('on',selected);button.setAttribute('aria-pressed',String(selected));
  }
  renderDicts();
  refreshSearchScope();
}
function offerScopeReset(){
  const reset=document.createElement('button');reset.type='button';reset.className='chip';
  const label=$('#scope').dataset.pdScopeLabel;
  reset.textContent=(uiEnglish()?'Search all enabled':'Искать во всех включённых');
  reset.onclick=()=>chooseSearchScope('');
  const sub=out.querySelector('.result .sub')!;
  if(label)sub.prepend(label+' · ');
  sub.after(reset);
}
document.addEventListener('click', (e) => {
  const sc=(e.target as HTMLElement).closest<HTMLElement>('[data-scope]');
  if(sc)chooseSearchScope(sc.dataset.scope!);
});

/* ---------- запасной выбор папки и перетаскивание папки ---------- */
document.body.insertAdjacentHTML('beforeend', '<input type="file" id="fallback" webkitdirectory multiple hidden>');
$<HTMLInputElement>('#fallback').addEventListener('change', async (e) => {
  if (privateMode) return;
  const f = (e.target as HTMLInputElement).files;
  if (f?.length) store.set('src', 'dir');
  if (f?.length) await ingest(fromFileList(f), (f[0] as File & { webkitRelativePath: string }).webkitRelativePath.split('/')[0]);
});
const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
addEventListener('dragover', (e) => { if (!hasFiles(e)) return; e.preventDefault(); document.getElementById('drop')?.classList.add('over'); });
addEventListener('dragleave', () => document.getElementById('drop')?.classList.remove('over'));
addEventListener('drop', async (e) => {
  if (!hasFiles(e)) return; // перетаскивание словарей внутри списка — не загрузка папки
  e.preventDefault();
  if (privateMode) return;
  if(desktop){
    const dt=e.dataTransfer!,file=dt.files[0];
    if(dt.files.length===1&&file&&/\.(pdf|epub|txt)$/i.test(file.name)&&!dt.items[0]?.webkitGetAsEntry()?.isDirectory){
      desktop.drop(file);return;
    }
    desktop.leave();
  }
  activeDirectory=undefined;
  const entries = await fromDrop(e.dataTransfer!);
  store.set('src', 'dir');
  await ingest(entries, 'перетащенная папка');
});
if (!privateMode) {
  $('#diag').onclick = showDiag;
  $('#folder').onclick = () => { if (canPick()) pick(); else dropScreen(); };
  if(desktopMode)$('#cloud').closest('.srow')?.remove();
  else $('#cloud').onclick = () => cloudScreen();
}

/* ---------- ширина боковой панели ---------- */
const SIDE = { min: 220, max: 640, def: 270 };
const clampSide = (w: number) => platinumPreview && window.innerWidth>820 && w<140 ? 64 : Math.round(Math.max(platinumPreview?180:SIDE.min, Math.min(Math.min(SIDE.max, window.innerWidth * 0.6), w)));
function setSide(w: number, save = true) {
  w = clampSide(w);
  if(platinumPreview)document.documentElement.dataset.pdRail=w===64?'collapsed':'expanded';
  document.documentElement.style.setProperty('--side-w', w + 'px');
  $('#resizer').setAttribute('aria-valuenow', String(w));
  if (save) store.set('sidew', String(w));
}
setSide(+store.get('sidew', String(SIDE.def)) || SIDE.def, false);
addEventListener('resize', () => setSide(+store.get('sidew', String(SIDE.def)) || SIDE.def, false));
{
  const rz = $('#resizer');
  const cur = () => parseInt(getComputedStyle(document.documentElement).getPropertyValue('--side-w'), 10) || SIDE.def;
  rz.addEventListener('pointerdown', (e) => {
    rz.setPointerCapture(e.pointerId);
    rz.classList.add('drag');
    document.body.classList.add('resizing');
    e.preventDefault();
  });
  rz.addEventListener('pointermove', (e) => { if (rz.hasPointerCapture(e.pointerId)) setSide(e.clientX, false); });
  const stop = (e: PointerEvent) => {
    if (!rz.hasPointerCapture(e.pointerId)) return;
    rz.releasePointerCapture(e.pointerId);
    rz.classList.remove('drag');
    document.body.classList.remove('resizing');
    setSide(cur()); // сохранить
  };
  rz.addEventListener('pointerup', stop);
  rz.addEventListener('pointercancel', stop);
  rz.addEventListener('dblclick', () => setSide(SIDE.def));
  rz.addEventListener('keydown', (e) => { // с клавиатуры: стрелки, Home — сброс
    if (e.key === 'ArrowLeft') { setSide(platinumPreview&&cur()<=180?64:cur() - 16); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { setSide(platinumPreview&&cur()===64?SIDE.def:cur() + 16); e.preventDefault(); }
    else if (e.key === 'Home') { setSide(SIDE.def); e.preventDefault(); }
  });
}

/* ---------- ширина области с текстом ---------- */
const MAIN = { min: 520, def: 1000 };
const mainEl = document.querySelector('main') as HTMLElement;
let mainW = MAIN.def;
const cellW = () => window.innerWidth <= 820 ? window.innerWidth : window.innerWidth - (parseInt(getComputedStyle(document.documentElement).getPropertyValue('--side-w'), 10) || SIDE.def);
const clampMain = (w: number) => Math.round(Math.max(MAIN.min, Math.min(Math.max(MAIN.min, cellW()), w)));
function placeMainHandles() {
  const r = mainEl.getBoundingClientRect();
  const pad = parseFloat(getComputedStyle(mainEl).paddingLeft) || 0;
  $('#mrzL').style.left = r.left + pad - 4.5 + 'px';
  $('#mrzR').style.left = r.right - pad - 4.5 + 'px';
  for (const h of [$('#mrzL'), $('#mrzR')]) h.setAttribute('aria-valuenow', String(mainW));
}
function setMain(w: number, save = true) {
  mainW = clampMain(w);
  document.documentElement.style.setProperty('--main-w', mainW + 'px');
  if (save) store.set('mainw', String(mainW));
  placeMainHandles();
}
setMain(+store.get('mainw', String(MAIN.def)) || MAIN.def, false);
addEventListener('resize', () => setMain(+store.get('mainw', String(MAIN.def)) || MAIN.def, false));
new ResizeObserver(placeMainHandles).observe(mainEl);
for (const rz of [$('#mrzL'), $('#mrzR')]) {
  const dir = +(rz.dataset.side as string); // −1 левая ручка, +1 правая
  let center = 0;
  rz.addEventListener('pointerdown', (e) => {
    const r = mainEl.getBoundingClientRect();
    center = (r.left + r.right) / 2;
    rz.setPointerCapture(e.pointerId);
    rz.classList.add('drag');
    document.body.classList.add('resizing');
    e.preventDefault();
  });
  rz.addEventListener('pointermove', (e) => {
    if (!rz.hasPointerCapture(e.pointerId)) return;
    const pad = parseFloat(getComputedStyle(mainEl).paddingLeft) || 0;
    setMain(2 * Math.abs(e.clientX - center) + 2 * pad, false);
  });
  const stop = (e: PointerEvent) => {
    if (!rz.hasPointerCapture(e.pointerId)) return;
    rz.releasePointerCapture(e.pointerId);
    rz.classList.remove('drag');
    document.body.classList.remove('resizing');
    setMain(mainW); // сохранить
  };
  rz.addEventListener('pointerup', stop);
  rz.addEventListener('pointercancel', stop);
  rz.addEventListener('dblclick', () => setMain(MAIN.def));
  rz.addEventListener('keydown', (e) => { // стрелки в сторону от текста расширяют, к тексту сужают; Home — сброс
    if (e.key === 'ArrowLeft') { setMain(mainW - dir * 32); e.preventDefault(); }
    else if (e.key === 'ArrowRight') { setMain(mainW + dir * 32); e.preventDefault(); }
    else if (e.key === 'Home') { setMain(MAIN.def); e.preventDefault(); }
  });
}

/* ---------- тема, вид, размер шрифта ---------- */
/** Верхняя планка окна установленного приложения (и адресная строка на телефоне) красится в цвет фона текущей темы. */
function syncChrome() {
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (bg) document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', bg);
}
function setTheme(t: string) {
  document.documentElement.dataset.theme = t;
  store.set('theme', t);
  syncChrome();
  adaptAll();
}
$('#theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
/* ---------- оформление: форма («обычная» или «мягче» с размытием) + палитра ---------- */
interface Look { id: string; name: string; soft: boolean; palette?: string; grad: string; dot: string }
const LOOKS: Look[] = [
  { id: 'classic', name: tr('Обычный'), soft: false, grad: 'linear-gradient(135deg,#f6f5f2,#e8e5de)', dot: '#2f5bea' },
  { id: 'violet', name: tr('Фиолетово-голубой'), soft: true, grad: 'linear-gradient(135deg,#fdeee6,#f1ecfd 55%,#e6f2fb)', dot: '#7a5af5' },
  { id: 'sunset', name: tr('Закат'), soft: true, palette: 'sunset', grad: 'linear-gradient(135deg,#ffe9dc,#ffe1e6 55%,#f6e5ff)', dot: '#e5573d' },
  { id: 'sakura', name: tr('Сакура'), soft: true, palette: 'sakura', grad: 'linear-gradient(135deg,#ffe8f1,#fde9f6 55%,#efe9ff)', dot: '#d6457a' },
  { id: 'ocean', name: tr('Океан'), soft: true, palette: 'ocean', grad: 'linear-gradient(135deg,#e3f2ff,#e2f6fb 55%,#e9f0ff)', dot: '#1383d6' },
  { id: 'forest', name: tr('Лес'), soft: true, palette: 'forest', grad: 'linear-gradient(135deg,#e6f6ea,#e3f4ef 55%,#eaf3df)', dot: '#1f9d6b' },
  { id: 'paper', name: tr('Книга'), soft: false, palette: 'paper', grad: 'linear-gradient(135deg,#f1e8d4,#e6d9bb)', dot: '#a4572b' },
  { id: 'night', name: tr('Ночь'), soft: true, palette: 'night', grad: 'linear-gradient(135deg,#e8e9fb,#8e9bff 45%,#11142e 55%,#0b1024)', dot: '#4c52d6' },
  { id: 'graphite', name: tr('Графит'), soft: false, palette: 'graphite', grad: 'linear-gradient(135deg,#e9eaec,#b9bdc2 50%,#2a2d31)', dot: '#3f6f86' },
];
if(platinumPreview)LOOKS.unshift({id:'platinum',name:'Platinum Dict',soft:false,grad:'linear-gradient(135deg,#eef0f4,#181e1c)',dot:'#a9c5a5'});
let lookId = platinumPreview?platinumPreference('pd-look',store.get('look')||(store.get('style')==='soft'?'violet':'platinum')):store.get('look')||(store.get('style')==='soft'?'violet':'classic'); // раньше было только «обычный» / «мягче»
function setLook(id: string,save=true) {
  const l = LOOKS.find((x) => x.id === id) ?? LOOKS[0];
  lookId = l.id;
  const r = document.documentElement.dataset;
  if (l.soft) r.style = 'soft'; else delete r.style;
  if (l.palette) r.palette = l.palette; else delete r.palette;
  if(platinumPreview)r.pdPalette=l.id==='platinum'?'signature':l.id==='violet'?'soft':l.id;
  if(save){if(platinumPreview)savePlatinumPreference('pd-look',l.id);else if(!privateMode||['classic','violet','sunset','sakura','ocean','forest','paper'].includes(l.id))store.set('look',l.id);}
  document.querySelectorAll<HTMLElement>('#looks .look').forEach((b) => b.classList.toggle('on', b.dataset.look === l.id));
  syncChrome();
}
$('#looks').innerHTML = LOOKS.map((l) => `<button type="button" class="look" data-look="${l.id}"><span class="pv" style="background:${l.grad}"><i style="background:${l.dot}"></i><u></u></span><b>${esc(l.name)}</b></button>`).join('');
$('#looks').addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('.look'); if (b) setLook(b.dataset.look!); });
setLook(lookId,false);
let fs = +store.get('fs', touchUI ? '17' : '19');
function setFs(v: number) { fs = Math.max(14, Math.min(34, v)); document.documentElement.style.setProperty('--fs', fs + 'px'); store.set('fs', String(fs)); }
$('#fsm').onclick = () => setFs(fs - 2);
$('#fsp').onclick = () => setFs(fs + 2);
setFs(fs);

/* ---------- шторка со словарями (телефон) ---------- */
const closeDrawer = () => document.body.classList.remove('drawer');
const toggleDrawer = () => document.body.classList.toggle('drawer');
$('#menubtn').onclick = toggleDrawer;
$('#reader-menu').onclick = toggleDrawer;
const drawerState = () => {
  const open=document.body.classList.contains('drawer');
  const drawerMode=innerWidth<=820||document.querySelector('.workspace')?.getAttribute('data-reader')==='reading';
  for(const button of [$('#menubtn'),$('#reader-menu')])button.setAttribute('aria-expanded',String(open&&drawerMode));
  // The hidden drawer must not be reachable by keyboard. Respect profile overlays.
  const sidebar=document.querySelector<HTMLElement>('body > aside')!;
  sidebar.inert=(drawerMode&&!open)||document.documentElement.classList.contains('profile-overlay');
};
$('#scrim').onclick = closeDrawer;
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
addEventListener('resize', () => { if (innerWidth > 820 && document.querySelector('.workspace')?.getAttribute('data-reader')!=='reading') closeDrawer(); drawerState(); });
new MutationObserver(drawerState).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(drawerState).observe(document.querySelector('.workspace')!,{attributes:true,attributeFilter:['data-reader','data-profile']});
drawerState();

/* ---------- окно настроек ---------- */
const settings = $<HTMLDialogElement>('#settings');
installArticleSettings(settings,{get:()=>fs,set:setFs,initial:touchUI?17:19});
const prepareSettings=groupSettings(settings,privateMode);
function renderSourceRoles() {
  const root=$('#source-roles');
  root.replaceChildren();
  if(!sources.length) {root.textContent=tr('Сначала подключите папку со словарями.');return;}
  for(const [i,source] of sources.entries()) {
    const row=document.createElement('label');
    row.className='source-role-row';
    const name=document.createElement('span');
    name.textContent=dictName(i);
    const select=document.createElement('select');
    select.dataset.sourceRole=source.id;
    select.setAttribute('aria-label',tr('Назначение: ')+name.textContent);
    for(const [role,label] of Object.entries(roleLabels))select.add(new Option(tr(label),role));
    select.value=roleOf(source.id,origName(i));
    select.onchange=()=>{
      const saved=setRole(source.id,select.value as SourceRole);
      if (isThematicSource(source)) refreshThematicMentions();
      $('#source-role-status').textContent=saved?tr('Назначение сохранено.'):tr('Не удалось сохранить назначение в браузере.');
      renderDicts();renderScope();
      refreshSearchScope();
    };
    row.append(name,select);root.append(row);
  }
}
function usageNote() {
  const n = Object.values(usage).reduce((s, v) => s + v, 0);
  $('#usagenote').textContent = n ? `${tr('Учтено обращений: ')}${n}` : tr('Пока пусто. Считаются раскрытия карточек, переходы из списка слева и щелчки внутри статей.');
}
/** Перестраивает открытую статью, чтобы новый порядок карточек был виден сразу. */
function reshow() { if (!out.hidden && shownWord && out.querySelector('.result')) void show(shownWord, shownFromReader ? morphologyQuery : shownWord, undefined, shownFromReader, false, false); }
$('#settingsbtn').onclick = () => {
  closeDrawer();
  usageNote();
  renderSourceRoles();
  $<HTMLInputElement>('#rank').checked = rankOn;
  $<HTMLInputElement>('#unifont').checked = uniFont;
  $<HTMLInputElement>('#unicolor').checked = uniColor;
  prepareSettings();
  settings.showModal();
};
$('#setclose').onclick = () => settings.close();
settings.addEventListener('click', (e) => { if (e.target === settings) settings.close(); }); // щелчок по затемнённому фону
for (const id of ['#folder', '#cloud', '#diag']) $(id)?.addEventListener('click', () => settings.close()); // они открывают свои экраны
$('#unifont').addEventListener('change', (e) => {
  uniFont = (e.target as HTMLInputElement).checked;
  store.set('unifont', uniFont ? '1' : '');
  reshow();
});
$('#unicolor').addEventListener('change', (e) => {
  uniColor = (e.target as HTMLInputElement).checked;
  store.set('unicolor', uniColor ? '1' : '');
  reshow();
});
$('#rank').addEventListener('change', (e) => {
  rankOn = (e.target as HTMLInputElement).checked;
  store.set('rank', rankOn ? '1' : '');
  reshow();
});
$('#resetusage').onclick = () => {
  for (const k of Object.keys(usage)) delete usage[k];
  store.set('usage', '{}');
  usageNote();
  if (rankOn) reshow();
};
$('#dups').onclick = () => { settings.close(); closeDrawer(); showDups(); };
$('#smart-library-settings').onclick = () => { settings.close(); closeDrawer(); library.openSmart(); };
$('#storage-settings').onclick=()=>{settings.close();closeDrawer();storageManager?.open();};
$('#resetsizes').onclick = () => { setSide(SIDE.def); setMain(MAIN.def); };

// служба кэширования только в собранной версии (в разработке мешает перезагрузке)
if (!privateMode && !desktopMode && import.meta.env.PROD && 'serviceWorker' in navigator) {
  void import('./ui/pwa-updates').then(m=>m.registerPwaUpdates()).catch(()=>{});
}

function sourceMeta(i:number){
  const source=sources[i],st=status[i];
  return metadata(source.id,inferredMetadata(source.id,defaultName(i),st?.s==='ready'?st.lang:undefined,roleOf(source.id,origName(i))!=='dictionary'));
}
function libraryRows():LibraryRow[]{
  return sources.map((s,i)=>{
    const st=status[i],m=sourceMeta(i);
    return {id:s.id,name:dictName(i),original:origName(i),protectedName:Object.hasOwn(names,s.id)||folderNames.has(nameKey(s.id)),declared:st?.s==='ready'?st.lang:undefined,format:FMT[s.format]||s.format,folder:s.folder,count:st?.s==='ready'?st.count:undefined,bytes:privateMode ? undefined : [...new Set([s.main,...s.mdd,...Object.values(s.aux)])].reduce((n,f)=>n+f.size,0),status:st?.s||'queued',enabled:enabled[i],favorite:fav.has(s.id),role:roleOf(s.id,origName(i)),meta:m.value,manual:m.manual,canDelete:!!activeDirectory&&typeof (activeDirectory as unknown as {requestPermission?:unknown}).requestPermission==='function'&&!deletingSource&&ready};
  });
}
function applyLibraryChange(){
  refreshThematicMentions();renderDicts();renderScope();
  for(const body of out.querySelectorAll<HTMLElement>('.card .body[data-dict]')){const i=Number(body.dataset.dict),b=body.closest('.card')?.querySelector('header b');if(b&&sources[i])b.textContent=dictName(i);}
  refreshSearchScope();
}
const storageManager=privateMode||desktopMode?undefined:attachStorageManager({
 activeLink:()=>activeCloudLink??'',
 local:()=>lastLabel&&!lastLabel.startsWith('☁ ')?{name:lastLabel,count:sources.length,bytes:lastEntries.reduce((n,e)=>n+e.file.size,0)}:undefined,
 name:(row,link)=>{
  const active=activeCloudLink===link;
  const i=active?sources.findIndex(s=>s.id===row.id):-1;
  return i>=0?dictName(i):names[row.id]||(active?folderNames.get(nameKey(row.id)):undefined)||row.label||smartName(row.id)||row.name.replace(/\.(mdx|dsl(\.dz)?|ifo|slob|bgl|gls)$/i,'');
 },
 busy:()=>cloudSyncing,
 changed:async link=>{
  if(activeCloudLink!==link)return;
  if(!await openCachedCloud(link)){
   mobileSelection=undefined;mobileLoadAttempt=undefined;
   await ingest([],lastLabel.startsWith('☁ ')?lastLabel:'☁ '+tr('Скачанная библиотека'));
   cloudScreen(tr('Нет скачанных словарей. Их можно вернуть в хранилище.'));
  }
 },
 sync:link=>void openCloud(link)
});
if(privateMode||desktopMode)$('#storage-settings').closest('.srow')?.remove();
else {
  const row=document.createElement('div'),title=document.createElement('span'),link=document.createElement('a');
  row.className='srow';
  title.textContent=uiEnglish()?'Eight free dictionaries':'Восемь бесплатных словарей';
  link.className='chip';link.id='starter-guide';link.href='help.html#starter';link.target='_blank';link.rel='noopener';
  link.textContent=uiEnglish()?'View and download (RU)':'Состав и скачивание';
  row.append(title,link);
  $('#folder').closest('.srow')?.before(row);
 const b=document.createElement('button');b.type='button';b.className='chip pd-ui-label';b.id='library-storage';b.textContent=tr('Хранилище');b.onclick=()=>{$<HTMLDialogElement>('#library-dialog').close();storageManager?.open();};
 $<HTMLElement>('#library-dialog .library-close').before(b);
}
const library=attachLibrary($<HTMLDialogElement>('#library-dialog'),libraryRows,{
  rename:renameSource,
  smartApply:(p,selected,groups,academic)=>{if(!ready)return false;const ok=applySmart(p,selected,groups,academic);if(ok){if(lay.scope.startsWith('lib:')&&!collection(lay.scope)){lay.scope='';saveLayout(lay);}applyLibraryChange();}return ok;},
  smartUndo:()=>{const ok=undoSmart();if(ok){if(lay.scope.startsWith('lib:')&&!collection(lay.scope)){lay.scope='';saveLayout(lay);}applyLibraryChange();}return ok;},
  smartDuplicates:()=>ready?findDupGroups().map(g=>g.map(x=>x.id)):[],
  prepareDelete:id=>{
    const root=activeDirectory, entries=lastEntries, generation=ingestGeneration;
    if(!root||!ready||deletingSource)throw new Error(tr('Для удаления подключите локальную папку через «Выбрать папку».'));
    const plan=planLocalDeletion(entries,id);
    const current=()=>root===activeDirectory&&entries===lastEntries&&generation===ingestGeneration;
    return {paths:plan.files.map(f=>f.path),retained:plan.retained,run:async()=>{
      if(deletingSource||!current())throw new Error(tr('Библиотека изменилась. Откройте список файлов заново.'));
      deletingSource=true;
      try{
        if(!await askDeletePermission(root))throw new Error(tr('Браузер не разрешил запись в папку.'));
        if(!current())throw new Error(tr('Библиотека изменилась. Удаление отменено.'));
        const result=await executeLocalDeletion(root,plan,current);
        let refreshError='';
        if(current()&&result.removed.length){
          try{await openHandle(root);}catch(e){refreshError=tr(' Не удалось перечитать папку: ')+String(e);}
        }
        const report=(result.removed.length?tr('Удалено файлов: ')+result.removed.length+' — '+result.removed.join('; ')+'. ':tr('Ни один файл не удалён. '))+(result.error?tr('Операция остановлена: ')+result.error+'.':'')+refreshError;
        $('#status').textContent=report;
        return report;
      }finally{deletingSource=false;}
    }};
  },
  inspect:privateMode?undefined:async(sourceId,sampleLimit,signal,progress)=>{
    const generation=thematicGeneration,id=++seq;
    if(generation===undefined||!ready)throw Error('Dictionary unavailable');
    const cancel=()=>engine.post({t:'diagnostic-cancel',id});
    signal.addEventListener('abort',cancel,{once:true});diagnosticProgress.set(id,progress);
    try{
      const response=await engine.call<Extract<Res,{t:'diagnosed'}>>({t:'diagnose',sourceId,generation,id,sampleLimit});
      if(generation!==thematicGeneration)throw Error('Dictionary changed');
      return response.report;
    }finally{diagnosticProgress.delete(id);signal.removeEventListener('abort',cancel);}
  },
  browse:async(id,offset,prefix)=>{
    const generation=thematicGeneration,snapshot=sources;
    if(generation===undefined||!ready)throw new Error(tr('Источники ещё не готовы.'));
    const i=sources.findIndex(s=>s.id===id);if(i<0)throw new Error(tr('Источник не найден.'));
    const response=await call<Extract<Res,{t:'browse'}>>({t:'browse',generation,sourceId:id,offset,prefix,locale:sourceMeta(i).value.from});
    if(snapshot!==sources||generation!==thematicGeneration)throw new Error(tr('Источник изменился.'));
    return response;
  },
  openEntry:async(id,entry,h,current)=>{
    const generation=thematicGeneration,snapshot=sources,articleRequest=++articleSeq;
    if(generation===undefined||!ready)throw new Error(tr('Источники ещё не готовы.'));
    const response=await call<Extract<Res,{t:'source-entry'}>>({t:'source-entry',generation,sourceId:id,entry});
    if(!current()||snapshot!==sources||generation!==thematicGeneration||articleRequest!==articleSeq)throw new Error(tr('Запрос устарел.'));
    frenchProfile.close(false);if(workspace.dataset.reader==='reading')$('#reader-close').click();closeDrawer();
    await show(h,h,undefined,{parts:response.parts,exact:true,current});
    if(!current()||snapshot!==sources||generation!==thematicGeneration||out.querySelector('h1')?.textContent!==h)return;
    const back=document.createElement('button');back.type='button';back.className='chip';back.textContent=tr('← К заголовкам словаря');back.onclick=()=>library.open();
    out.querySelector('.result')?.prepend(back);
  },
  metadata:setMetadata,
  role:(id,role)=>{const saved=setRole(id,role);applyLibraryChange();return saved;},
  roleAuto:id=>{const saved=resetRole(id);applyLibraryChange();return saved;},
  enabled:(id,on)=>{const i=sources.findIndex(s=>s.id===id);if(i<0)return;enabled[i]=on;if(on)off.delete(id);else off.add(id);store.set('off',JSON.stringify([...off]));applyLibraryChange();},
  favorite:id=>{if(fav.has(id))fav.delete(id);else fav.add(id);saveFav();if(lay.scope===FAV_SCOPE&&!favCount())lay.scope='';saveLayout(lay);applyLibraryChange();},
  duplicates:()=>{frenchProfile.close(false);$('#reader-close').click();closeDrawer();showDups();},
  activate:id=>{if(collection(id))chooseSearchScope(id);},
  collectionsChanged:()=>{
    const active=lay.scope.startsWith('lib:');
    if(active&&!collection(lay.scope)){lay.scope='';saveLayout(lay);}
    renderScope();
    if(active){
      renderDicts();refreshThematicMentions();
      // Recompute any visible/pending result using the current scope, preserving new input.
      refreshSearchScope();
    }
  }
});
async function compareLookup(word:string,language:string):Promise<ConceptResult>{
  const snapshot=sources, available=normalMask().map((on,i)=>on&&status[i]?.s==='ready'&&(()=>{const m=sourceMeta(i).value;return m.from===language||!!m.bidirectional&&m.to===language;})());
  const searched=available.filter(Boolean).length;
  if(!ready)return {articles:[],searched,unavailable:true};
  if(!searched)return {articles:[],searched};
  const found=await article(word,available,true);
  if(snapshot!==sources)return {articles:[],searched,unavailable:true};
  return {searched,articles:found.flatMap(part=>part.entries.map(e=>({sourceId:snapshot[part.dict].id,source:dictName(part.dict),heading:e.h,text:articleText(e.html)})))};
}
const concept=attachConceptCompare($<HTMLDialogElement>('#concept-dialog'),compareLookup,(w,localReader)=>{
  frenchProfile.close(false);
  void show(w,w,undefined,localReader?{localReader:true}:undefined);
});
function articleSeed():ConceptSeed|undefined{
  if(out.hidden||!shownWord||!out.querySelector('.result:not(.ft) h1'))return;
  const i=Number(out.dataset.pdCurrentDict??out.querySelector<HTMLElement>('.result > .card .body[data-dict]')?.dataset.dict);
  const m=sources[i]?sourceMeta(i).value:undefined;
  let language=m?.from??(lay.scope.startsWith('auto:')?lay.scope.slice(5):undefined);
  if(m?.bidirectional&&m.from!==m.to){
    const scripts:Record<string,RegExp>={ru:/\p{Script=Cyrillic}/u,grc:/\p{Script=Greek}/u};
    const matches=(code:string)=>(scripts[code]??/\p{Script=Latin}/u).test(shownWord);
    if(matches(m.to)&&!matches(m.from))language=m.to;
    else if(!matches(m.from)||matches(m.to))language=undefined;
  }
  return {word:shownWord,language,localReader:shownFromReader?.localReader};
}
function searchSeed():ConceptSeed|undefined{
  if(readerWord)return {word:readerWord,language:readerWordLanguage,localReader:privateReader};
  const word=q.value.trim();
  if(!word||textMode)return articleSeed();
  const lang=lay.scope.slice('auto:'.length);
  return {word,language:lay.scope.startsWith('auto:')?lang:undefined};
}
function openComparison(fromArticle=false){
  closeDrawer();
  const profile=fromArticle?undefined:frenchProfile.current();
  if(profile)concept.open({...profile,localReader:privateReader&&!!(readerWord||shownFromReader?.localReader)});
  else concept.open(fromArticle?articleSeed():searchSeed());
}
function openAnalysis(fromArticle=false){
  closeDrawer();
  const seed=fromArticle?articleSeed():searchSeed();
  const language=isProfileLanguage(seed?.language)?seed.language:'fr';
  const active=frenchProfile.current();
  if(!fromArticle&&active){$('#fr-language')?.focus();return;}
  const word=(fromArticle||seed?.word===shownWord&&!q.value.trim())?morphologyQuery||seed?.word||'':seed?.word||'';
  if(active?.language===language&&active.word===word){
    $('#fr-panel .fr-search input').focus();return;
  }
  frenchProfile.toggle(word,language,true);
}
function attachArticleActions(heading:HTMLElement){
  const bar=document.createElement('div');bar.className='pd-article-tools';
  heading.before(bar);bar.append(heading);
  const actions=document.createElement('div');bar.append(actions);
  for(const action of ['analyse','compare']){
    const button=document.createElement('button');button.type='button';button.className='chip';button.dataset.articleAction=action;
    button.textContent=action==='analyse'?(uiEnglish()?'Analyse word':'Разбор слова'):tr('Сравнить');
    button.onclick=()=>action==='analyse'?openAnalysis(true):openComparison(true);
    actions.append(button);
  }
}
const profileTriggers=Object.fromEntries(profileLanguages.map(lang=>[lang,$<HTMLButtonElement>('#'+lang+'-open')])) as Record<ProfileLanguage,HTMLButtonElement>;
const tableauLookup:TableauLookup={
  generation:()=>thematicGeneration,
  sources:()=>ready?sources.filter((s,i)=>status[i]?.s==='ready'&&isGrandRobert(s.main.name)).map(s=>({id:s.id,name:dictName(sources.indexOf(s))})):[],
  load:async id=>{const generation=thematicGeneration;if(generation===undefined)throw Error(tr('Словари не готовы.'));const r=await call<Extract<Res,{t:'robert-tableaux'}>>({t:'robert-tableaux',generation,sourceId:id});if(generation!==thematicGeneration)throw Error(tr('Источник изменился.'));return r.index;},
  open:async(id,entry,h,title,generation,current)=>{
    if(generation!==thematicGeneration||!current())throw Error(tr('Источник изменился.'));
    const request=++articleSeq;
    const r=await call<Extract<Res,{t:'source-entry'}>>({t:'source-entry',generation,sourceId:id,entry});
    if(generation!==thematicGeneration||request!==articleSeq||!current())return;
    if(r.parts[0]?.entries[0]?.h!==h)throw Error(tr('Заголовок изменился.'));
    frenchProfile.close(false);if(workspace.dataset.reader==='reading')$('#reader-close').click();
    await show(h,h,undefined,{parts:r.parts,exact:true,current:()=>generation===thematicGeneration});
    if(generation!==thematicGeneration||out.querySelector('h1')?.textContent!==h)return;
    const back=document.createElement('button');back.type='button';back.className='chip';back.textContent='← Tableaux · '+title;
    back.onclick=()=>{if(generation===thematicGeneration)frenchProfile.openTableaux({id,title});};
    out.querySelector('.result')?.prepend(back);
  }
};
const frenchProfile = attachProfile($('#fr-panel'),profileTriggers,(lemma,query)=>{void show(lemma,query);},lookupThesauri,thematicLookup,lookupEnglishUsage,tableauLookup,privateMode);
for(const lang of profileLanguages)profileTriggers[lang].onclick=()=>frenchProfile.toggle(readerWord || q.value.trim() || morphologyQuery,lang);
function initializeReader(){
 return attachReader(lookupFromReader,()=>frenchProfile.close(false),resetReaderLookup,privateReader,
   platinumPreview&&!privateMode?(draft,added)=>flashcards?.fromReading(draft,added):undefined,
   scope=>flashcards?.practiceFragment(scope)??false
 ).then(controller=>{readerController=controller;refreshHome();return controller;});
}
let readerStarting:ReturnType<typeof initializeReader>|undefined;
async function openPrivateReader(id?:string){
 if(!privateReader)return;
 const trigger=$<HTMLButtonElement>('#reader-open');
 if(readerStarting&&!readerController)return;
 if(readerController){await readerController.openDocument(id);return;}
 trigger.disabled=true;
 try{
   readerStarting=initializeReader();
   const controller=await readerStarting;
   await controller.openDocument(id);
 }catch(error){
   $('#status').textContent=tr('Не удалось открыть читалку. Перезагрузите страницу: ')+String(error);
   // A partially attached reader must not be initialized twice.
 }finally{trigger.disabled=!readerController;}
}
if(!privateMode)void (readerStarting=initializeReader()).catch(error=>console.error('Reader initialization failed',error));
else if(privateReader)$('#reader-open').onclick=()=>void openPrivateReader();
window.addEventListener('reader-home-changed',refreshHome);
window.addEventListener('storage',e=>{if(isReaderStorageEvent(e.key))refreshHome();});
$('#home-button').onclick=goHome;
$('#brand-home').onclick=goHome;
const workspace=document.querySelector<HTMLElement>('.workspace')!;
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-workspace-action]')){
  button.onclick=()=>{
    switch(button.dataset.workspaceAction){
      case 'dictionary':frenchProfile.close(false);$('#reader-close').click();closeDrawer();if(!q.disabled)q.focus();break;
      case 'reader':frenchProfile.close(false);if(workspace.dataset.reader!=='reading')$('#reader-open').click();break;
      case 'fr':case 'de':case 'en':case 'la':case 'grc':frenchProfile.toggle(readerWord||q.value.trim()||morphologyQuery,button.dataset.workspaceAction);break;
      case 'library':frenchProfile.close(false);closeDrawer();library.open();break;
      case 'compare':openComparison();break;
    }
  };
}
const syncWorkspace=()=>{
  const active=workspace.dataset.reader!=='reading'&&workspace.dataset.profile==='dictionary';
  for(const button of document.querySelectorAll('[data-workspace-action=dictionary]'))button.setAttribute('aria-pressed',String(active));
};
new MutationObserver(syncWorkspace).observe(workspace,{attributes:true,attributeFilter:['data-reader','data-profile']});syncWorkspace();

if (privateMode) {
  for (const control of document.querySelectorAll<HTMLButtonElement>(
    '#folder,#cloud,#diag,#dups,.library-duplicates,#mode,input[type=file]:not(#reader-panel *)'+(privateReader?'':',#reader-open,[data-workspace-action=reader],#reader-panel input[type=file]'))) {
    control.disabled = true;
    control.title = tr('Недоступно в серверной версии');
  }

}
async function openCardSource(c:Flashcard){
 const location=readingLocation(c.sourceId);
 if(location){
   if(privateMode||c.entryId===undefined||!await readerController?.openDocument(location.documentId,c.entryId,c.heading))
     throw Error(uiEnglish()?'The text has changed or the book is unavailable.':'Текст изменился или книга недоступна.');
   return;
 }
 const i=sources.findIndex(s=>s.id===c.sourceId),generation=thematicGeneration,snapshot=sources,seq=articleSeq;
 if(i<0||status[i]?.s!=='ready'||generation===undefined||!ready)throw Error(tr('Словарь сейчас недоступен.'));
 const current=()=>generation===thematicGeneration&&snapshot===sources&&seq===articleSeq;
 let parts:ArticlePart[]=[];
 if(c.entryId!==undefined){try{const r=await call<Extract<Res,{t:'source-entry'}>>({t:'source-entry',generation,sourceId:c.sourceId,entry:c.entryId});parts=exactCardParts(r.parts,i,c.heading);}catch{/* catalogue changed; use exact headword */}}
 if(!parts.length)parts=exactCardParts(await article(c.heading,sources.map((_,j)=>j===i),true),i,c.heading);
 if(!current())throw Error(tr('Источник изменился.'));
 if(!parts.length)throw Error(tr('Исходная статья больше не найдена.'));
 frenchProfile.close(false);$('#reader-close').click();closeDrawer();await show(c.heading,c.heading,c.sourceId,{parts,exact:true,current:()=>generation===thematicGeneration&&snapshot===sources});
}
async function openStudyBook(){
 if(privateReader&&!readerController)await (readerStarting??=initializeReader());
 coverage?.open();
}
const flashcards=platinumPreview?installFlashcards(out,id=>sources.some((s,i)=>s.id===id&&status[i]?.s==='ready'),openCardSource,id=>{const i=sources.findIndex(s=>s.id===id);const st=status[i];const lang=catalogueLanguage(id,st?.s==='ready'?st.lang:undefined);return lang==='other'?guessLang(id):lang;},readerAvailable?openStudyBook:undefined):undefined;
const coverage=readerAvailable?attachCoverage({
 remote:privateMode,
 generation:()=>ready?thematicGeneration:undefined,
 indexing:()=>!ready&&sources.length>0,
 cardsAvailable:!!flashcards&&flashcardsAvailable(),
 createCard:flashcardsAvailable()?flashcards?.fromReading:undefined,
 startDeck:flashcardsAvailable()?flashcards?.startDeck:undefined,
 cardArticles:async(generation,ids,word)=>{
   const snapshot=sources;
   const active=snapshot.map((src,i)=>ids.includes(src.id)&&status[i]?.s==='ready');
   if(generation!==thematicGeneration||active.filter(Boolean).length!==ids.length)throw Error('Dictionary changed');
   const parts=await article(word,active,true);
   if(snapshot!==sources||generation!==thematicGeneration)throw Error('Dictionary changed');
   const texts=new Map<string,string[]>();
   for(const p of parts){
    if(!active[p.dict])continue;
    const excerpts:string[]=[];
    for(const entry of p.entries){
     // Failed local reads produce a diagnostic entry without an entryId.
     if(entry.entryId===undefined)continue;
     const body=articleText(entry.html).trim();
     if(body)excerpts.push(body.slice(0,1201));
     if(excerpts.length===4)break;
    }
    if(excerpts.length)texts.set(snapshot[p.dict].id,excerpts);
   }
   return texts;
 },
 sources:()=>{
   if(privateMode&&!catalogue?.coverageAvailable)return [];
   const active=mask();return sources.flatMap((src,i)=>{
    if(status[i]?.s!=='ready')return [];
    const {from:language,to,type,bidirectional}=sourceMeta(i).value;
    return [{id:src.id,name:dictName(i),language,to,type,bidirectional,enabled:active[i]}];
   });},
 library:()=>readerController?.coverageLibrary()??[],
 current:()=>readerController?.coverageCurrent(),
 setLanguage:(id,language)=>readerController?.setCoverageLanguage(id,language)??false,
 readBook:(id,check)=>readerController?readerController.coverageBook(id,check):Promise.reject(Error('Reader not ready')),
 lookup:(generation,sourceIds,words,detail)=>call<Extract<Res,{t:'coverage'}>>({t:'coverage',generation,sourceIds,words,detail}),
 lemmas:coverageLemmas,
 openSection:(id,offset)=>readerController?.openDocument(id,offset)??Promise.resolve(false),
 openWord:async(generation,id,heading,word,card,deck)=>{
   const snapshot=sources,i=snapshot.findIndex(s=>s.id===id);
   if(i<0||generation!==thematicGeneration)throw Error('Dictionary changed');
   const parts=await article(heading,snapshot.map((_,d)=>d===i),true);
   if(snapshot!==sources||generation!==thematicGeneration)throw Error('Dictionary changed');
   if(!parts.length)throw Error('Article unavailable');
   if(card){if(!flashcards)throw Error('Flashcards are available in Platinum mode');flashcards.prepare(parts.flatMap(p=>p.entries.map(e=>({sourceId:id,sourceName:dictName(i),heading:e.h,entryId:e.entryId}))),word,privateMode?'':deck);return;}
   frenchProfile.close(false);$('#reader-close').click();closeDrawer();await show(heading,word,id,{parts,exact:true,localReader:privateReader,current:()=>snapshot===sources&&generation===thematicGeneration});
 }
}):undefined;
const coverageButton=document.getElementById('reader-coverage');
if(coverage&&coverageButton)coverageButton.onclick=()=>coverage.open(true);else coverageButton?.remove();
const coverageClassic=document.getElementById('coverage-open');
if(coverage&&coverageClassic)coverageClassic.onclick=openStudyBook;else coverageClassic?.remove();
renderRecent();
if(!desktopMode)installInterfaceSwitch(platinumPreview);
if(!privateMode&&!desktopMode)installPublicAnalyticsSettings();
installPlatinum(privateMode,()=>{frenchProfile.close(false);$('#reader-close').click();closeDrawer();q.blur();},()=>{closeDrawer();library.openList();},openAnalysis,setDictionariesEnabled,setLook,()=>lookId,card=>{const i=Number(card.querySelector<HTMLElement>('.body')?.dataset.dict);if(!Number.isInteger(i)||!sources[i])return;useDict(i,true);clickedCard=card;closeDrawer();anchorArticle(sourceOf(card));},flashcards,readerAvailable,coverage?openStudyBook:undefined,()=>sources,async(id,offset,quote)=>{
 if(!readerAvailable)return false;
 if(privateReader&&!readerStarting)readerStarting=initializeReader();
 const reader=await readerStarting;
 return !!reader&&await reader.openDocument(id,offset,quote);
});
start();
(window as unknown as { __dbg: object }).__dbg = { show, call, get state() { return { sources, status, enabled, ready, thematicGeneration }; } };
