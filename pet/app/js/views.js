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
/* Workstream B: every Wire item — in the Home cards and in the Wire
   view alike — renders as a CARD WITHIN THE CARD: a nested sub-card
   carrying the item's title, a meta line of only the fields that
   exist, and its summary as a unit, with Open as a proper button
   (system styling, 44px target) into the in-app reader. The text
   arrives clean from the bridge's composition point (house.py):
   a CVE's title is its id, once; its summary is the real
   description; no view-side string surgery, no '()' artifacts. */
function itemCard(it, opts){
  opts = opts || {};
  var d = h('div','itemcard');
  d.appendChild(h('h4','', it.title || it.id || 'Item'));
  var meta = [it.source, it.at, it.reward].filter(Boolean).join(' · ');
  if(meta) d.appendChild(h('p','muted', meta));
  if(it.summary) d.appendChild(h('p','', it.summary));
  var row = h('div','itemactions');
  var open = h('button','act','Open');
  open.setAttribute('aria-label', 'Open ' + (it.title || it.id || 'item') + ' in the reader');
  open.addEventListener('click', function(){ PET.openReader(it, opts); });
  row.appendChild(open);
  d.appendChild(row);
  if(opts.cardActions) d.appendChild(askFileButtons(it, 'wire'));
  return d;
}
/* Workstream C: the in-app reader, modeled on the Apex seat's
   reader (app/js/newswire.js wireReaderHtml + wire.py's
   extraction, borrowed through the bridge's own doors): a
   full-screen sheet whose head names the source, whose body is
   the extracted text, and whose foot offers the original. The
   fetch+extract runs server-side through the PET bridge; a
   failure is NAMED in the body and the full-article button still
   stands — never a blank sheet. The reader is a sheet, so
   closing it returns to the view exactly as it stood, scroll
   included (showView is never called). Dispatches ride the Row's
   own door (row/article, vouched for by the Dispatches payload,
   exactly as the seat's openRowReader); CVE items render the
   payload's own detail — the id once, the full description —
   with the NVD record as the full-article target; Row's Own
   posts carry their text with them and need no fetch. */
