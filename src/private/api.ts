import {tr} from '../ui/locale';
import {privateRequest} from './request';
import type {ArticlePart, Hit, Req, Res} from '../core/protocol';
import {key} from '../core/normalize';

export interface ServerSource {
  id?: string;
  sourceId: number;
  source: string;
  filename: string;
  format: string;
  count: number;
  lang?: string;
}

interface Row {
  entryId: number;
  headword: string;
  spelling: string;
  sourceId: number;
  source: string;
}
type Article = Row & {html: string};
type RequestOf<T extends Req['t']> = Extract<Req, {t:T}>;
type ResponseOf<T extends Res['t']> = Extract<Res, {t:T}>;
export type SearchMode = 'prefix' | 'exact' | 'spelling';

export class PrivateHttpError extends Error {
  constructor(readonly status: number) { super(tr('Ошибка сервера (HTTP ') + status + ')'); }
}

export class PrivateApi {
  readonly sources: ServerSource[];
  private readonly get: <T>(path: string, params?: URLSearchParams) => Promise<T>;

  private constructor(sources: ServerSource[], get: PrivateApi['get']) {
    this.sources = sources;
    this.get = get;
  }

  static async connect(fetcher: typeof fetch = fetch, countRequests:()=>boolean=()=>false) {
    async function get<T>(path: string, params?: URLSearchParams): Promise<T> {
      const response = await privateRequest('/api/' + path + (params ? '?' + params : ''), {
        mode: 'same-origin', credentials: 'same-origin', redirect: 'error', cache: 'no-store',
        headers: {Accept: 'application/json',...(countRequests()?{'X-Slovar-Counters':'1'}:{})},
      },fetcher);
      if (!response.ok) throw new PrivateHttpError(response.status);
      return response.json();
    }
    const sources = await get<ServerSource[]>('sources');
    if (!Array.isArray(sources) || sources.some(s => !s || !Number.isSafeInteger(s.sourceId)
      || typeof s.source !== 'string' || typeof s.filename !== 'string' || typeof s.format !== 'string'
      || !Number.isSafeInteger(s.count) || s.count < 0)
      || new Set(sources.map(s => s.sourceId)).size !== sources.length)
      throw Error(tr('Некорректный список серверных словарей.'));
    return new PrivateApi(sources, get);
  }

  private scope(enabled: boolean[]) {
    return new Map(this.sources.flatMap((s, i) => enabled[i] ? [[s.sourceId, i] as const] : []));
  }

  async suggest(req: RequestOf<'search'>): Promise<ResponseOf<'search'>> {
    const scope = this.scope(req.enabled);
    if (!scope.size || !key(req.q)) return {t:'search',id:req.id,items:[],fuzzy:false};
    const params = new URLSearchParams({q:req.q,sources:[...scope.keys()].join(',')});
    const result = await this.get<{items:Hit[];fuzzy:boolean}>('suggest',params);
    if (!Array.isArray(result.items) || typeof result.fuzzy!=='boolean') throw Error('Invalid suggestion response');
    const items: Hit[]=[];
    for (const hit of result.items) {
      if (!hit || typeof hit.h!=='string' || typeof hit.k!=='string' || !Array.isArray(hit.dicts)) throw Error('Invalid suggestion');
      const dicts=hit.dicts.flatMap(id=>scope.has(id)?[scope.get(id)!]:[]);
      if (dicts.length) items.push({...hit,dicts:[...new Set(dicts)]});
    }
    return {t:'search',id:req.id,items:items.slice(0,8),fuzzy:result.fuzzy};
  }

  async search(req: RequestOf<'search'>, mode: SearchMode): Promise<ResponseOf<'search'>> {
    const scope = this.scope(req.enabled);
    const hits = new Map<string, Hit>();
    if (scope.size) {
      const params = new URLSearchParams({q:req.q, mode, limit:'50', sources:[...scope.keys()].join(',')});
      for (const row of await this.get<Row[]>('search', params)) {
        const dict = scope.get(row.sourceId);
        if (dict === undefined) continue;
        const hit: Hit = hits.get(row.headword) ?? {h:row.headword, k:key(row.headword), dicts:[]};
        if (!hit.dicts.includes(dict)) hit.dicts.push(dict);
        hits.set(row.headword, hit);
      }
    }
    return {t:'search', id:req.id, items:[...hits.values()], fuzzy:false};
  }

  async article(req: RequestOf<'article'>): Promise<ResponseOf<'article'>> {
    const scope = this.scope(req.enabled);
    const parts = new Map<number, ArticlePart>();
    if (scope.size) {
      const params = new URLSearchParams({q:req.h, sources:[...scope.keys()].join(',')});
      if (req.exact) params.set('exact', '1');
      for (const row of await this.get<Article[]>('lookup', params)) {
        const dict = scope.get(row.sourceId);
        if (dict === undefined) continue;
        const part: ArticlePart = parts.get(dict) ?? {dict, entries:[]};
        part.entries.push({h:row.headword, html:row.html,entryId:row.entryId});
        parts.set(dict, part);
      }
    }
    return {t:'article', id:req.id, parts:[...parts.values()]};
  }

  async resource(req: RequestOf<'resource'>): Promise<ResponseOf<'resource'>> {
    const source=this.sources[req.dict];
    const empty:ResponseOf<'resource'>={t:'resource',id:req.id,mime:'',data:null};
    if(!source||!/\.(?:css|ttf|otf|woff2?)$/i.test(req.name)||req.name.length>1000)return empty;
    try{
      const r=await this.get<{mime:string;base64:string}>('resource',new URLSearchParams({source:String(source.sourceId),name:req.name}));
      if(!['text/css','font/ttf','font/otf','font/woff','font/woff2'].includes(r.mime)||typeof r.base64!=='string'||r.base64.length>12*1024*1024)return empty;
      const decoded=atob(r.base64),bytes=new Uint8Array(decoded.length);
      for(let i=0;i<bytes.length;i++)bytes[i]=decoded.charCodeAt(i);
      return {t:'resource',id:req.id,mime:r.mime,data:bytes.buffer};
    }catch(error){if(error instanceof PrivateHttpError&&error.status===404)return empty;throw error;}
  }

  async browse(req: RequestOf<'browse'>): Promise<ResponseOf<'browse'>> {
    const params = new URLSearchParams({source:req.sourceId, offset:String(req.offset), prefix:req.prefix});
    const page = await this.get<{total:number; items:Pick<Row,'entryId'|'headword'>[]}>('browse', params);
    return {t:'browse', id:req.id, total:page.total, offset:req.offset,
      items:page.items.map(row => ({entry:row.entryId, h:row.headword}))};
  }

  async sourceEntry(req: RequestOf<'source-entry'>): Promise<ResponseOf<'source-entry'>> {
    if (!Number.isSafeInteger(req.entry)) throw Error(tr('Некорректный номер статьи.'));
    const row = await this.get<Article>('article/' + req.entry);
    const dict = this.sources.findIndex(s => s.sourceId === row.sourceId);
    if (row.entryId !== req.entry || dict < 0 || String(row.sourceId) !== req.sourceId)
      throw Error(tr('Статья не принадлежит выбранному словарю.'));
    return {t:'source-entry', id:req.id, parts:[{dict, entries:[{h:row.headword, html:row.html,entryId:row.entryId}]}]};
  }
}
