import { analyse, verbTags, setFolder } from './fr';
self.onmessage = async (e: MessageEvent<{id:number; base:string; query:string; tags:boolean}>) => {
  const {id, base, query, tags} = e.data;
  try {
    setFolder(base);
    self.postMessage({id, value: tags ? await verbTags(query) : await analyse(query)});
  } catch (error) { self.postMessage({id,error:String(error)}); }
};
