import {tr} from '../ui/locale';

// Check each request because a worker may claim a tab after it opens.
export function privateRequest(path:string, options:RequestInit, fetcher:typeof fetch=fetch){
  if(globalThis.navigator?.serviceWorker?.controller)
    throw Error(tr('Для серверного словаря требуется страница вне области службы офлайн-кэширования.'));
  return fetcher(path,options);
}