PET.openReader = function(it, opts){
  opts = opts || {};
  var title = document.getElementById('reader-title');
  var meta = document.getElementById('reader-meta');
  var body = document.getElementById('reader-body');
  var actions = document.getElementById('reader-actions');
  actions.innerHTML = '';
  body.innerHTML = '';
  var fullBtn = function(url, label){
    if(!url) return;
    var a = h('a','act', label);
    a.href = url; a.target = '_blank'; a.rel = 'noopener';
    actions.appendChild(a);
  };
  var setBody = function(paras){
    body.innerHTML = '';
    var clean = (paras || []).filter(function(p){ return String(p || '').trim(); });
    if(!clean.length){ body.appendChild(h('p','muted','Nothing readable came back.')); return; }
    clean.forEach(function(p){ body.appendChild(h('p','', String(p))); });
    body.scrollTop = 0;
  };
  var failBody = function(sentence){
    body.innerHTML = '';
    body.appendChild(h('p','', sentence || 'That article could not be read here.'));
  };
  var loading = function(msg){
    body.innerHTML = ''; body.appendChild(h('p','muted', msg));
  };
  title.textContent = it.title || it.id || 'Article';
  meta.textContent = [it.source, it.at].filter(Boolean).join(' · ');
  PET.openSheet('sheet-reader');
  if(it.id){
    /* a CVE record: the payload's detail IS the reading matter */
    title.textContent = it.id;
    meta.textContent = [it.source || 'NVD', it.at].filter(Boolean).join(' · ')
      + ' · read in PET — the record as the Wire carries it';
    setBody([it.summary || 'No description rides this record.']);
    fullBtn(it.url, 'Open the full record');
    if(opts.ask) actions.appendChild(askFileButtons(it, 'wire'));
    return;
  }
  if(opts.kind === 'dispatch'){
    loading('Reading the Dispatch…');
    fullBtn(it.url, 'Open on the site');
    actions.appendChild(askFileButtons({url: it.url, title: it.title}, 'row'));
    PET.get('/api/row/article?url=' + encodeURIComponent(it.url || '')).then(function(r){
      if(r.ok){
        if(r.title) title.textContent = r.title;
        meta.textContent = ['Nocturne Row', r.date].filter(Boolean).join(' · ')
          + ' · read in PET, extracted from the original';
        setBody((r.paragraphs && r.paragraphs.length) ? r.paragraphs : [r.text]);
      } else {
        failBody(r.error || 'That Dispatch could not be read.');
      }
    }).catch(function(){ failBody('The reader could not reach the bridge for that Dispatch.'); });
    return;
  }
  if(opts.kind === 'post'){
    meta.textContent = ['Row\u2019s Own', it.date].filter(Boolean).join(' · ');
    setBody(String(it.text || it.excerpt || '').split(/\n\s*\n/));
    return;
  }
  /* a Wire story: the seat's extraction, through the bridge */
  loading('Reading…');
  fullBtn(it.url, 'Open the full article');
  if(opts.ask) actions.appendChild(askFileButtons(it, 'wire'));
  PET.get('/api/wire/article?url=' + encodeURIComponent(it.url || '')).then(function(r){
    if(r.ok){
      if(r.title) title.textContent = r.title;
      meta.textContent = [r.source || it.source, r.at || it.at].filter(Boolean).join(' · ')
        + ' · read in PET, extracted from the original';
      setBody(r.paragraphs);
    } else {
      failBody(r.sentence);
    }
  }).catch(function(){ failBody('The reader could not reach the bridge for that article.'); });
};
PET.views.home = function(){
  PET.get('/api/home').then(function(r){
    PET.cache.set('home', r);
    document.getElementById('home-stamp').textContent='';
    document.getElementById('greet-name').textContent = (r.greeting&&r.greeting.name)||'';
    document.getElementById('greet-line').textContent = (r.greeting&&r.greeting.line)||'';
    document.getElementById('greet-brief').textContent = (r.greeting&&r.greeting.brief)||'';
    document.getElementById('day-body').textContent = r.day ? (r.day.date+' — '+((r.day.entries||[]).join(' · ')||'Nothing scheduled')) : '';
    var mk=function(id, items){ var el=document.getElementById(id); el.innerHTML=''; (items||[]).forEach(function(it){ el.appendChild(itemCard(it, {})); }); if(!(items||[]).length) el.appendChild(h('p','muted','Nothing here yet.')); };
    mk('home-news', r.cards&&r.cards.news);
    mk('home-cves', r.cards&&r.cards.cves);
    mk('home-ctfs', r.cards&&r.cards.ctfs);
    mk('home-bounties', r.cards&&r.cards.bounties);
    document.getElementById('home-cases').textContent = 'Open cases: '+PET.esc(r.cards&&r.cards.openCases!=null?r.cards.openCases:'—');
    document.getElementById('home-sync').textContent = r.cards&&r.cards.sync ? ('Sync: '+r.cards.sync.state+' · '+(r.cards.sync.last||'')) : '';
    document.getElementById('home-conn').textContent = r.cards&&r.cards.connection ? ('Route: '+({here:'Here',home:'Home'}[r.cards.connection.route]||'Here')+' · Engine: '+({server:'this host',remote:'your home instance'}[r.cards.connection.engine]||'this host')) : '';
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
      if(PET.wireTab!=='watches'){
        el.appendChild(itemCard(it, {ask:true, cardActions:true}));
        return;
      }
      var d=h('div','card'); d.appendChild(h('h3','',it.title||it.id||it.term||'Item'));
      d.appendChild(h('p','muted',[it.source,it.at,it.reward].filter(Boolean).join(' · ')));
      if(it.excerpt||it.summary) d.appendChild(h('p','',it.excerpt||it.summary));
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
      d.appendChild(askFileButtons(it,'wire')); el.appendChild(d);
    });
    if(!(r.items||[]).length) el.appendChild(h('p','muted','Nothing here yet.'));
  });
};
/* Row — Workstream D: Apex's setup, translated to the phone.
   The seat's Nocturne Row view (app/js/row-media.js) is ONE view
   with TWO tabs — Dispatches and Podcast — fed live from
   nocturnerow.com through the bridge's row doors, nothing shipped
   in the build. PET stands the same way: the same two tabs, the
   Dispatches opening in the one reader (Workstream C's surface,
   through the Row's own article door, as the seat's openRowReader
   does), and the Podcast tab carrying From The Night Shift with
   the seat's player law (below). Row's Own is NOT part of the
   seat's Row view — it is its own surface there — so in PET it
   stands as its own view off the Navi sheet, its data path
   (the rowsown feed's posts) intact. */
