/* views.js — Home, Wire, Row, Cases, Vault, Dossier, Persona, RAG, Profile, Settings, Sync, Backups, About, Docs, Guardian. */
window.PET = window.PET || {}; PET.views = PET.views || {};
function h(tag, cls, text){ var e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
function cardList(el, items, fn){ el.innerHTML=''; (items||[]).forEach(fn); if(!items||!items.length) el.appendChild(h('p','muted','Nothing here yet.')); }
function askFileButtons(item, source){
  var wrap=h('div'); wrap.style.display='flex'; wrap.style.gap='8px'; wrap.style.flexWrap='wrap';
  var a=h('button','','Ask Navi'); a.addEventListener('click', function(){ PET.showView('chat'); var ta=document.getElementById('composer-text'); ta.value='About "'+(item.title||item.id||'')+'": '; ta.focus(); });
  var f=h('button','','File to a case'); f.addEventListener('click', function(){
    PET.get('/api/cases').then(function(r){
      var sel=document.getElementById('file-case-select'); sel.innerHTML='';
      (r.cases||[]).forEach(function(c){ var o=h('option','',c.title); o.value=c.id; sel.appendChild(o); });
      document.getElementById('file-form').onsubmit=function(ev){ ev.preventDefault();
        PET.post('/api/cases/file', {source:source, item:item, caseId:sel.value||undefined}).then(function(res){ document.getElementById('file-msg').textContent = res.ok===false ? (res.reason||'Refused') : 'Filed.'; }); };
      PET.openSheet('sheet-file');
    });
  });
  wrap.appendChild(a); wrap.appendChild(f); return wrap;
}
PET.views.home = function(){
  PET.get('/api/home').then(function(r){
    PET.cache.set('home', r);
    document.getElementById('home-stamp').textContent='';
    document.getElementById('greet-name').textContent = (r.greeting&&r.greeting.name)||'';
    document.getElementById('greet-line').textContent = (r.greeting&&r.greeting.line)||'';
    document.getElementById('greet-brief').textContent = (r.greeting&&r.greeting.brief)||'';
    document.getElementById('day-body').textContent = r.day ? (r.day.date+' — '+((r.day.entries||[]).join(' · ')||'Nothing scheduled')) : '';
    var mk=function(id, items, fmt){ cardList(document.getElementById(id), items, function(it){ var d=h('div',''); d.appendChild(h('div','',fmt(it))); if(it.url){ var a=h('a','','Open'); a.href=it.url; a.target='_blank'; a.rel='noopener'; d.appendChild(a);} document.getElementById(id).appendChild(d); }); };
    mk('home-news', r.cards&&r.cards.news, function(i){return i.title+' — '+(i.source||'');});
    mk('home-cves', r.cards&&r.cards.cves, function(i){return i.id+' '+i.title+' ('+(i.severity||'')+')';});
    mk('home-ctfs', r.cards&&r.cards.ctfs, function(i){return i.title+' — '+(i.at||'');});
    mk('home-bounties', r.cards&&r.cards.bounties, function(i){return i.title+' — '+(i.reward||'');});
    document.getElementById('home-cases').textContent = 'Open cases: '+PET.esc(r.cards&&r.cards.openCases!=null?r.cards.openCases:'—');
    document.getElementById('home-sync').textContent = r.cards&&r.cards.sync ? ('Sync: '+r.cards.sync.state+' · '+(r.cards.sync.last||'')) : '';
    document.getElementById('home-conn').textContent = r.cards&&r.cards.connection ? ('Route: '+r.cards.connection.route+' · Engine: '+r.cards.connection.engine) : '';
    if(r.presence){ PET.state.presence=r.presence; PET.renderPresenceStrip(); }
  }).catch(function(){ var c=PET.cache.get('home'); document.getElementById('home-stamp').textContent = PET.cache.age('home'); if(c) { /* keep last render */ } });
};
/* Wire */
PET.wireTab='news';
PET.views.wire = function(){
  document.querySelectorAll('#wire-seg [data-tab]').forEach(function(b){ b.classList.toggle('on', b.getAttribute('data-tab')===PET.wireTab); });
  PET.get('/api/wire?tab='+encodeURIComponent(PET.wireTab)).then(function(r){
    var el=document.getElementById('wire-list'); el.innerHTML='';
    (r.items||[]).forEach(function(it){
      var d=h('div','card'); d.appendChild(h('h3','',it.title||it.id||it.term||'Item'));
      d.appendChild(h('p','muted',[it.source,it.severity,it.at,it.reward].filter(Boolean).join(' · ')));
      if(it.excerpt||it.summary) d.appendChild(h('p','',it.excerpt||it.summary));
      if(it.url){ var a=h('a','','Open source'); a.href=it.url; a.target='_blank'; a.rel='noopener'; d.appendChild(a); }
      if(PET.wireTab==='watches'){
        var on=(r.watches||[]).indexOf(it.term||it.title)>=0;
        var row=h('div'); row.style.display='flex'; row.style.justifyContent='space-between'; row.style.alignItems='center';
        var sw=h('button','switch'); sw.setAttribute('role','switch'); sw.setAttribute('aria-checked', on?'true':'false'); sw.setAttribute('aria-label','Watch '+(it.term||it.title)); sw.innerHTML='<span class="knob"></span>';
        var msg=h('span','err');
        sw.addEventListener('click', function(){
          var term=it.term||it.title; var want=!(sw.getAttribute('aria-checked')==='true');
          PET.post('/api/wire/watches', {term:term, on:want}).then(function(res){
            if(res && res.ok===false){ msg.textContent=res.reason||'Refused'; }
            /* switch gate: re-read stored truth after flip */
            PET.get('/api/wire?tab=watches').then(function(rr){ var truth=(rr.watches||[]).indexOf(term)>=0; sw.setAttribute('aria-checked', truth?'true':'false'); });
          });
        });
        row.appendChild(sw); row.appendChild(msg); d.appendChild(row);
      }
      d.appendChild(askFileButtons(it,'wire')); el.appendChild(d);
    });
    if(!(r.items||[]).length) el.appendChild(h('p','muted','Nothing here yet.'));
  });
};
/* Row */
PET.views.row = function(){
  PET.get('/api/row').then(function(r){
    var render=function(id, items){ cardList(document.getElementById(id), items, function(it){
      var b=h('button','rowitem'); b.innerHTML='<span class="grow">'+PET.esc(it.title)+'<small>'+PET.esc(it.date||'')+' — '+PET.esc(it.excerpt||'')+'</small></span>';
      b.addEventListener('click', function(){ PET.openArticle(it.slug); }); document.getElementById(id).appendChild(b); }); };
    render('row-dispatches', r.dispatches); render('row-own', r.own);
  });
};
PET.openArticle = function(slug){
  PET.get('/api/row/article?slug='+encodeURIComponent(slug)).then(function(r){
    document.getElementById('article-title').textContent=r.title||''; document.getElementById('article-meta').textContent=r.date||'';
    document.getElementById('article-body').textContent=r.text||'';
    document.getElementById('article-actions').innerHTML=''; document.getElementById('article-actions').appendChild(askFileButtons({slug:slug,title:r.title},'row'));
    PET.openSheet('sheet-article');
  });
};
/* Cases */
PET.currentCase=null;
PET.views.cases = function(){
  PET.get('/api/cases').then(function(r){ cardList(document.getElementById('case-list'), r.cases, function(c){
    var b=h('button','rowitem'); b.innerHTML='<span class="grow">'+PET.esc(c.title)+'<small>'+PET.esc(c.status)+' · '+PET.esc(c.notes||0)+' notes</small></span>';
    b.addEventListener('click', function(){ PET.openCase(c.id); }); document.getElementById('case-list').appendChild(b); }); });
};
PET.openCase = function(id){
  PET.currentCase=id; PET.showView('case');
  PET.get('/api/cases/'+encodeURIComponent(id)).then(function(r){ var c=r.case;
    document.getElementById('case-title').textContent=c.title; document.getElementById('case-meta').textContent=c.status+' · '+(c.summary||'');
    document.getElementById('case-status').value=c.status;
    var tl=document.getElementById('case-timeline'); tl.innerHTML='';
    (c.notes||[]).forEach(function(n){ var d=h('div','msg'); d.innerHTML='<small>'+PET.esc(n.at)+' · '+PET.esc(n.kind||'note')+'</small><div>'+PET.esc(n.text)+'</div>'; tl.appendChild(d); });
    (c.evidence||[]).forEach(function(n){ var d=h('div','msg'); d.innerHTML='<small>Evidence · '+PET.esc(n.at)+'</small><div><b>'+PET.esc(n.title)+'</b> '+PET.esc(n.text)+'</div>'; d.appendChild(askFileButtons(n,'case')); tl.appendChild(d); });
  });
};
/* Vault */
PET.views.vault = function(){
  var q=document.getElementById('vault-q').value||''; var f=document.getElementById('vault-folder').value||'';
  PET.get('/api/vault?q='+encodeURIComponent(q)+'&folder='+encodeURIComponent(f)).then(function(r){
    var fs=document.getElementById('vault-folder'); var cur=fs.value; fs.innerHTML='<option value="">All folders</option>';
    (r.folders||[]).forEach(function(x){ var o=h('option','',x); o.value=x; fs.appendChild(o); }); fs.value=cur;
    cardList(document.getElementById('vault-list'), r.notes, function(n){
      var b=h('button','rowitem'); b.innerHTML='<span class="grow">'+PET.esc(n.title)+'<small>'+PET.esc(n.folder||'')+' · '+PET.esc(n.updated||'')+' — '+PET.esc(n.excerpt||'')+'</small></span>';
      b.addEventListener('click', function(){ PET.openNote(n.id); }); document.getElementById('vault-list').appendChild(b); });
  });
};
PET.openNote = function(id){
  PET.get('/api/vault/notes/'+encodeURIComponent(id)).then(function(r){ var n=r.note||r;
    document.getElementById('note-id').value=n.id||id; document.getElementById('note-title').value=n.title||'';
    document.getElementById('note-folder').value=n.folder||''; document.getElementById('note-text').value=n.text||'';
    document.getElementById('note-actions').innerHTML=''; document.getElementById('note-actions').appendChild(askFileButtons(n,'vault'));
    PET.openSheet('sheet-note');
  });
};
/* Dossier */
PET.views.dossier = function(){
  PET.get('/api/dossier').then(function(r){ var d=r.dossier||{}; var ta=document.getElementById('dossier-json'); ta.value=JSON.stringify(d,null,2); document.getElementById('dossier-updated').textContent=r.updated?('Updated '+r.updated):''; });
};
/* Persona */
PET.views.persona = function(){
  PET.get('/api/persona').then(function(r){
    document.getElementById('soul-text').value=r.soul||''; document.getElementById('memory-text').value=r.memory||'';
    var el=document.getElementById('shard-list'); el.innerHTML='';
    (r.shards||[]).forEach(function(s){
      var d=h('div','card'); d.appendChild(h('h3','',s.name+' ('+s.slug+')'));
      var sw=h('button','switch'); var active=r.active===s.slug; sw.setAttribute('role','switch'); sw.setAttribute('aria-checked',active?'true':'false'); sw.setAttribute('aria-label','Activate '+s.name); sw.innerHTML='<span class="knob"></span>';
      var msg=h('p','err');
      sw.addEventListener('click', function(){
        var want=!(sw.getAttribute('aria-checked')==='true');
        PET.post('/api/persona/shards/active', {slug: want? s.slug : null}).then(function(res){
          if(res && res.ok===false){ msg.textContent=res.reason||'Refused'; }
          PET.get('/api/persona').then(function(rr){ sw.setAttribute('aria-checked', rr.active===s.slug?'true':'false'); });
        });
      });
      var ed=h('button','','Edit'); ed.addEventListener('click', function(){ document.getElementById('shard-slug').value=s.slug; document.getElementById('shard-name').value=s.name; document.getElementById('shard-text').value=s.text||''; PET.openSheet('sheet-shard'); });
      var del=h('button','danger','Delete'); del.addEventListener('click', function(){ PET.post('/api/persona/shards/delete',{slug:s.slug}).then(function(){ PET.views.persona(); }); });
      d.appendChild(sw); d.appendChild(msg); d.appendChild(ed); d.appendChild(del); el.appendChild(d);
    });
  });
};
/* RAG */
PET.views.rag = function(){
  PET.get('/api/rag').then(function(r){ cardList(document.getElementById('rag-list'), r.packs, function(p){
    var d=h('div','card'); d.appendChild(h('h3','',p.name)); d.appendChild(h('p','muted',(p.docs||0)+' docs · '+(p.chars||0)+' chars'));
    var del=h('button','danger','Delete pack'); del.addEventListener('click', function(){ PET.post('/api/rag/packs/delete',{id:p.id}).then(function(){ PET.views.rag(); }); });
    d.appendChild(del); document.getElementById('rag-list').appendChild(d); }); });
};
/* Profile */
PET.views.profile = function(){
  var s=PET.state.session; if(s&&s.account){ document.getElementById('profile-body').textContent=[s.account.name,s.account.username,s.account.email].filter(Boolean).join(' · '); }
  PET.get('/api/persona').then(function(r){ document.getElementById('operator-memory').value=r.operatorMemory||''; });
  PET.get('/api/devices').then(function(r){ cardList(document.getElementById('device-list'), r.devices, function(dv){
    var d=h('div','card'); d.appendChild(h('p','',(dv.id)+(dv.current?' · this device':'')+' · last seen '+(dv.lastSeen||'')));
    if(!dv.current){ var b=h('button','danger','Revoke'); b.addEventListener('click', function(){ PET.post('/api/devices/revoke',{id:dv.id}).then(function(){ PET.views.profile(); }); }); d.appendChild(b); }
    document.getElementById('device-list').appendChild(d); }); });
};
/* Settings — switch gate: POST then RE-READ stored truth */
PET.views.settings = function(){
  PET.get('/api/settings').then(function(r){
    document.getElementById('theme-select').value=(r.appearance&&r.appearance.theme)||'nocturne-row';
    PET.get('/api/voice').then(function(v){ var sel=document.getElementById('voice-select'); sel.innerHTML=''; (v.voices||[]).forEach(function(x){ var o=h('option','',x.name); o.value=x.id; sel.appendChild(o); }); sel.value=v.selected||''; document.getElementById('voice-ready').textContent=v.readiness||''; });
    var np=document.getElementById('notif-push'); np.setAttribute('aria-checked', (r.notifications&&r.notifications.push)?'true':'false');
  });
};
/* Sync / Backups / About / Docs / Guardian */
PET.views.sync = function(){ PET.get('/api/sync').then(function(r){ document.getElementById('sync-body').textContent='State: '+r.state+' · Last: '+(r.last||'')+' · Outbox: '+(r.outbox||0)+' · Home: '+(r.home||''); }); };
PET.views.backups = function(){
  PET.get('/api/backups').then(function(r){
    document.getElementById('backup-body').textContent='Backend: '+(r.backend||'')+' · GitHub: '+((r.github&&r.github.connected)?'connected':'not connected')+' · GitLab grant: '+((r.gitlab&&r.gitlab.grant)||'none');
    document.getElementById('backup-items').textContent = r.items? JSON.stringify(r.items):'';
  });
};
PET.views.about = function(){ PET.get('/api/about').then(function(r){ document.getElementById('about-body').textContent=[r.system,r.version,r.bridge,r.engine].filter(Boolean).join(' · '); }); };
PET.views.docs = function(){ PET.get('/api/docs').then(function(r){ cardList(document.getElementById('docs-list'), r.docs, function(d){
  var b=h('button','rowitem'); b.textContent=d.title||d.name; b.addEventListener('click', function(){ PET.get('/api/docs/'+encodeURIComponent(d.name)).then(function(rr){ document.getElementById('doc-title').textContent=rr.name; document.getElementById('doc-body').textContent=rr.text||''; PET.openSheet('sheet-doc'); }); });
  document.getElementById('docs-list').appendChild(b); }); }); };
PET.views.guardian = function(){ PET.get('/api/guardian').then(function(r){ document.getElementById('guardian-state').textContent='State: '+(r.state||''); cardList(document.getElementById('guardian-events'), r.events, function(e){ var d=h('div','msg'); d.textContent=(e.at||'')+' — '+(e.text||''); document.getElementById('guardian-events').appendChild(d); }); }); };
PET.views.chat = function(){ if(PET.chatId) PET.openChat(PET.chatId); };

document.addEventListener('DOMContentLoaded', function(){
  /* Home pull-to-refresh (phone widths) */
  var startY=null; window.addEventListener('touchstart', function(e){ startY=e.touches[0].clientY; }, {passive:true});
  window.addEventListener('touchend', function(e){ if(startY!=null && window.scrollY===0 && e.changedTouches[0].clientY-startY>90 && window.innerWidth<1024 && PET.current==='home') PET.views.home(); startY=null; }, {passive:true});
  document.getElementById('home-refresh').addEventListener('click', PET.views.home);
  document.querySelectorAll('#wire-seg [data-tab]').forEach(function(b){ b.addEventListener('click', function(){ PET.wireTab=b.getAttribute('data-tab'); PET.views.wire(); }); });
  document.getElementById('case-new').addEventListener('submit', function(ev){ ev.preventDefault(); PET.post('/api/cases',{title:document.getElementById('case-new-title').value}).then(function(){ PET.views.cases(); }); });
  document.getElementById('case-note-form').addEventListener('submit', function(ev){ ev.preventDefault(); var text=document.getElementById('case-note-text').value;
    var el=h('div'); PET.writeOrQueue('case-note', function(){ return PET.post('/api/cases/'+encodeURIComponent(PET.currentCase)+'/notes',{text:text}); }, {caseId:PET.currentCase, text:text}, el).then(function(){ PET.openCase(PET.currentCase); }); });
  document.getElementById('case-status-save').addEventListener('click', function(){ PET.post('/api/cases/'+encodeURIComponent(PET.currentCase)+'/status',{status:document.getElementById('case-status').value}).then(function(){ PET.openCase(PET.currentCase); }); });
  document.getElementById('vault-search-btn').addEventListener('click', PET.views.vault);
  document.getElementById('note-new-btn').addEventListener('click', function(){ document.getElementById('note-id').value=''; document.getElementById('note-title').value=''; document.getElementById('note-text').value=''; document.getElementById('note-folder').value=''; PET.openSheet('sheet-note'); });
  document.getElementById('note-form').addEventListener('submit', function(ev){ ev.preventDefault(); var id=document.getElementById('note-id').value; var payload={title:document.getElementById('note-title').value, text:document.getElementById('note-text').value, folder:document.getElementById('note-folder').value};
    var el=h('div'); var direct=id? function(){ return PET.post('/api/vault/notes/'+encodeURIComponent(id), payload); } : function(){ return PET.post('/api/vault/notes', payload); };
    if(id) payload.id=id;
    PET.writeOrQueue('vault-note', direct, payload, el).then(function(){ PET.closeSheets(); PET.views.vault(); }); });
  document.getElementById('note-delete').addEventListener('click', function(){ var id=document.getElementById('note-id').value; if(id) PET.post('/api/vault/notes/'+encodeURIComponent(id)+'/delete').then(function(){ PET.closeSheets(); PET.views.vault(); }); });
  document.getElementById('dossier-form').addEventListener('submit', function(ev){ ev.preventDefault(); var fields; try{ fields=JSON.parse(document.getElementById('dossier-json').value); }catch(e){ document.getElementById('dossier-msg').textContent='That is not valid JSON.'; return; } PET.post('/api/dossier',{fields:fields}).then(function(r){ document.getElementById('dossier-msg').textContent = r.ok===false?(r.reason||'Refused'):'Saved.'; }); });
  document.getElementById('persona-form').addEventListener('submit', function(ev){ ev.preventDefault(); PET.post('/api/persona',{soul:document.getElementById('soul-text').value, memory:document.getElementById('memory-text').value}).then(function(r){ document.getElementById('persona-msg').textContent = r.ok===false?(r.reason||'Refused'):'Saved.'; }); });
  document.getElementById('shard-form').addEventListener('submit', function(ev){ ev.preventDefault(); PET.post('/api/persona/shards',{slug:document.getElementById('shard-slug').value||undefined, name:document.getElementById('shard-name').value, text:document.getElementById('shard-text').value}).then(function(){ PET.closeSheets(); PET.views.persona(); }); });
  document.getElementById('rag-form').addEventListener('submit', function(ev){ ev.preventDefault(); PET.post('/api/rag/packs',{name:document.getElementById('rag-name').value, text:document.getElementById('rag-text').value}).then(function(){ PET.closeSheets(); PET.views.rag(); }); });
  document.getElementById('operator-form').addEventListener('submit', function(ev){ ev.preventDefault(); PET.post('/api/persona',{operatorMemory:document.getElementById('operator-memory').value}).then(function(r){ document.getElementById('operator-msg').textContent = r.ok===false?(r.reason||'Refused'):'Saved.'; }); });
  /* Settings: theme picker — POST then RE-READ (switch gate) */
  document.getElementById('theme-select').addEventListener('change', function(ev){
    var want=ev.target.value; var msg=document.getElementById('theme-msg'); msg.textContent='';
    PET.post('/api/settings',{section:'appearance', values:{theme:want}}).then(function(res){
      if(res && res.ok===false){ msg.textContent=res.reason||'Refused'; }
      PET.get('/api/settings').then(function(st){ var truth=(st.appearance&&st.appearance.theme)||want; document.getElementById('theme-select').value=truth; PET.applyTheme(truth); });
    });
  });
  document.getElementById('voice-select').addEventListener('change', function(ev){ PET.post('/api/voice/settings',{selected:ev.target.value}).then(function(){ PET.get('/api/settings').then(function(){}); }); });
  document.getElementById('notif-push').addEventListener('click', function(ev){ var sw=ev.currentTarget; var want=!(sw.getAttribute('aria-checked')==='true');
    PET.post('/api/settings',{section:'notifications', values:{push:want}}).then(function(res){ if(res&&res.ok===false) document.getElementById('notif-msg').textContent=res.reason||'Refused';
      PET.get('/api/settings').then(function(st){ sw.setAttribute('aria-checked', (st.notifications&&st.notifications.push)?'true':'false'); }); }); });
  document.getElementById('sync-run').addEventListener('click', function(){ PET.post('/api/sync/run').then(function(){ PET.views.sync(); PET.outbox.flush(); }); });
  document.getElementById('backup-run').addEventListener('click', function(){ PET.post('/api/backups/run').then(function(){ PET.views.backups(); }); });
  document.getElementById('gh-start').addEventListener('click', function(){ PET.post('/api/backups/github/start').then(function(r){ document.getElementById('gh-code').textContent = r.userCode? ('Code: '+r.userCode+' — '+r.verificationUrl):''; }); });
  document.getElementById('gh-poll').addEventListener('click', function(){ PET.post('/api/backups/github/poll').then(function(r){ document.getElementById('gh-code').textContent = r.connected? 'GitHub connected.' : (r.pending? 'Still waiting…' : 'Not connected.'); }); });
  document.getElementById('gh-signout').addEventListener('click', function(){ PET.post('/api/backups/github/signout').then(function(){ PET.views.backups(); }); });
  document.getElementById('gl-grant').addEventListener('click', function(){ PET.get('/api/backups/gitlab/grant/start').then(function(r){ if(r.authorizeUrl) window.open(r.authorizeUrl,'_blank','noopener'); }); });
  document.getElementById('gl-revoke').addEventListener('click', function(){ PET.post('/api/backups/gitlab/grant/revoke').then(function(){ PET.views.backups(); }); });
  document.getElementById('import-preview').addEventListener('click', function(){ PET.post('/api/backups/import/preview').then(function(r){ document.getElementById('import-body').textContent=(r.drift||[]).map(function(d){return d.path+' — '+d.state;}).join('\n')||'No drift.'; }); });
  document.getElementById('import-apply').addEventListener('click', function(){ PET.post('/api/backups/import/apply').then(function(r){ document.getElementById('import-body').textContent='Restored: '+(r.restored||0); }); });
});
