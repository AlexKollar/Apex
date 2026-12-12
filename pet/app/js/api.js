/* api.js — fetch wrapper, session, cached-data stamping. Cookie auth; 401 shows login. */
window.PET = window.PET || {};
PET.state = { session:null, presence:null, online:navigator.onLine, theme:'nocturne-row' };
PET.cache = {
  get:function(k){ try{ var v=JSON.parse(localStorage.getItem('pet-cache-'+k)||'null'); return v; }catch(e){ return null; } },
  set:function(k,data){ try{ localStorage.setItem('pet-cache-'+k, JSON.stringify({at:Date.now(), data:data})); }catch(e){} },
  age:function(k){ var v=PET.cache.get(k); if(!v) return ''; var s=Math.round((Date.now()-v.at)/1000); return 'Cached · '+s+'s old — not live'; }
};
PET.api = function(path, opts){
  opts = opts || {};
  return fetch(path, {method:opts.method||'GET', credentials:'same-origin',
    headers: opts.body!==undefined ? {'Content-Type':'application/json'} : {},
    body: opts.body!==undefined ? JSON.stringify(opts.body) : undefined})
  .then(function(r){
    if(r.status===401){ PET.showLogin('Your session has ended. Sign in again.'); throw new Error('unauthorized'); }
    var ct=r.headers.get('content-type')||'';
    if(ct.indexOf('audio')===0) return r.blob();
    return r.json().then(function(j){ if(!r.ok && j && j.ok===false) return j; if(!r.ok) throw new Error('HTTP '+r.status); return j; });
  });
};
PET.get = function(p){ return PET.api(p); };
PET.post = function(p,b){ return PET.api(p,{method:'POST', body:b||{}}); };
PET.esc = function(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); };
PET.showLogin = function(msg){ document.getElementById('app').style.display='none'; var l=document.getElementById('login'); l.classList.add('on'); if(msg) document.getElementById('login-err').textContent=msg; };
PET.hideLogin = function(){ document.getElementById('login').classList.remove('on'); document.getElementById('app').style.display=''; };
