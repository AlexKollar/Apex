/* sw.js — cache the shell, then last data. Cached data is stamped by the UI, never dressed as live. */
var CACHE='pet-shell-v11';
var SHELL=['./','index.html','css/themes.css','css/pet.css','js/api.js','js/outbox.js','js/shell.js','js/chat.js','js/views.js','manifest.webmanifest','icons/favicon.svg','icons/row-mark.svg','icons/navi-portrait.jpg'];
self.addEventListener('install', function(e){ e.waitUntil(caches.open(CACHE).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); })); });
self.addEventListener('activate', function(e){ e.waitUntil(caches.keys().then(function(ks){ return Promise.all(ks.map(function(k){ return k===CACHE? null : caches.delete(k); })); }).then(function(){ return self.clients.claim(); })); });
self.addEventListener('fetch', function(e){
  var url=new URL(e.request.url);
  if(url.pathname.indexOf('/api/')>=0){
    e.respondWith(fetch(e.request).then(function(r){ var copy=r.clone(); caches.open(CACHE).then(function(c){ c.put(e.request, copy); }); return r; }).catch(function(){ return caches.match(e.request); }));
    return;
  }
  e.respondWith(caches.match(e.request).then(function(m){ return m || fetch(e.request); }));
});
