/** Описание словаря, найденного в папке пользователя. */
export interface Source {
  id: string; // относительный путь основного файла
  format: string; // 'mdx' | 'dsl' | 'stardict' | 'slob' | 'bgl' | 'gls'
  folder: string; // папка внутри выбранной (для подписи)
  main: File;
  mdd: File[]; // ресурсы MDict
  aux: Record<string, File>; // соседние файлы по суффиксу (StarDict: idx, dict.dz, syn …; DSL: files.zip)
  res: Record<string, File>; // файлы-ресурсы рядом со словарём (css, картинки, звук) по пути относительно его папки, в нижнем регистре
}

export type DictStatus =
  | { s: 'queued' }
  | { s: 'indexing'; done: number; total: number }
  | { s: 'ready'; count: number; fromCache: boolean; ms: number; title: string; lang?: string }
  | { s: 'skipped'; reason: string }
  | { s: 'error'; reason: string };

export interface Hit {
  h: string; // заголовок как в словаре
  k: string; // ключ поиска
  dicts: number[]; // индексы словарей (в порядке load)
  form?: string; // найдено по этой форме слова (êtes → être): заголовок h — её исходная форма
  mk?: string; // ключ, по которому найдено (служебное)
}

/** Фрагмент статьи: куски текста, у найденных h = 1; l/r — обрезано слева/справа. */
export interface FtSnippet { segs: [string, 0 | 1][]; l: boolean; r: boolean }
export interface FtHit {
  dict: number;
  i: number; // номер статьи в словаре
  h: string; // заголовок
  sn: FtSnippet[]; // фрагменты с найденным
}

export interface ArticlePart {
  dict: number;
  entries: { h: string; html: string; entryId?:number }[];
  more?:{loaded:number;total:number};
}

export interface ThematicEntry {
  generation: number;
  sourceId: string;
  entry: number;
}
export interface ThematicHit extends ThematicEntry {
  kind?: 'dornseiff';
  heading: string;
  snippet: { before: string; match: string; after: string };
}

import type {TableauIndex} from './robert-tableaux';

import type {LexResult} from './renaissance';
export const browsePageSize = 80;

import type {DiagnosticReport} from './dictionary-diagnostics';
export type Req =
  | {t:'diagnose';id:number;generation:number;sourceId:string;sampleLimit:number}
  | {t:'diagnostic-cancel';id:number}
  | {t:'coverage';id:number;generation:number;sourceIds:string[];words:{word:string;lemmas?:string[]}[];detail?:boolean}
  | {t:'lex-index';id:number;generation:number;sourceId:string;key:string}
  | { t: 'robert-tableaux'; id: number; generation:number; sourceId:string }
  | { t: 'load'; id: number; sources: Source[] }
  | { t: 'browse'; id: number; generation: number; sourceId: string; offset: number; prefix: string; locale: string }
  | { t: 'source-entry'; id: number; generation: number; sourceId: string; entry: number }
  | { t: 'search'; id: number; q: string; enabled: boolean[] }
  | { t: 'article'; id: number; h: string; enabled: boolean[]; exact?: boolean; limit?:number }
  | { t: 'thematic-search'; id: number; generation: number; q: string; sourceIds: string[] }
  | ({ t: 'thematic-article'; id: number } & ThematicEntry)
  | { t: 'resource'; id: number; dict: number; name: string }
  | { t: 'stats'; id: number }
  | { t: 'clear'; id: number }
  | { t: 'ftsearch'; id: number; q: string; all: boolean; enabled: boolean[]; order: number[] }
  | { t: 'ftcancel'; id: number };

export type Res =
  | {t:'diagnosed';id:number;report:DiagnosticReport}
  | {t:'diagnostic-progress';id:number;phase:'index'|'articles';done:number;total:number}
  | {t:'coverage';id:number;matches:Uint8Array;headings?:string[]}
  | {t:'lex-index';id:number;result:LexResult}
  | { t: 'robert-tableaux'; id:number; index:TableauIndex }
  | { t: 'dict'; idx: number; status: DictStatus }
  | { t: 'loaded'; id: number; total: number; ms: number; phases: { readers: number; keys: number; sort: number; merged?: number } }
  | { t: 'browse'; id: number; total: number; offset: number; items: {entry:number; h:string}[] }
  | { t: 'source-entry'; id: number; parts: ArticlePart[] }
  | { t: 'search'; id: number; items: Hit[]; fuzzy: boolean }
  | { t: 'article'; id: number; parts: ArticlePart[] }
  | { t: 'thematic-search'; id: number; hits: ThematicHit[] }
  | { t: 'thematic-article'; id: number; article: { heading: string; text: string; kind?: 'dornseiff' } | null }
  | { t: 'resource'; id: number; mime: string; data: ArrayBuffer | null }
  | { t: 'stats'; id: number; heapMB: number; entries: number; dicts: number }
  | { t: 'cleared'; id: number }
  | { t: 'ft'; id: number; hits: FtHit[]; dict: number; dictNo: number; dictCount: number; done: number; total: number; scanned: number; finished?: boolean; stopped?: boolean; capped?: boolean }
  | { t: 'fail'; id: number; message: string };
