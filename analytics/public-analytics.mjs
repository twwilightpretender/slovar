// Public client only. Fixed events; never send raw queries or local source metadata.
export const DICTIONARIES=Object.freeze(['gdos','grimm','oed','grand_robert','alain_rey','dwds','bbi','longman_activator','oxford_collocations','collins','tlf','other']);
export const EVENTS=Object.freeze(['app_open','session_start','active_seconds','search_completed','search_submitted','article_view','source_access','language_en','language_fr','language_de','language_ru','language_la','language_grc','language_other','mode_search','mode_library','mode_reader','mode_linguistics','mode_compare','mode_cards','mode_settings','mode_coverage','device_desktop','device_mobile','shell_platinum','shell_classic',...DICTIONARIES.map(x=>'dict_'+x)]);
const allowed=new Set(EVENTS);
export const ID_KEY='pd-public-analytics-id-v2',CONSENT_KEY='pd-public-analytics-consent-v2';
export const validId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
export const countLimit=k=>k==='active_seconds'?120:100;
export function createPublicAnalytics({endpoint,send=globalThis.fetch,storage,privacy=()=>globalThis.navigator?.globalPrivacyControl===true||globalThis.navigator?.doNotTrack==='1',randomId=()=>Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),clock=()=>Date.now(),visible=()=>globalThis.document?.visibilityState!=='hidden',intervalMs=60000}={}){
 let target;try{const u=new URL(endpoint);if(u.protocol==='https:'&&!u.username&&!u.password&&!u.search&&!u.hash)target=u.href;}catch{}
 if(storage===undefined){try{storage=globalThis.localStorage;}catch{}}
 let id,enabled=false,pending=Object.create(null),timer,busy=false,controller,lastTick=0,lastActivity=0,carry=0,lastVisible=false,session=false,disposed=false;
 const get=k=>{try{return storage?.getItem(k);}catch{return null;}};
 const put=(k,v)=>{try{storage?.setItem(k,v);return get(k)===v;}catch{return false;}};
 const remove=k=>{try{storage?.removeItem(k);}catch{}};
 function stop(){enabled=false;id=undefined;pending=Object.create(null);session=false;carry=0;clearInterval(timer);controller?.abort();}
 function allowedNow(){if(!enabled||privacy()||get(CONSENT_KEY)!=='yes'||get(ID_KEY)!==id){stop();if(privacy())remove(ID_KEY);return false;}return true;}
 function add(k,n=1){pending[k]=Math.min(countLimit(k),(pending[k]||0)+n);}
 function tick(){const now=clock();if(!allowedNow())return;const elapsed=Math.max(0,Math.min(60000,now-lastTick,lastActivity+300000-lastTick));if(session&&lastVisible){carry+=elapsed;const seconds=Math.floor(carry/1000);if(seconds){add('active_seconds',seconds);carry-=seconds*1000;}}lastTick=now;lastVisible=visible();}
 function activity(){const now=clock();if(!allowedNow())return false;tick();if(!session||now-lastActivity>=1800000){session=true;add('session_start');}lastActivity=now;return true;}
 async function flush(){if(!allowedNow()||busy)return false;tick();for(const k of Object.keys(pending))if(!pending[k])delete pending[k];if(!Object.keys(pending).length)return false;const counts=pending;pending=Object.create(null);busy=true;const c=new AbortController();controller=c;const timeout=setTimeout(()=>c.abort(),8000);try{const r=await send(target,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version:2,browser:id,counts}),credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store',keepalive:true,signal:c.signal});return r.ok===true;}catch{return false;}finally{clearTimeout(timeout);if(controller===c)controller=undefined;busy=false;}}
 function start(){if(disposed||enabled||!target||privacy()||get(CONSENT_KEY)!=='yes')return false;let existing=get(ID_KEY);if(!validId(existing)){try{existing=randomId();}catch{return false;}if(!validId(existing)||!put(ID_KEY,existing))return false;}id=existing;enabled=true;lastTick=clock();lastActivity=lastTick;lastVisible=visible();add('app_open');activity();timer=setInterval(()=>void flush(),intervalMs);timer.unref?.();return true;}
 function sync(){if(privacy()||get(CONSENT_KEY)!=='yes'){stop();if(privacy())remove(ID_KEY);return false;}if(enabled&&get(ID_KEY)!==id)stop();return enabled||start();}
 return {available:!!target,get enabled(){return enabled;},restore:sync,setEnabled(value){if(value!==true){stop();put(CONSENT_KEY,'no');remove(ID_KEY);return false;}if(disposed||!target||privacy()||!put(CONSENT_KEY,'yes'))return false;return sync();},record(event){if(!allowed.has(event)||event==='active_seconds'||event==='session_start'||event==='app_open'||!activity())return;add(event);},activity,visibilityChanged:tick,flush,sync,dispose(){stop();disposed=true;}};
}
