'use strict';
// Gleiche Datei auf allen Adressen. Programmstände kommen immer von SOURCES (erste erreichbare).
const SOURCES=["https://arena.fuchs-boule.de/", "https://fuchs009.github.io/boule-arena-app/"], SHELL='boule-arena-pwa-shell-', META='boule-arena-loader-meta';
const BASE=new URL('./',self.registration.scope), ROOT=BASE.href;
const HTML_PATHS=new Set(['./','./index.html','./start/','./start'].map(x=>new URL(x,BASE).pathname));
const REQUIRED=['index.html','pwa.js','manifest.webmanifest','icon-192.png','icon-512.png'];
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const keyOf=p=>new URL(p==='index.html'?'./':p,BASE).href;
const metaKey=k=>new URL('__loader/'+k,BASE).href;
async function getMeta(k){const r=await(await caches.open(META)).match(metaKey(k));return r?r.json():null}
async function setMeta(k,v){await(await caches.open(META)).put(metaKey(k),new Response(JSON.stringify(v)))}
async function complete(m){if(!m)return false;const c=await caches.open(SHELL+m.build);return (await Promise.all(REQUIRED.map(p=>c.match(keyOf(p))))).every(Boolean)}
async function load(url){const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),60000);try{const r=await fetch(url,{cache:'no-store',credentials:'omit',signal:ctl.signal});if(!r.ok)throw Error('HTTP '+r.status);return await r.arrayBuffer()}finally{clearTimeout(t)}}
async function stageFrom(src){
 const rel=JSON.parse(new TextDecoder().decode(await load(src+'release.json?t='+Date.now())));
 if(!Number.isInteger(rel.seq)||!/^[0-9.-]{1,30}$/.test(rel.build)||!REQUIRED.every(p=>/^[0-9a-f]{64}$/.test(rel.files?.[p]?.sha256)))throw Error('Update-Beschreibung ungültig');
 const active=await getMeta('active'),ready=await getMeta('ready');
 if(await complete(active)&&rel.seq<=active.seq)return;
 if(await complete(ready)&&rel.seq<=ready.seq)return;
 const name=SHELL+rel.build;
 try{const c=await caches.open(name);
  for(const p of REQUIRED){const b=await load(src+p+'?b='+rel.build);
   if(hex(await crypto.subtle.digest('SHA-256',b))!==rel.files[p].sha256)throw Error('Prüfsumme falsch: '+p);
   await c.put(keyOf(p),new Response(b,{headers:{'Content-Type':rel.files[p].type}}))}
 }catch(e){if(name!==SHELL+active?.build)await caches.delete(name);throw e}
 await setMeta('ready',{build:rel.build,seq:rel.seq});
}
let staging=null;
function stage(){return staging||=(async()=>{let last;for(const s of SOURCES){try{return await stageFrom(s)}catch(e){last=e}}throw last})().finally(()=>staging=null)}
async function activateReady(){const r=await getMeta('ready'),a=await getMeta('active');if(await complete(r)&&(!a||r.seq>a.seq||!await complete(a)))await setMeta('active',r)}
async function cleanup(){const a=await getMeta('active'),r=await getMeta('ready');if(!await complete(a))return;for(const n of await caches.keys())if(n.startsWith(SHELL)&&n!==SHELL+a.build&&n!==SHELL+r?.build)await caches.delete(n)}
async function status(){const a=await getMeta('active'),r=await getMeta('ready');return {ready:await complete(a),build:a?.build,next:a&&r&&r.seq>a.seq&&await complete(r)?r.build:null}}
self.addEventListener('install',e=>e.waitUntil((async()=>{if(!await complete(await getMeta('active'))){await stage();await activateReady()}})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{await cleanup();await self.clients.claim()})()));
self.addEventListener('fetch',e=>{
 const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==BASE.origin)return;
 const nav=q.mode==='navigate'&&HTML_PATHS.has(u.pathname),asset=REQUIRED.some(p=>keyOf(p)===u.href);
 if(nav||asset)e.respondWith((async()=>{const a=await getMeta('active'),hit=a&&await(await caches.open(SHELL+a.build)).match(nav?ROOT:u.href);return hit||fetch(q)})());
});
self.addEventListener('message',e=>{
 const t=e.data?.type,port=e.ports?.[0];
 if(t==='activate-update')return e.waitUntil(self.skipWaiting());
 const job={'check-offline':status,'check-update':async()=>{await stage();return status()},'apply-update':async()=>{await activateReady();await cleanup();return status()}}[t];
 if(job&&port)e.waitUntil(job().then(v=>port.postMessage(v),x=>port.postMessage({error:String(x?.message||x)})));
});
