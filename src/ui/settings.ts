import {preferenceGet} from '../private/profile-storage';
/** Parse each preference independently; never clear storage on malformed data. */
export function setting<T>(key:string, valid:(value:unknown)=>value is T, fallback:T):T {
  try { const value:unknown=JSON.parse(preferenceGet(key)??'null'); return valid(value)?value:fallback; }
  catch { return fallback; }
}
export const strings=(v:unknown):v is string[]=>Array.isArray(v)&&v.every(x=>typeof x==='string');
export const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export const stringMap=(v:unknown):v is Record<string,string>=>record(v)&&Object.values(v).every(x=>typeof x==='string');
export const numberMap=(v:unknown):v is Record<string,number>=>record(v)&&Object.values(v).every(x=>typeof x==='number'&&Number.isFinite(x)&&x>=0);