PET.rowTab = 'dispatches';
PET.views.row = function(){
  document.querySelectorAll('#row-seg [data-rowtab]').forEach(function(b){
    var on = b.getAttribute('data-rowtab') === PET.rowTab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  document.getElementById('row-pane-dispatches').style.display = PET.rowTab === 'dispatches' ? '' : 'none';
  document.getElementById('row-pane-podcast').style.display = PET.rowTab === 'podcast' ? '' : 'none';
  if(PET.rowTab === 'podcast'){ PET.loadPodcast(); return; }
  PET.get('/api/row').then(function(r){
    cardList(document.getElementById('row-dispatches'), r.dispatches, function(it){
      var b = h('button','rowitem');
      b.innerHTML = '<span class="grow">' + PET.esc(it.title) + '<small>' + PET.esc(it.date || '') + (it.excerpt ? ' — ' + PET.esc(it.excerpt) : '') + '</small></span>';
      b.addEventListener('click', function(){ PET.openReader(it, {kind:'dispatch'}); });
      document.getElementById('row-dispatches').appendChild(b);
    });
  });
};
/* Row's Own — her feed posts, its own view as in Apex. A post's
   text rides the item, so it opens straight in the reader. */
PET.views.rowsown = function(){
  PET.get('/api/row').then(function(r){
    cardList(document.getElementById('rowsown-list'), r.own, function(it){
      var b = h('button','rowitem');
      b.innerHTML = '<span class="grow">' + PET.esc(it.title) + '<small>' + PET.esc(it.date || '') + '</small></span>';
      b.addEventListener('click', function(){ PET.openReader(it, {kind:'post'}); });
      document.getElementById('rowsown-list').appendChild(b);
    });
  });
};
/* The Podcast player — the seat's law, carried over whole
   (row-media.js, #390): ONE audio element and ONE state object
   are the only playback truth; every controller (the episode
   cards here; the seat also pins it to its status rail, which
   PET's shell does not have — the player lives on the standing
   episode's card, and playback continues across views because
   the element is app-level) drives that state and repaints from
   it. The queue stands newest-first: Next walks DOWN to the
   next OLDER episode, Previous back UP; at an episode's end the
   player STOPS — no auto-advance. The state persists (the
   seat's localStorage law) and a fresh boot restores the
   episode paused at its saved position — nothing autoplays.
   PET adds one thing the seat's card player does not carry: a
   seek slider over the same one state (the seat restores
   position but offers no scrubber). Lock-screen controls ride
   the Media Session API where the platform offers it. */
PET.pod = { ep: null, episodes: [], playing: false, ended: false, position: 0 };
PET._podAudio = null;
PET._podSeek = null;
PET._podLastSave = 0;
PET._podShow = null;
PET._podSource = 'live';
var POD_KEY = 'pet.podPlayer';
function podKey(e){ return String((e && (e.key || e.slug || e.n)) || ''); }
function fmtClock(s){
  if(s == null || !isFinite(s)) return '0:00';
  s = Math.max(0, Math.floor(s));
  return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
}
PET.podAudio = function(){
  if(PET._podAudio) return PET._podAudio;
  var a = new Audio();
  a.addEventListener('loadedmetadata', function(){
    if(PET._podSeek != null){ try{ a.currentTime = PET._podSeek; }catch(e){} PET._podSeek = null; }
    PET.podPaintTimes();
  });
  a.addEventListener('timeupdate', function(){
    PET.pod.position = a.currentTime || 0;
    PET.podPaintTimes();
    var now = Date.now();
    if(now - PET._podLastSave > 4000){ PET._podLastSave = now; PET.podPersist(); }
  });
  a.addEventListener('ended', function(){
    /* the seat's queue law: at the end the player STOPS */
    PET.pod.playing = false; PET.pod.ended = true; PET.pod.position = 0;
    PET.podPersist(); PET.podPaint();
  });
  PET._podAudio = a;
  return a;
};
PET.podPersist = function(){
  if(!PET.pod.ep) return;
  try{
    localStorage.setItem(POD_KEY, JSON.stringify({
      key: podKey(PET.pod.ep), n: PET.pod.ep.n,
      title: PET.pod.ep.title || '', audio: PET.pod.ep.audio || '',
      position: PET.pod.position || 0, playing: false }));
  }catch(e){}
};
PET.podRestore = function(){
  var saved = null;
  try{ saved = JSON.parse(localStorage.getItem(POD_KEY) || 'null'); }catch(e){}
  if(!saved || !saved.audio) return;
  PET.pod.ep = { key: saved.key || '', n: saved.n, title: saved.title || '', audio: saved.audio };
  PET.pod.position = Number(saved.position) || 0;
  PET.pod.playing = false; PET.pod.ended = false;
  var a = PET.podAudio();
  a.src = saved.audio;
  PET._podSeek = PET.pod.position;
};
function podMediaSession(ep){
  if(!('mediaSession' in navigator)) return;
  try{
    navigator.mediaSession.metadata = new MediaMetadata({
      title: ep.title || 'From The Night Shift',
      artist: 'From The Night Shift', album: 'Nocturne Row' });
    navigator.mediaSession.setActionHandler('play', function(){ PET.podToggle(); });
    navigator.mediaSession.setActionHandler('pause', function(){ PET.podPause(); });
    navigator.mediaSession.setActionHandler('previoustrack', function(){ PET.podStep(-1); });
    navigator.mediaSession.setActionHandler('nexttrack', function(){ PET.podStep(1); });
  }catch(e){}
}
PET.podFind = function(k){
  var eps = PET.pod.episodes || [];
  for(var i = 0; i < eps.length; i++) if(podKey(eps[i]) === String(k)) return eps[i];
  return null;
};
PET.podPlayEp = function(ep){
  if(!ep || !ep.audio) return;
  var a = PET.podAudio();
  if(!PET.pod.ep || podKey(PET.pod.ep) !== podKey(ep)){
    PET.pod.ep = ep; PET.pod.position = 0; PET._podSeek = null;
    a.src = ep.audio;
    try{ a.currentTime = 0; }catch(e){}
  } else if(PET.pod.ended){
    try{ a.currentTime = 0; }catch(e){}
    PET.pod.position = 0;
  }
  PET.pod.ended = false;
  var p = a.play(); if(p && p.catch) p.catch(function(){});
  PET.pod.playing = true;
  podMediaSession(ep);
  PET.podPersist(); PET.podPaint();
};
PET.podPause = function(){
  var a = PET.podAudio();
  PET.pod.playing = false;
  try{ a.pause(); }catch(e){}
  PET.pod.position = a.currentTime || PET.pod.position || 0;
  PET.podPersist(); PET.podPaint();
};
PET.podToggle = function(){
  if(!PET.pod.ep) return;
  if(PET.pod.playing) PET.podPause();
  else PET.podPlayEp(PET.podFind(podKey(PET.pod.ep)) || PET.pod.ep);
};
PET.podStep = function(dir){
  /* queue law: the list stands newest-first — Next (dir +1)
     walks DOWN it to the next OLDER episode, Previous back UP;
     at either end the step does not wrap. */
  var eps = PET.pod.episodes || [];
  if(!PET.pod.ep || !eps.length) return;
  var i = -1;
  eps.forEach(function(e, ix){ if(podKey(e) === podKey(PET.pod.ep)) i = ix; });
  if(i < 0) return;
  var j = i + dir;
  if(j < 0 || j >= eps.length) return;
  PET.podPlayEp(eps[j]);
};
PET.podPaint = function(){
  if(PET.current === 'row' && PET.rowTab === 'podcast') PET.renderPodcast();
};
PET.podPaintTimes = function(){
  var a = PET._podAudio; if(!a) return;
  var s = document.getElementById('pod-seek');
  if(s && document.activeElement !== s){
    if(isFinite(a.duration) && a.duration > 0) s.max = a.duration;
    s.value = a.currentTime || 0;
  }
  var t = document.getElementById('pod-times');
  if(t) t.textContent = fmtClock(a.currentTime) + ' / ' + fmtClock(a.duration);
};
PET.loadPodcast = function(){
  PET.get('/api/row/podcast').then(function(r){
    var el = document.getElementById('row-podcast'); if(!el) return;
    if(!r.ok){
      el.innerHTML = '';
      el.appendChild(h('p','err', r.error || 'The podcast feed did not answer.'));
      return;
    }
    PET.pod.episodes = r.episodes || [];
    if(PET.pod.ep){
      var keep = PET.podFind(podKey(PET.pod.ep));
      if(keep) PET.pod.ep = keep;
    }
    PET._podShow = r.show || {};
    PET._podSource = r.source || 'live';
    PET.renderPodcast();
  });
};
PET.renderPodcast = function(){
  var el = document.getElementById('row-podcast'); if(!el) return;
  el.innerHTML = '';
  var show = PET._podShow || {};
  var head = h('div','card');
  head.appendChild(h('h3','', show.name || 'From The Night Shift'));
  if(show.tagline) head.appendChild(h('p','muted', show.tagline));
  head.appendChild(h('p','muted','Start an episode and it keeps playing while you move around PET — the cards and the player are the one player, and an episode resumes where you left it.'));
  if(PET._podSource === 'cache') head.appendChild(h('p','muted','Showing the cached copy — the Row\u2019s site did not answer just now.'));
  el.appendChild(head);
  var eps = PET.pod.episodes || [];
  if(!eps.length){ el.appendChild(h('p','muted','No episodes stand on the feed right now.')); return; }
  eps.forEach(function(ep){ el.appendChild(podEpCard(ep)); });
  PET.podPaintTimes();
};
function podEpCard(ep){
  var cur = !!(PET.pod.ep && podKey(PET.pod.ep) === podKey(ep));
  var d = h('div','card pod-ep');
  var hasN = ep.n !== null && ep.n !== undefined && ep.n !== '';
  d.appendChild(h('h3','', (hasN ? 'Ep. ' + ep.n + ' — ' : '') + (ep.title || '')));
  var meta = [ep.date, ep.duration, cur ? 'on the player' : ''].filter(Boolean).join(' · ');
  if(meta) d.appendChild(h('p','muted', meta));
  if(ep.summary) d.appendChild(h('p','', ep.summary));
  if(ep.topics && ep.topics.length){
    var chips = h('div','chips');
    ep.topics.forEach(function(t){ chips.appendChild(h('span','chip', t)); });
    d.appendChild(chips);
  }
  if(cur){
    d.appendChild(podPlayerBlock(ep));
  } else {
    /* the seat's lone door on a standing episode's card */
    var btn = h('button','act','Play');
    btn.setAttribute('aria-label', 'Play episode ' + (hasN ? ep.n : (ep.title || '')));
    btn.addEventListener('click', function(){ PET.podPlayEp(ep); });
    d.appendChild(btn);
  }
  if(ep.log){
    var det = h('details','pod-log');
    det.appendChild(h('summary','', 'Transcript — the script, as aired'));
    det.appendChild(h('div','pod-transcript', ep.log));
    d.appendChild(det);
  }
  return d;
}
function podPlayerBlock(ep){
  var eps = PET.pod.episodes || [];
  var i = -1;
  eps.forEach(function(e, ix){ if(podKey(e) === podKey(PET.pod.ep)) i = ix; });
  var hasN = ep.n !== null && ep.n !== undefined && ep.n !== '';
  var wrap = h('div','pod-player');
  var ctl = h('div','pod-ctl');
  var prev = h('button','', 'Previous');
  prev.disabled = i <= 0;
  prev.setAttribute('aria-label', 'Previous episode — the newer one above');
  prev.addEventListener('click', function(){ PET.podStep(-1); });
  var pp = h('button','act', PET.pod.playing ? 'Pause' : (PET.pod.ended ? 'Replay' : 'Play'));
  pp.setAttribute('aria-label', PET.pod.playing ? 'Pause the episode' : 'Play the episode');
  pp.addEventListener('click', function(){ PET.podToggle(); });
  var next = h('button','', 'Next');
  next.disabled = (i < 0 || i >= eps.length - 1);
  next.setAttribute('aria-label', 'Next episode — the older one below');
  next.addEventListener('click', function(){ PET.podStep(1); });
  ctl.appendChild(prev); ctl.appendChild(pp); ctl.appendChild(next);
  wrap.appendChild(ctl);
  var seek = h('input');
  seek.type = 'range'; seek.id = 'pod-seek'; seek.min = '0'; seek.value = '0';
  seek.setAttribute('aria-label', 'Seek in this episode');
  seek.addEventListener('input', function(){
    var a = PET.podAudio();
    var v = Number(seek.value) || 0;
    try{ a.currentTime = v; }catch(e){}
    PET.pod.position = v;
  });
  wrap.appendChild(seek);
  var times = h('p','muted', fmtClock(PET.pod.position) + ' / ');
  times.id = 'pod-times';
  wrap.appendChild(times);
  wrap.appendChild(h('p','muted',
    (PET.pod.ended ? 'Ended — pick the next move.' : (PET.pod.playing ? 'Playing' : 'Paused'))
    + (hasN ? ' · Ep. ' + ep.n + ' · From The Night Shift' : '')));
  return wrap;
}
try{ PET.podRestore(); }catch(e){}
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
/* Dossier — human summary on top; the JSON form below stays the
   designed editor (the seat's shape), never the only rendering. */
PET.views.dossier = function(){
  PET.get('/api/dossier').then(function(r){ var d=r.dossier||{}; var ta=document.getElementById('dossier-json'); ta.value=JSON.stringify(d,null,2); document.getElementById('dossier-updated').textContent=r.updated?('Updated '+r.updated):'';
    var sum=document.getElementById('dossier-summary'); sum.innerHTML='';
    var keys=Object.keys(d);
    if(!keys.length){ sum.appendChild(h('p','muted','No fields yet — add the first below.')); return; }
    keys.forEach(function(k){
      var label=k.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2'); label=label.charAt(0).toUpperCase()+label.slice(1);
      var v=d[k]; var val;
      if(v==null) val='—';
      else if(Array.isArray(v)) val=v.length+(v.length===1?' entry':' entries');
      else if(typeof v==='object') val=Object.keys(v).length+' fields';
      else if(typeof v==='boolean') val=v?'Yes':'No';
      else val=String(v);
      var row=h('p',''); row.appendChild(h('b','',label+': ')); row.appendChild(document.createTextNode(val)); sum.appendChild(row);
    });
  });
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
    var seen=fmtWhen(dv.lastSeen);
    var d=h('div','card'); d.appendChild(h('p','',(dv.current?'This device':'Another signed-in device')+(seen?(' · last seen '+seen):'')));
    if(!dv.current){ var b=h('button','danger','Revoke'); b.addEventListener('click', function(){ PET.post('/api/devices/revoke',{id:dv.id}).then(function(){ PET.views.profile(); }); }); d.appendChild(b); }
    document.getElementById('device-list').appendChild(d); }); });
};
/* Settings — switch gate: POST then RE-READ stored truth */
PET.views.settings = function(){
  PET.get('/api/settings').then(function(r){
    document.getElementById('theme-select').value=(r.appearance&&r.appearance.theme)||'nocturne-row';
    PET.get('/api/voice').then(function(v){ var sel=document.getElementById('voice-select'); sel.innerHTML=''; (v.voices||[]).forEach(function(x){ var o=h('option','',x.name); o.value=x.id; sel.appendChild(o); }); sel.value=v.selected||'';
      var NAMES={'navi-trained':'Her trained voice','kokoro':'Kokoro','piper':'Piper'};
      var key={'navi-trained':'trained','kokoro':'kokoro','piper':'piper'}[v.selected||'navi-trained']||'trained';
      var mine=(v.readiness||{})[key];
      var txt;
      if(mine&&mine.ready) txt=(NAMES[v.selected||'navi-trained']||'Selected voice')+' is ready.';
      else { txt=(NAMES[v.selected||'navi-trained']||'Selected voice')+' is not available on this host yet.';
        var tr=(v.readiness||{}).trained; if(key!=='trained'&&tr&&tr.ready) txt+=' Her trained voice is ready.'; }
      document.getElementById('voice-ready').textContent=txt; });
    var np=document.getElementById('notif-push'); np.setAttribute('aria-checked', (r.notifications&&r.notifications.push)?'true':'false');
  });
};
/* Sync / Backups / About / Docs / Guardian */
/* Human renderings only (Alex, 2026-12-11 field ruling): raw JSON,
   array literals, epoch stamps and internal key names never reach
   the DOM as text. Every state word below is composed here. */
