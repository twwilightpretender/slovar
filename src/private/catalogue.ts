import {tr} from '../ui/locale';
import {browsePageSize} from '../core/protocol';
import type {DictStatus, Req, Res, Source} from '../core/protocol';
import {PrivateApi, PrivateHttpError} from './api';

/** UI identity can follow local layout preferences even when SQL IDs are sparse. */
export class PrivateCatalogue {
  readonly sources: Source[];
  readonly status: DictStatus[];
  private prefixOnly = false;
  private readonly serverIds = new Map<string,string>();

  constructor(private api: PrivateApi, readonly generation: number) {
    this.sources = api.sources.map(row => {
      const id = row.id ?? `private/${row.sourceId}/${row.filename}`;
      if (typeof id !== 'string' || !id || Object.hasOwn(Object.prototype,id) || this.serverIds.has(id))
        throw Error(tr('Некорректный идентификатор серверного словаря.'));
      this.serverIds.set(id, String(row.sourceId));
      // Shared UI only reads the File name. No file handles, blobs from the API or local ingestion.
      return {id, format:row.format, folder:id.slice(0, Math.max(0,id.lastIndexOf('/'))),
        main:new File([],row.filename,{lastModified:0}), mdd:[], aux:{}, res:{}};
    });
    this.status = api.sources.map(row => ({s:'ready', title:row.source, lang:row.lang,
      count:row.count, fromCache:false, ms:0}));
  }

  get coverageAvailable(){return this.api.coverageAvailable;}

  async request(req: Req): Promise<Res> {
    switch (req.t) {
      case 'coverage': {
        if(req.generation!==this.generation)throw Error(tr('Источник изменился.'));
        const ids=req.sourceIds.map(id=>{
          const source=this.serverIds.get(id);
          if(!source)throw Error(tr('Источник изменился.'));
          return Number(source);
        });
        return this.api.coverage(req,ids);
      }
      case 'search':
        if (!this.prefixOnly) {
          try { return await this.api.suggest(req); }
          catch (error) {
            if (!(error instanceof PrivateHttpError) || ![404,405].includes(error.status)) throw error;
            this.prefixOnly = true;
          }
        }
        return this.api.search(req,'prefix');
      case 'article': return this.api.article(req);
      case 'resource': return this.api.resource(req);
      case 'browse':
      case 'source-entry': {
        const sourceId = this.serverIds.get(req.sourceId);
        if (!sourceId || req.generation !== this.generation) throw Error(tr('Источник изменился.'));
        if (req.t === 'source-entry') return this.api.sourceEntry({...req,sourceId});
        const page = await this.api.browse({...req,sourceId});
        return {...page,items:page.items.slice(0,browsePageSize)};
      }
      default: throw Error(tr('Операция недоступна на сервере: ') + req.t);
    }
  }
}
