/* shell.js — app shell: header pill, tab bar, sheets, routing, theme, presence strip polling. */
window.PET = window.PET || {};
PET.current = 'home';
PET.showView = function(name){
  PET.current = name;
  document.querySelectorAll('.view').forEach(function(v){ v.classList.toggle('on', v.id==='view-'+name); });
  document.querySelectorAll('nav.tabs [data-nav]').forEach(function(b){
    var map={home:'home',chat:'chat',persona:'navi',rag:'navi',row:'navi',navifeed:'navi',wire:'casework',cases:'casework',case:'casework',dossier:'casework',vault:'casework'};
    b.classList.toggle('on', b.getAttribute('data-nav')===(map[name]||name));
  });
  document.getElementById('presence-strip').classList.toggle('on', name==='chat');
  var fn = PET.views && PET.views[name]; if(fn) fn();
  var m=document.getElementById('main'); if(m) m.scrollTop=0;
  window.scrollTo(0,0);
};
PET.openSheet = function(id){ document.getElementById(id).classList.add('on'); };
PET.closeSheet = function(id){ document.getElementById(id).classList.remove('on'); };
PET.closeSheets = function(){ document.querySelectorAll('.sheet.on').forEach(function(s){ s.classList.remove('on'); }); };
PET.applyTheme = function(theme){
  PET.state.theme = theme; document.documentElement.setAttribute('data-theme', theme);
  try{ localStorage.setItem('pet-theme', theme); }catch(e){}
};
PET.refreshPill = function(){
  var pill=document.getElementById('conn-pill'); var label=document.getElementById('conn-label'); var img=document.getElementById('conn-icon');
  if(!navigator.onLine){ pill.className='pill off'; label.textContent='Offline'; img.src='icons/conn-offline.svg'; return; }
  PET.get('/api/presence').then(function(p){
    PET.state.presence=p; PET.renderPresenceStrip();
    var route=(PET.state.session && PET.state.session.route)||'';
    if(route==='home' || (p.engine && p.engine.state==='remote')){ pill.className='pill home'; label.textContent='Home'; img.src='icons/conn-routed-home.svg'; }
    else { pill.className='pill'; label.textContent='Here'; img.src='icons/conn-here.svg'; }
  }).catch(function(){ pill.className='pill off'; label.textContent='Offline'; img.src='icons/conn-offline.svg'; var d=document.getElementById('presence-dot'); if(d){ d.classList.remove('live'); d.title='Navi is not reachable right now.'; } });
};
PET.renderPresenceStrip = function(){
  var p=PET.state.presence; if(!p) return;
  var el=document.getElementById('presence-line'); if(el) el.textContent = p.status||'';
  /* The dot is honest: it lights only when the presence payload —
     composed from the engine health this bridge just read — says
     the engine is serving. Anything else leaves it hollow. */
  var dot=document.getElementById('presence-dot');
  if(dot){
    var live = !!(p.engine && p.engine.state==='serving');
    dot.classList.toggle('live', live);
    dot.title = live ? 'Navi is live — the house engine is answering.'
                     : 'Navi is not reachable right now.';
  }
  var m=document.getElementById('presence-music');
  if(m){ m.textContent = p.music ? ((p.music.playing?'♪ ':'')+p.music.title+' — '+p.music.artist) : ''; }
};
PET.signOut = function(){ PET.post('/api/signout').catch(function(){}).then(function(){ PET.showLogin(''); }); };
PET.boot = function(){
  var saved='nocturne-row'; try{ saved=localStorage.getItem('pet-theme')||saved; }catch(e){}
  PET.applyTheme(saved);
  document.querySelectorAll('nav.tabs [data-nav]').forEach(function(b){
    b.addEventListener('click', function(){
      var n=b.getAttribute('data-nav');
      if(n==='navi'){ PET.openSheet('sheet-navi'); return; }
      if(n==='casework'){ PET.openSheet('sheet-casework'); return; }
      if(n==='more'){ PET.openSheet('sheet-more'); return; }
      PET.showView(n);
    });
  });
  document.querySelectorAll('[data-goto]').forEach(function(b){
    b.addEventListener('click', function(){ PET.closeSheets(); PET.showView(b.getAttribute('data-goto')); });
  });
  document.querySelectorAll('.sheet .scrim').forEach(function(s){ s.addEventListener('click', PET.closeSheets); });
  document.getElementById('signout-btn').addEventListener('click', PET.signOut);
  window.addEventListener('online', PET.refreshPill); window.addEventListener('offline', PET.refreshPill);
  PET.get('/api/session').then(function(s){
    PET.state.session=s; PET.hideLogin();
    document.getElementById('account-name').textContent = (s.account&&(s.account.name||s.account.username))||'';
    PET.get('/api/settings').then(function(st){ if(st.appearance && st.appearance.theme) PET.applyTheme(st.appearance.theme); }).catch(function(){});
    PET.refreshPill(); PET.showView('home'); PET.outbox.renderBadge(); PET.outbox.flush();
    setInterval(PET.refreshPill, 30000);
  }).catch(function(){ /* 401 already shows login */ });
  if('serviceWorker' in navigator){ navigator.serviceWorker.register('sw.js').catch(function(){}); }
};
document.addEventListener('DOMContentLoaded', PET.boot);