function fmtWhen(ts){
  if(!ts) return '';
  var n=Number(ts); if(!isFinite(n)||n<=0) return '';
  return new Date(n*1000).toLocaleString([], {dateStyle:'medium', timeStyle:'short'});
}
PET.views.sync = function(){ PET.get('/api/sync').then(function(r){
  var state={idle:'Idle', syncing:'Syncing now'}[r.state]||'Idle';
  var last=fmtWhen(r.last);
  document.getElementById('sync-body').textContent='State: '+state+(last?(' · Last sync: '+last):' · Not synced yet')+' · Outbox: '+(r.outbox||0)+' waiting · Home: the PET host';
}); };
var BACKUP_ITEM_NAMES={soul:'Soul',memory:'Memory',settings:'Settings',chats:'Chats',vault:'Vault',rag:'RAG',persona:'Persona',shards:'Persona shards',devices:'Devices',sync:'Sync'};
PET.views.backups = function(){
  PET.get('/api/backups').then(function(r){
    var backend={gitlab:'GitLab',github:'GitHub'}[r.backend]||'GitLab';
    document.getElementById('backup-body').textContent='Backend: '+backend+' · GitHub: '+((r.github&&r.github.connected)?'connected':'not connected')+' · GitLab grant: '+((r.gitlab&&r.gitlab.grant)?'held':'none');
    var items=(r.items||[]).map(function(k){ return BACKUP_ITEM_NAMES[k]||(String(k).charAt(0).toUpperCase()+String(k).slice(1)); });
    document.getElementById('backup-items').textContent = items.length? ('Backs up: '+items.join(' · ')) : 'Backs up: nothing selected yet';
    var rec=(r.backend==='github'? (r.github&&r.github.last) : (r.gitlab&&r.gitlab.last))||null;
    document.getElementById('backup-last').textContent = (rec&&fmtWhen(rec.at))? ('Last backup: '+fmtWhen(rec.at)) : 'No backup run yet';
  });
};
PET.views.about = function(){ PET.get('/api/about').then(function(r){ document.getElementById('about-body').textContent=[r.system,r.version,r.bridge,r.engine].filter(Boolean).join(' · '); }); };
PET.views.docs = function(){ PET.get('/api/docs').then(function(r){ cardList(document.getElementById('docs-list'), r.docs, function(d){
  var b=h('button','rowitem'); b.textContent=d.title||d.name; b.addEventListener('click', function(){ PET.get('/api/docs/'+encodeURIComponent(d.name)).then(function(rr){ document.getElementById('doc-title').textContent=rr.name; document.getElementById('doc-body').textContent=rr.text||''; PET.openSheet('sheet-doc'); }); });
  document.getElementById('docs-list').appendChild(b); }); }); };
