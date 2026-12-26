'use strict';
(()=>{
 const BUILD='2026-12-26.5', HISTORY='boule-arena-pwa-history-v1';
 const standaloneQuery=window.matchMedia?.('(display-mode: standalone)');
 function isStandalone(){return navigator.standalone===true||!!standaloneQuery?.matches}
 function platform(){const ua=navigator.userAgent||'';if(/Android/i.test(ua))return 'android';if(/iPhone|iPad|iPod/i.test(ua)||((navigator.platform==='MacIntel'||/Macintosh/i.test(ua))&&navigator.maxTouchPoints>1))return 'apple';return 'other'}
 const state={platform:platform(),installedThisSession:false,supported:'serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'),online:navigator.onLine,offlineReady:false,waiting:false,canInstall:false,build:BUILD,message:'',history:[]};
 let registration=null,nextBuild=null,installPrompt=null,checking=null,applying=false,probeSerial=0,controllerSeen=!!navigator.serviceWorker?.controller,reloadTimer=0;
 try{const h=JSON.parse(localStorage.getItem(HISTORY)||'[]');if(Array.isArray(h))state.history=h.filter(x=>x&&typeof x.build==='string'&&Number.isFinite(Date.parse(x.at))).slice(-50);if(!state.history.some(x=>x.build===BUILD)){state.history.push({build:BUILD,at:new Date().toISOString()});localStorage.setItem(HISTORY,JSON.stringify(state.history))}}catch{}
 function emit(){window.dispatchEvent(new Event('boule-pwa-state'))}
 function status(){return {...state,standalone:isStandalone(),history:state.history.map(h=>({...h}))}}
 function readyMessage(){return state.offlineReady?(state.online?'Offline bereit.':'Offline bereit · keine Internetverbindung.'):(state.online?'Offline-Einrichtung läuft.':'Einmal online öffnen, um die Offline-Bereitschaft zu prüfen.')}
 function tell(msg){state.message=msg;emit()}
 function markWaiting(){state.waiting=!!nextBuild||!!registration?.waiting;return state.waiting}
 // Fragt den Service Worker; null bei Zeitüberschreitung oder Fehler.
 function ask(type,ms){
   const worker=navigator.serviceWorker?.controller||registration?.active;
   if(!worker)return Promise.resolve(null);
   return new Promise(resolve=>{
    const ch=new MessageChannel(),finish=r=>{clearTimeout(timer);ch.port1.close();resolve(r)},timer=setTimeout(()=>finish(null),ms);
    ch.port1.onmessage=e=>finish(e.data);
    try{worker.postMessage({type},[ch.port2])}catch{finish(null)}
   })
 }
 function take(r){
   // Läuft bereits ein anderer Programmstand im Speicher, genügt ein Neustart der Seite.
   state.offlineReady=!!r?.ready;nextBuild=r?.next||(r?.ready&&r.build!==BUILD?r.build:null);markWaiting();
   tell(state.waiting?'Neues Update steht bereit.':readyMessage())
 }
 async function probe(){
   const n=++probeSerial,r=await ask('check-offline',3000);
   if(n===probeSerial)take(r);return !!r?.ready
 }
 function watch(reg){
   registration=reg;markWaiting();
   reg.addEventListener('updatefound',()=>{let worker=reg.installing;if(!worker)return;worker.addEventListener('statechange',()=>{if(worker.state==='installed'){markWaiting();if(state.waiting)tell('Neues Update steht bereit.');else probe()}if(worker.state==='redundant'&&!state.offlineReady)tell('Offline-Einrichtung noch nicht abgeschlossen. Bitte einmal online öffnen.');})});
   if(state.waiting)tell('Neues Update steht bereit.');else probe();
 }
 async function start(){
   if(!state.supported){tell('Installieren mit Chrome oder Safari über die Internetadresse.');return}
   try{
    const existing=await navigator.serviceWorker.getRegistration('./');
    if(existing){watch(existing);if(state.online&&!state.waiting)check().catch(()=>{});}
    else if(state.online){watch(await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}))}
    else tell(readyMessage());
    if(navigator.storage?.persist&&state.online)navigator.storage.persist().catch(()=>{});
   }catch{if(navigator.serviceWorker.controller)await probe();else tell('Offline-Einrichtung noch nicht bestätigt. Bitte einmal online im normalen Browser öffnen.')}
 }
 async function check(){
   if(checking)return checking;
   if(!state.supported)throw Error('Bitte im normalen Browser öffnen.');
   if(!navigator.onLine){state.online=false;await probe();tell(state.offlineReady?'Offline bereit. Für Updates Internet einschalten.':'Updates benötigen Internet.');return}
   checking=(async()=>{try{tell('Updates werden geprüft …');if(!registration){await start();if(!registration)throw Error('App noch nicht eingerichtet.');}
    // Der Lader selbst ändert sich fast nie; seine Adresse darf auch nicht mehr erreichbar sein.
    if(!registration.waiting)registration.update().catch(()=>{});
    const r=await ask('check-update',240000);probeSerial++;
    if(!r||r.error){await probe();if(!state.waiting)throw Error('Quelle nicht erreichbar')}
    else {take(r);if(!state.waiting)tell(state.offlineReady?'Keine neuen Updates. Offline bereit.':'Programmstand geprüft. Offline-Einrichtung läuft.')}
   }catch{tell(state.offlineReady?'Update-Prüfung derzeit nicht möglich. Die App bleibt offline verfügbar.':'Update-Prüfung derzeit nicht möglich. Bitte später online versuchen.')}finally{checking=null}})();return checking
 }
 async function apply(){
   if(window.bouleTestLab?.status().active)throw Error('Bitte zuerst den lokalen Test beenden.');
   if(!markWaiting())throw Error('Kein neues Update vorhanden.');
   if(applying)return;applying=true;tell('Update wird aktiviert …');
   if(nextBuild){const r=await ask('apply-update',10000);if(!r||r.error){applying=false;tell('Update noch nicht übernommen. Bitte die App schließen und neu öffnen.');throw Error('Bitte die App schließen und neu öffnen.')}}
   if(!registration?.waiting){location.reload();return}
   registration.waiting.postMessage({type:'activate-update'});
   reloadTimer=setTimeout(()=>{if(applying){applying=false;tell('Update noch nicht übernommen. Bitte die App schließen und neu öffnen.')}},12000)
 }
 async function install(){
   if(isStandalone())return;
   if(!installPrompt)throw Error(state.platform==='apple'?'Bitte in Safari „Teilen“ und „Zum Home-Bildschirm“ wählen.':'Bitte in Chrome das Dreipunkt-Menü und dann „Installieren“ wählen.');
   const p=installPrompt;installPrompt=null;state.canInstall=false;emit();await p.prompt();await p.userChoice;
 }
 window.boulePwa=Object.freeze({status,check,apply,install});
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();if(isStandalone())return;installPrompt=e;state.canInstall=true;emit()});
 window.addEventListener('appinstalled',()=>{installPrompt=null;state.canInstall=false;state.installedThisSession=true;emit();probe()});
 if(standaloneQuery?.addEventListener)standaloneQuery.addEventListener('change',emit);else standaloneQuery?.addListener?.(emit);
 if(state.supported)navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applying){clearTimeout(reloadTimer);location.reload();return}if(!controllerSeen){controllerSeen=true;probe()}else{markWaiting();tell('Neuer Programmstand verfügbar. Bitte App nach dem Speichern neu öffnen.')}});
 window.addEventListener('offline',()=>{state.online=false;if(state.supported)probe();else emit()});
 window.addEventListener('online',()=>{state.online=true;if(state.supported){start()}else emit()});
 window.addEventListener('pageshow',()=>{emit();if(state.supported)probe()});
 start();
})();
