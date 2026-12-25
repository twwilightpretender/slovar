// The same allowlist is used in the renderer and in the native sync broker.
export const groups=['cards','reading','notes','room','tutor'];
export function group(name){
  if(typeof name!=='string')return;
  if(name==='resume'||/^(?:position|bookmark|known)\/[a-z0-9:-]{1,128}$/i.test(name))return 'reading';
  if(/^card\/[a-z0-9:-]{1,128}$/i.test(name))return 'cards';
  if(/^note\/[a-z0-9:-]{1,128}$/i.test(name))return 'notes';
  if(/^room\/(?:design|wood|name|life|bond|peak)$/.test(name))return 'room';
  if(/^tutor\/(?:settings|misses|awards|(?:en|fr|de):(?:sample|[a-f0-9]{64}))$/.test(name))return 'tutor';
}

const vector=v=>Array.isArray(v)&&v.length===3&&v.every(x=>Number.isSafeInteger(x)&&x>=0&&x<=1000000);
const validCounters=v=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.hasOwn(v,'base')&&
  Object.keys(v).length<=256&&Object.entries(v).every(([k,n])=>/^(?:base|[a-f0-9]{64})$/.test(k)&&vector(n));
const maximum=(x,y)=>x.map((v,i)=>Math.max(v,y[i]));
export function total(v){
  if(!validCounters(v))throw Error('Invalid lesson totals');
  return Object.values(v).reduce((a,b)=>a.map((x,i)=>Math.min(1000000,x+b[i])),[0,0,0]);
}
const unique=(a,b)=>[...new Set([...a,...b])].sort();
// Only merge monotone progress or independently attributable completions.
// Divergent grades, notes, settings and mistake lists still need a decision.
export function mergeShared(name,a,b){
  if(name==='room/peak'&&[a,b].every(v=>typeof v==='string'&&/^\d{1,8}$/.test(v)))
    return String(Math.max(Number(a),Number(b)));
  if(name==='tutor/awards'&&validCounters(a)&&validCounters(b)){
    const keys=unique(Object.keys(a),Object.keys(b));
    if(keys.length<=256)return Object.fromEntries(keys.map(k=>[k,maximum(a[k]??[0,0,0],b[k]??[0,0,0])]));
  }
  if(/^tutor\/(?:en|de|fr):/.test(name)&&[a,b].every(v=>Array.isArray(v?.read)&&Array.isArray(v.passed)&&typeof v.last==='string')){
    const read=unique(a.read,b.read),passed=unique(a.passed,b.passed);
    if(read.length>2048||passed.length>2048)return;
    const last=[a.last,b.last].filter(x=>x&&!passed.includes(x)).sort()[0]||'';
    return {read,passed,last};
  }
  if(name==='room/bond'&&[a,b].every(v=>Number.isInteger(v?.points)&&typeof v.day==='string'&&Number.isInteger(v.gestures))){
    const day=a.day>b.day?a.day:b.day;
    return {points:Math.max(a.points,b.points),day,gestures:(a.day===day?a.gestures:0)|(b.day===day?b.gestures:0)};
  }
}
