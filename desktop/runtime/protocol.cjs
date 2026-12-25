'use strict';
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {readFileSync}=require('node:fs');
const {createHash}=require('node:crypto');
const home='https://platinum.invalid/';
function local(u){
  return u.protocol==='https:'&&u.host==='platinum.invalid'&&!u.password&&!u.username;
}
function isMain(url){
  try{const u=new URL(url);return local(u)&&['/','/index.html'].includes(u.pathname);}
  catch{return false;}
}
function staticPath(base,pathname){
  const name=decodeURIComponent(pathname).slice(1)||'index.html';
  if(name.split('/').some(part=>!part||part.startsWith('.')||/[\\:\x00-\x1f]/.test(part)))return;
  const file=path.resolve(base,name);
  if(!file.startsWith(base+path.sep))return;
  return file;
}
function route(base,library,fetchFile) {
  // Only the bundled, immutable bootstrap script may run inline.
  const source=readFileSync(path.join(base,'index.html'),'utf8');
  const bootstrap=source.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  if(!bootstrap)throw Error('Missing local application shell');
  const hash=createHash('sha256').update(bootstrap.replaceAll('\r\n','\n')).digest('base64');
  const policy=`default-src 'none'; script-src 'self' 'sha256-${hash}' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; font-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'`;
  return async request=>{
    try {
      const url=new URL(request.url);
      if(!local(url)||request.method!=='GET')return new Response(null,{status:403});
      if(url.pathname.startsWith('/_read/')){
        return await library.read(url.pathname.slice(7),url.searchParams.get('start'),url.searchParams.get('end'));
      }
      const file=staticPath(base,url.pathname);
      if(!file||url.pathname==='/sw.js')return new Response(null,{status:404});
      const raw=await fetchFile(pathToFileURL(file).href);
      const headers=new Headers(raw.headers);
      if(/\.html$/i.test(file))headers.set('Content-Security-Policy',policy);
      headers.set('Cache-Control','no-store');
      headers.set('X-Content-Type-Options','nosniff');
      if(/\.m?js$/i.test(file))headers.set('Content-Type','text/javascript; charset=utf-8');
      if(file.endsWith('.wasm'))headers.set('Content-Type','application/wasm');
      return new Response(raw.body,{status:raw.status,headers});
    }catch{return new Response(null,{status:404});}
  };
}
module.exports={route,home,isMain,staticPath};
