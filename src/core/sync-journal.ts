// Startup runs before the app reads study data. Hold all old values until
// the whole localStorage mutation has completed, including both FSRS traces.
// Preference keys are relative to the currently active reader generation.
const journal='platinum-sync-undo-v1';
type StorageAPI=Pick<Storage,'getItem'|'setItem'|'removeItem'>;
type Row=[StorageAPI,string,string|null,string|null];
type Item=[boolean,string,string|null];
type Check=(key:string)=>boolean;
function allowed(k:string){
 return /^(?:pd-(?:room-design-v1|word-peak-v1|study-room|cat-name|cat-friendship-v1|cat-life-v1|tutor-v1|sync-lesson-counts-v1)|reader-(?:library|view|known|book-position|bookmarks|shelf)-v1(?::[a-zA-Z0-9-]+)?)$/.test(k);
}
function validated(value:unknown,isStudy:Check):Item[]{
 if(!Array.isArray(value)||!value.every(row=>Array.isArray(row)&&row.length===3&&
  typeof row[0]==='boolean'&&typeof row[1]==='string'&&(row[0]?allowed(row[1]):isStudy(row[1]))&&
  (row[2]===null||typeof row[2]==='string')))throw Error('Invalid sync journal');
 return value;
}
export function recoverSync(store:StorageAPI,reader:StorageAPI,isStudy:Check){
 const raw=store.getItem(journal);
 if(raw===null)return;
 const items=validated(JSON.parse(raw),isStudy);
 for(const [scoped,key] of items)(scoped?reader:store).removeItem(key);
 for(const [scoped,key,old] of items)if(old!==null)(scoped?reader:store).setItem(key,old);
 store.removeItem(journal);
}
export function stageSync(store:StorageAPI,reader:StorageAPI,isStudy:Check,changes:Row[]){
 if(store.getItem(journal)!==null)throw Error('Unfinished sync');
 const before=validated(changes.map(([target,k,old])=>{
  if((target!==store&&target!==reader)||target.getItem(k)!==old)throw Error('busy');
  return [target===reader,k,old];
 }),isStudy);
 if(before.length)store.setItem(journal,JSON.stringify(before));
 return {
  commit:()=>store.removeItem(journal),
  rollback:()=>recoverSync(store,reader,isStudy)
 };
}