PET.views.guardian = function(){ PET.get('/api/guardian').then(function(r){ document.getElementById('guardian-state').textContent='State: '+(r.state||''); cardList(document.getElementById('guardian-events'), r.events, function(e){ var d=h('div','msg'); d.textContent=(e.at||'')+' — '+(e.text||''); document.getElementById('guardian-events').appendChild(d); }); }); };
PET.views.chat = function(){ if(PET.chatId) PET.loadTurns(); };

document.addEventListener('DOMContentLoaded', function(){
  /* Home pull-to-refresh (phone widths) */
  var startY=null; window.addEventListener('touchstart', function(e){ startY=e.touches[0].clientY; }, {passive:true});
  window.addEventListener('touchend', function(e){ var m=document.getElementById('main'); if(startY!=null && m && m.scrollTop===0 && e.changedTouches[0].clientY-startY>90 && window.innerWidth<1024 && PET.current==='home') PET.views.home(); startY=null; }, {passive:true});
  document.getElementById('home-refresh').addEventListener('click', PET.views.home);
  document.querySelectorAll('#wire-seg [data-tab]').forEach(function(b){ b.addEventListener('click', function(){ PET.wireTab=b.getAttribute('data-tab'); PET.views.wire(); }); });
  document.querySelectorAll('#row-seg [data-rowtab]').forEach(function(b){ b.addEventListener('click', function(){ PET.rowTab=b.getAttribute('data-rowtab'); PET.views.row(); }); });
  document.getElementById('reader-close-top').addEventListener('click', function(){ PET.closeSheets(); });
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
  document.getElementById('import-preview').addEventListener('click', function(){ PET.post('/api/backups/import/preview').then(function(r){
    var el=document.getElementById('import-body'); el.innerHTML='';
    var LABELS={'soul.md':'Soul','memory.md':'Memory','operator-memory.md':'About you','persona.json':'Persona & shards','settings.json':'Settings','voice.json':'Voice settings','navi-backup.json':'Backup manifest'};
    var STATES={'new':'only in the backup — would be added','changed':'differs from the backup','same':'unchanged'};
    var label=function(p){ if(LABELS[p]) return LABELS[p]; if(p.indexOf('vault/')===0) return 'Vault note'; if(p.indexOf('chats/')===0) return 'Chat record'; if(p.indexOf('rag/')===0) return 'RAG document'; return 'File'; };
    var drift=(r.drift||[]).filter(function(d){ return d.state!=='same'; });
    if(!drift.length){ el.appendChild(h('p','muted','No drift — everything matches the backup.')); return; }
    drift.forEach(function(d){ el.appendChild(h('p','',label(d.path)+' — '+(STATES[d.state]||'differs'))); });
  }); });
  document.getElementById('import-apply').addEventListener('click', function(){ PET.post('/api/backups/import/apply').then(function(r){ var el=document.getElementById('import-body'); el.innerHTML=''; el.appendChild(h('p','','Restored '+(r.restored||0)+' files from the backup.')); }); });
});
