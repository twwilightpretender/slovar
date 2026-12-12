export const EVENTS:readonly string[];
export const DICTIONARIES:readonly string[];
export const BASIC_KEY:string;
export const ID_KEY:string;
export const CONSENT_KEY:string;
export function createPublicAnalytics(opts:{endpoint?:string;send?:typeof fetch;storage?:Storage;privacy?:()=>boolean;randomId?:()=>string;clock?:()=>number;visible?:()=>boolean;intervalMs?:number;defaultBasic?:boolean}):{
 readonly available:boolean;readonly enabled:boolean;readonly uniqueEnabled:boolean;setBasicEnabled(value:boolean):boolean;restore():boolean;setEnabled(value:boolean):boolean;record(event:string):void;activity():boolean;visibilityChanged():void;flush():Promise<boolean>;sync():boolean;dispose():void;
};
