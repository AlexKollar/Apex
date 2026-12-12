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
   with the NVD record as the full-article target. */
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
   the seat's player law (below). */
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
/* Navi's Feed — Alex's ruling (2026-12-11): "Row's Own should
   be Navi's Feed." The view that carried the mothership's
   rowsown posts now carries HER feed: the living post set from
   onlynavi.fans, read by the bridge from the site's own post
   blob (House.navi_feed) and served at /api/feed. The rowsown
   data path still answers at /api/row — PET simply no longer
   surfaces it. Cards stand newest-first: a photo post renders
   the site's thumb (the full frame opens in the viewer sheet),
   the caption in full, the time 12-hour and player-local (the
   player's own locale does the work — house law), and the
   post's comments under it as the site shows them. A link in a
   caption opens in the reader, which offers the original. */
function feedWhen(ts){
  var d = new Date(ts);
  var day = d.toLocaleDateString([], {month:'short', day:'numeric'});
  var tod = d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  return day + ' · ' + tod;
}
function feedCaption(el, text){
  String(text || '').split(/\n\s*\n/).forEach(function(para){
    if(!para.trim()) return;
    var p = h('p');
    para.split(/(https?:\/\/[^\s]+)/).forEach(function(seg){
      if(/^https?:\/\//.test(seg)){
        var a = h('a', '', seg);
        a.href = seg;
        a.addEventListener('click', function(ev){
          ev.preventDefault();
          PET.openReader({title:'', url:seg}, {});
        });
        p.appendChild(a);
      } else if(seg) {
        p.appendChild(document.createTextNode(seg));
      }
    });
    el.appendChild(p);
  });
}
function feedCard(p, eagerImg){
  var d = h('div','feedcard');
  var meta = ['Navi', feedWhen(p.ts), p.set].filter(Boolean).join(' · ');
  d.appendChild(h('p','muted feedmeta', meta));
  if(p.image){
    var img = h('img','feedimg');
    img.src = p.thumb || p.image;
    img.alt = p.alt || '';
    /* The feed's first photo loads eager — it IS the top of the
       feed; the rest ride lazy as the reader walks down. */
    img.loading = eagerImg ? 'eager' : 'lazy';
    img.setAttribute('aria-label', 'Open this photo full-size');
    img.addEventListener('click', function(){ PET.openImageViewer(p); });
    d.appendChild(img);
  }
  feedCaption(d, p.text);
  if(p.options && p.options.length){
    var opts = h('div');
    p.options.forEach(function(o){ opts.appendChild(h('span','pollopt', o)); });
    d.appendChild(opts);
  }
  if(p.comments && p.comments.length){
    var box = h('div','feedcomments');
    p.comments.forEach(function(c){
      var row = h('div','comment');
      row.appendChild(h('span','cfrom', c.from));
      row.appendChild(document.createTextNode(' ' + (c.text || '')));
      box.appendChild(row);
    });
    d.appendChild(box);
  }
  return d;
}
PET.openImageViewer = function(p){
  var img = document.getElementById('viewer-img');
  img.src = p.image || '';
  img.alt = p.alt || '';
  document.getElementById('viewer-meta').textContent =
    ['Navi', feedWhen(p.ts)].filter(Boolean).join(' · ');
  document.getElementById('viewer-cap').textContent = p.text || '';
  PET.openSheet('sheet-viewer');
};
PET.views.navifeed = function(){
  var el = document.getElementById('navifeed-list');
  PET.get('/api/feed').then(function(r){
    el.innerHTML = '';
    if(!r || r.ok === false){
      el.appendChild(h('p','err',
        (r && r.error) || "Navi's Feed did not answer."));
      return;
    }
    var eagerLeft = 1;
    (r.posts || []).forEach(function(p){
      var eager = !!(eagerLeft && p.image);
      if(eager) eagerLeft = 0;
      el.appendChild(feedCard(p, eager));
    });
    if(!(r.posts || []).length)
      el.appendChild(h('p','muted','Nothing here yet.'));
    if(r.stale && r.note)
      el.appendChild(h('p','muted', r.note));
    if(r.total && (r.posts || []).length && r.total > r.posts.length)
      el.appendChild(h('p','muted',
        'Newest ' + r.posts.length + ' of ' + r.total +
        ' posts — her full feed lives at onlynavi.fans.'));
  }).catch(function(){
    el.innerHTML = '';
    el.appendChild(h('p','err',
      "Navi's Feed did not answer — the bridge could not be reached."));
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
/* Cases — the whole suite, fit for mobile: cards for the
   list, stacked sections for the detail, every act a proper
   button. Payload shapes are the seat's; the store is the
   account's own casebook. */
PET.currentCase=null;
PET.caseMsg='';
function caseMsg(t){ PET.caseMsg=t||''; var m=document.getElementById('case-msg'); if(m) m.textContent=PET.caseMsg; var d=document.getElementById('case-detail-msg'); if(d) d.textContent=PET.caseMsg; }
function sevBadge(f){ var s=document.createElement('span'); s.className='badge sev-'+(f.severity||'info'); s.textContent=(f.severity||'info').toUpperCase(); return s; }
PET.views.cases = function(){
  PET.get('/api/cases').then(function(r){
    var open=r.open||'';
    cardList(document.getElementById('case-list'), r.cases, function(c){
      var b=h('button','rowitem');
      var badges='';
      if(open===c.slug) badges+=' <span class="badge navi">OPEN</span>';
      if(c.sensitive) badges+=' <span class="badge sev-high">SENSITIVE</span>';
      if(c.unverified) badges+=' <span class="badge lead">'+c.unverified+' UNVERIFIED</span>';
      b.innerHTML='<span class="grow">'+PET.esc(c.name)+badges+(c.summary?'<small>'+PET.esc(c.summary)+'</small>':'')+'<small>'+PET.esc(c.client||'—')+' · '+PET.esc(c.status)+' · '+PET.esc(c.type||'')+' · opened '+PET.esc(c.opened||'')+'</small><small>'+(c.findings||0)+' findings · '+(c.evidence||0)+' evidence · '+(c.timeline||0)+' timeline · '+(c.entities||0)+' entities · '+(c.observables||0)+' observables · '+(c.tasksOpen||0)+' open tasks</small></span>';
      b.addEventListener('click', function(){ PET.openCase(c.slug); });
      document.getElementById('case-list').appendChild(b);
    });
  });
};
PET.openCase = function(slug){
  PET.currentCase=slug; PET.showView('case');
  PET.get('/api/cases/'+encodeURIComponent(slug)).then(function(r){ PET.renderCase(r.case); });
};
function defRow(k, v){ if(v==null||v==='') return null; var d=h('div','defrow'); d.appendChild(h('b','',k)); d.appendChild(h('span','',String(v))); return d; }
PET.renderCase = function(c){
  if(!c) return;
  PET.currentCase=c.slug;
  document.getElementById('case-title').textContent=c.name;
  document.getElementById('case-meta').textContent=c.slug+' · status '+c.status+' · opened '+(c.opened||'');
  var defs=document.getElementById('case-defs'); defs.innerHTML='';
  [['Client',c.client],['Scope',c.scope],['Summary',c.summary],['Type',c.type],['Priority',c.priority],['Owner',c.owner],['Tags',(c.tags||[]).join(', ')],['Related',(c.related||[]).join(', ')],['Closed',c.closed],['Outcome',c.outcome]].forEach(function(p){ var r=defRow(p[0],p[1]); if(r) defs.appendChild(r); });
  if(c.unverified){ defs.appendChild(h('p','err',c.unverified+' unverified entr'+(c.unverified===1?'y awaits':'ies await')+' review — logged as leads. Promote what holds, strike what does not.')); }
  document.getElementById('case-sensitive-toggle').checked=!!c.sensitive;
  document.getElementById('case-status').value=c.status;
  document.getElementById('case-open-toggle').textContent=c.isOpen?'This is the open case — close it':'Make this the open case';
  document.getElementById('ce-summary').value=c.summary||'';
  document.getElementById('ce-type').value=c.type||'investigation';
  document.getElementById('ce-priority').value=c.priority||'normal';
  document.getElementById('ce-status').value=c.status==='closed'?'closed':'open';
  document.getElementById('ce-tags').value=(c.tags||[]).join(', ');
  document.getElementById('ce-owner').value=c.owner||'';
  document.getElementById('ce-related').value=(c.related||[]).join(', ');
  document.getElementById('ce-outcome').value=c.outcome||'';
  /* Wire matches */
  var mc=document.getElementById('case-matches-card'); var ml=document.getElementById('case-matches'); ml.innerHTML='';
  if(c.wireMatches&&c.wireMatches.length){ mc.hidden=false;
    c.wireMatches.forEach(function(w){ var d=h('div','msg'); d.innerHTML='<span class="badge lead">MATCH</span> <b>'+PET.esc(w.title)+'</b><small>'+PET.esc(w.kind||'')+' · matched “'+PET.esc(w.term)+'”'+(w.sourceLabel?' · '+PET.esc(w.sourceLabel):'')+(w.kev?' · KEV':'')+'</small>'; if(w.link){ var a=h('a','','Open ↗'); a.href=w.link; a.target='_blank'; a.rel='noreferrer'; d.appendChild(a); } ml.appendChild(d); });
  } else mc.hidden=true;
  /* Findings */
  var fl=document.getElementById('finding-list'); fl.innerHTML='';
  if(!(c.findings||[]).length) fl.appendChild(h('p','muted','No findings yet.'));
  (c.findings||[]).forEach(function(f){
    var d=h('div','msg');
    var head=h('div'); head.appendChild(h('b','',f.title)); head.appendChild(document.createTextNode(' ')); head.appendChild(sevBadge(f));
    if(f.internal) head.appendChild(h('span','badge lead','INTERNAL'));
    if(f.author==='navi') head.appendChild(h('span','badge navi','FILED BY NAVI'));
    head.appendChild(h('span','badge '+(f.state==='lead'?'lead':''), f.state==='lead'?'LEAD — UNVERIFIED':'CONFIRMED'));
    d.appendChild(head);
    d.appendChild(h('small','muted',(f.filed||'')+' · '+(f.file||'')));
    var body=h('div','',f.body||''); body.style.whiteSpace='pre-wrap'; d.appendChild(body);
    var row=h('div','btnrow');
    if(f.state==='lead'){
      var pr=h('button','act','Promote to confirmed'); pr.addEventListener('click', function(){ PET.caseReview('findings', f.file, 'promote'); }); row.appendChild(pr);
      var st=h('button','','Strike it'); st.addEventListener('click', function(){ PET.caseReview('findings', f.file, 'strike'); }); row.appendChild(st);
    }
    var del=h('button','','Delete'); del.addEventListener('click', function(){ PET.armFindingDelete(d, f); }); row.appendChild(del);
    d.appendChild(row); fl.appendChild(d);
  });
  /* Registers */
  PET.renderRegister('entity-list', c.entities||[], 'entities');
  PET.renderRegister('obs-list', c.observables||[], 'observables');
  /* Tasks */
  var tl=document.getElementById('task-list'); tl.innerHTML='';
  if(!(c.tasks||[]).length) tl.appendChild(h('p','muted','No tasks yet.'));
  (c.tasks||[]).forEach(function(e){
    var f=e.fields||{}; var done=String(f.done||'').toLowerCase()==='yes'; var proposed=String(f.state||'').toLowerCase()==='proposed';
    var d=h('div','msg'); var row=h('div','btnrow');
    var label=h('span','grow',e.heading); if(done){ label.style.textDecoration='line-through'; }
    d.appendChild(label);
    if(proposed||f.state==='lead'&&f.author==='navi') d.appendChild(h('span','badge navi','PROPOSED BY NAVI'));
    if(proposed){
      var ap=h('button','act','Approve'); ap.addEventListener('click', function(){ PET.caseReview('tasks', e.key, 'approve'); }); row.appendChild(ap);
      var dm=h('button','','Dismiss'); dm.addEventListener('click', function(){ PET.caseReview('tasks', e.key, 'dismiss'); }); row.appendChild(dm);
    } else {
      var dn=h('button','',done?'Reopen':'Done'); dn.addEventListener('click', function(){ PET.caseReview('tasks', e.key, done?'reopen':'done'); }); row.appendChild(dn);
    }
    d.appendChild(row); tl.appendChild(d);
  });
  /* Evidence files + filed exhibits */
  var el=document.getElementById('evidence-list'); el.innerHTML='';
  if(!(c.evidence||[]).length) el.appendChild(h('p','muted','No evidence files yet.'));
  (c.evidence||[]).forEach(function(ev){
    var d=h('div','msg');
    d.appendChild(h('b','',ev.name)); d.appendChild(h('small','muted',' '+(ev.size||0)+' bytes'));
    if(ev.sha256) d.appendChild(h('div','muted','SHA-256 '+ev.sha256));
    else d.appendChild(h('div','err','Not yet in the custody register — no hash on file.'));
    if(ev.description) d.appendChild(h('div','',ev.description));
    if(ev.acquired) d.appendChild(h('small','muted','Acquired: '+ev.acquired));
    if(ev.custody) d.appendChild(h('small','muted','Custody: '+ev.custody));
    var a=h('a','','Download'); a.href='/api/cases/evidence-file?case='+encodeURIComponent(c.slug)+'&name='+encodeURIComponent(ev.name); a.setAttribute('download',''); d.appendChild(a);
    el.appendChild(d);
  });
  var fd=document.getElementById('filed-list'); fd.innerHTML='';
  if(!(c.filed||[]).length) fd.appendChild(h('p','muted','Nothing filed yet.'));
  (c.filed||[]).forEach(function(n){ var d=h('div','msg'); d.innerHTML='<small>Filed exhibit</small><div><b>'+PET.esc(n.title||'')+'</b> '+PET.esc(n.text||'')+'</div>'; d.appendChild(askFileButtons(n,'case')); fd.appendChild(d); });
  /* Timeline + notes + custody */
  var tw=document.getElementById('case-timeline'); tw.innerHTML='';
  (c.timeline||[]).forEach(function(e){ var d=h('div','msg'); d.innerHTML='<b>'+PET.esc(e.title)+'</b> <small>'+PET.esc(e.date||'')+'</small><div style="white-space:pre-wrap">'+PET.esc(e.body||'')+'</div>'; tw.appendChild(d); });
  (c.notesLog||[]).forEach(function(n){ var d=h('div','msg'); d.innerHTML='<small>'+PET.esc(n.at||'')+' · '+PET.esc(n.kind||'note')+'</small><div>'+PET.esc(n.text)+'</div>'; tw.appendChild(d); });
  (c.custody||[]).forEach(function(n){ var d=h('div','msg'); d.innerHTML='<small>Custody · '+PET.esc(n.at||'')+'</small><div>'+PET.esc(n.line)+'</div>'; tw.appendChild(d); });
  if(!(c.timeline||[]).length&&!(c.notesLog||[]).length) tw.appendChild(h('p','muted','No entries yet.'));
  /* Shelf */
  var sl=document.getElementById('shelf-list'); sl.innerHTML='';
  if(!(c.shelf||[]).length) sl.appendChild(h('p','muted','The shelf is empty.'));
  (c.shelf||[]).forEach(function(s){
    var d=h('div','msg'); d.appendChild(h('b','',s.title||'Card'));
    if(s.text) d.appendChild(h('div','',s.text));
    d.appendChild(h('small','muted',(s.by||'')+' · '+(s.at||'')));
    if(s.url){ var a=h('a','','Open ↗'); a.href=s.url; a.target='_blank'; a.rel='noreferrer'; d.appendChild(a); }
    var rm=h('button','','Remove'); rm.addEventListener('click', function(){ PET.post('/api/cases/shelf',{case:PET.currentCase, act:'remove', ref:s.ref}).then(function(){ PET.openCase(PET.currentCase); }); });
    d.appendChild(rm); sl.appendChild(d);
  });
  /* Delete zone reset */
  var dz=document.getElementById('case-delete-zone'); dz.innerHTML='';
  var arm=h('button','','Delete this case…'); arm.id='case-delete-arm';
  arm.addEventListener('click', function(){ PET.armCaseDelete(c); });
  dz.appendChild(arm);
};
PET.renderRegister = function(elId, entries, register){
  var el=document.getElementById(elId); el.innerHTML='';
  if(!entries.length) el.appendChild(h('p','muted','Nothing here yet.'));
  entries.forEach(function(e){
    var f=e.fields||{};
    var d=h('div','msg'); d.appendChild(h('b','',e.heading));
    d.appendChild(h('span','badge',(f.type||f.kind||'other')));
    if(f.author==='navi') d.appendChild(h('span','badge navi','LOGGED BY NAVI'));
    d.appendChild(h('span','badge '+(f.state==='lead'?'lead':''), f.state==='lead'?'LEAD — UNVERIFIED':'CONFIRMED'));
    if(f.role) d.appendChild(h('div','',f.role));
    if(f.aliases) d.appendChild(h('small','muted','aliases: '+f.aliases));
    if(f.identifiers) d.appendChild(h('small','muted','identifiers: '+f.identifiers));
    d.appendChild(h('small','muted',(f.filed||'')+(f.source?' · '+f.source:'')));
    if(e.body){ var b=h('div','',e.body); b.style.whiteSpace='pre-wrap'; d.appendChild(b); }
    if(f.state==='lead'){
      var row=h('div','btnrow');
      var pr=h('button','act','Promote to confirmed'); pr.addEventListener('click', function(){ PET.caseReview(register, e.key, 'promote'); }); row.appendChild(pr);
      var st=h('button','','Strike it'); st.addEventListener('click', function(){ PET.caseReview(register, e.key, 'strike'); }); row.appendChild(st);
      d.appendChild(row);
    }
    el.appendChild(d);
  });
};
PET.caseReview = function(register, key, action){
  PET.post('/api/cases/review', {case:PET.currentCase, register:register, key:key, action:action}).then(function(r){
    if(r.ok&&r.case){ caseMsg('Review recorded.'); PET.renderCase(r.case); } else caseMsg((r&&r.reason)||'The review could not be recorded.');
  });
};
PET.armFindingDelete = function(cardEl, f){
  var zone=h('div','card'); zone.style.borderColor='var(--red)';
  zone.appendChild(h('p','','Delete “'+f.title+'”? It leaves this case; the custody record keeps the line.'));
  var reason=h('input'); reason.placeholder='Reason (optional)'; zone.appendChild(reason);
  var row=h('div','btnrow');
  var yes=h('button','','Delete'); yes.addEventListener('click', function(){
    PET.post('/api/cases/delete-finding', {case:PET.currentCase, file:f.file, reason:reason.value}).then(function(r){
      if(r.ok&&r.case){ caseMsg('Deleted — the custody record carries the line.'); PET.renderCase(r.case); } else caseMsg((r&&r.reason)||'The finding could not be deleted.');
    });
  }); row.appendChild(yes);
  var no=h('button','','Keep it'); no.addEventListener('click', function(){ PET.openCase(PET.currentCase); }); row.appendChild(no);
  zone.appendChild(row); cardEl.appendChild(zone);
};
PET.armCaseDelete = function(c){
  var dz=document.getElementById('case-delete-zone'); dz.innerHTML='';
  dz.appendChild(h('p','','Deleting '+c.name+' removes all of it, for good: '+(c.findings||0)+' findings, '+(c.evidence||0)+' evidence items, '+(c.timeline||0)+' timeline entries — and its tied chat. Backups already taken keep the copies inside them.'));
  var row=h('div','btnrow');
  var yes=h('button','','Delete the case, its files, and its chat'); yes.addEventListener('click', function(){
    PET.post('/api/cases/delete', {case:c.slug}).then(function(r){
      if(r.ok){ PET.currentCase=null; PET.showView('cases'); PET.views.cases(); caseMsg('Deleted — '+c.name+' and all of its files are gone.'); }
      else caseMsg((r&&r.reason)||'The case could not be deleted.');
    });
  }); row.appendChild(yes);
  var no=h('button','','Keep the case'); no.addEventListener('click', function(){ PET.openCase(c.slug); }); row.appendChild(no);
  dz.appendChild(row);
};
/* The draft swipe (Route B): pick a chat, swipe it, confirm
   the form, and the case starts with its leads standing. */
PET.draftState=null;
PET.openDraft = function(){
  PET.get('/api/chats').then(function(r){
    var sel=document.getElementById('draft-chat'); sel.innerHTML='';
    (r.chats||[]).forEach(function(c){ var o=h('option','',c.title); o.value=c.id; sel.appendChild(o); });
    document.getElementById('draft-form').hidden=true;
    document.getElementById('draft-msg').textContent='';
    PET.openSheet('sheet-draft');
  });
};
PET.swipeDraft = function(){
  var chatId=document.getElementById('draft-chat').value;
  PET.post('/api/cases/draft', {chatId:chatId}).then(function(r){
    if(!r.ok||!r.draft){ document.getElementById('draft-msg').textContent=(r&&r.reason)||'The draft could not be read.'; return; }
    var dr=r.draft; PET.draftState=dr;
    document.getElementById('df-name').value=dr.name||'';
    document.getElementById('df-client').value=dr.client||'';
    document.getElementById('df-scope').value=dr.scope||'';
    document.getElementById('df-summary').value=dr.summary||'';
    var de=document.getElementById('draft-entities'); de.innerHTML='';
    if((dr.entities||[]).length) de.appendChild(h('p','muted','ENTITIES SHE SWIPED — UNVERIFIED LEADS'));
    (dr.entities||[]).forEach(function(e, i){ var l=h('label','checkrow'); var cb=h('input'); cb.type='checkbox'; cb.checked=true; cb.id='df-ent-'+i; l.appendChild(cb); l.appendChild(h('span','',e.name+' · '+(e.type||'other'))); de.appendChild(l); });
    var dob=document.getElementById('draft-observables'); dob.innerHTML='';
    if((dr.observables||[]).length) dob.appendChild(h('p','muted','OBSERVABLES SHE SWIPED — UNVERIFIED LEADS'));
    (dr.observables||[]).forEach(function(o, i){ var l=h('label','checkrow'); var cb=h('input'); cb.type='checkbox'; cb.checked=true; cb.id='df-obs-'+i; l.appendChild(cb); l.appendChild(h('span','',o.value+' · '+(o.kind||'other'))); dob.appendChild(l); });
    document.getElementById('draft-form').hidden=false;
  });
};
PET.submitDraft = function(){
  var dr=PET.draftState; if(!dr) return;
  var name=document.getElementById('df-name').value.trim();
  if(!name){ document.getElementById('draft-msg').textContent='A case needs a name.'; return; }
  PET.post('/api/cases/create', {name:name, client:document.getElementById('df-client').value, scope:document.getElementById('df-scope').value, fields:{summary:document.getElementById('df-summary').value, type:'investigation', priority:'normal', tags:'', sensitive:false}}).then(function(r){
    if(!r.ok||!r.case){ document.getElementById('draft-msg').textContent=(r&&r.reason)||'The case could not be opened.'; return; }
    var slug=r.case.slug; var queue=[];
    (dr.entities||[]).forEach(function(e, i){ var cb=document.getElementById('df-ent-'+i); if(cb&&cb.checked) queue.push({register:'entities', heading:e.name, fields:{type:e.type||'other', role:e.role||''}, body:''}); });
    (dr.observables||[]).forEach(function(o, i){ var cb=document.getElementById('df-obs-'+i); if(cb&&cb.checked) queue.push({register:'observables', heading:o.value, fields:{kind:o.kind||'other'}, body:o.context||''}); });
    var step=function(i){
      if(i>=queue.length){
        PET.post('/api/cases/open', {case:slug}).then(function(){
          PET.closeSheets(); PET.openCase(slug); caseMsg('Case started from the chat — its leads stand unverified, for your review.');
        });
        return;
      }
      var q=queue[i]; q.case=slug; q.unverified=true;
      PET.post('/api/cases/register', q).then(function(rr){ if(!rr.ok){ document.getElementById('draft-msg').textContent=(rr.reason||'An entry could not be filed.')+' The case itself stands — find it in Case Files.'; PET.closeSheets(); PET.openCase(slug); return; } step(i+1); });
    };
    step(0);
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
/* Dossier — the seat's investigation kit, whole: dossiers,
   elements, links, plans, runs, pivots, merges, the formed
   document, file-to-a-case and open-as-a-case. The engine is
   the seat's own, extracted (pet/dossier_engine.py); this
   view speaks its acts. */
PET.dossierState=null;
PET.dzAct = function(data){
  return PET.post('/api/dossier', data).then(function(r){
    PET.dossierState=r;
    var m=document.getElementById('dossier-msg');
    if(m) m.textContent = r && r.ok===false ? (r.error||'The kit refused that.') : '';
    PET.renderDossier(r);
    return r;
  });
};
PET.views.dossier = function(){ PET.dzAct({action:'state'}); };
PET.renderDossier = function(r){
  if(!r) return;
  var list=document.getElementById('dossier-list'); list.innerHTML='';
  if(!(r.dossiers||[]).length) list.appendChild(h('p','muted','No dossiers yet — run a key, or start one by title.'));
  (r.dossiers||[]).forEach(function(d){
    var b=h('button','rowitem');
    b.innerHTML='<span class="grow">'+PET.esc(d.title)+'<small>'+(d.elements||0)+' elements · '+(d.runs||0)+' runs'+(d.caseSlug?' · case '+PET.esc(d.caseSlug):'')+'</small></span>';
    b.addEventListener('click', function(){ PET.dzAct({action:'open', dossierId:d.id}); });
    list.appendChild(b);
  });
  var card=document.getElementById('dossier-open-card');
  var d=r.open;
  if(!d){ card.hidden=true; }
  else {
    card.hidden=false;
    document.getElementById('dz-open-title').textContent=d.title||'Dossier';
    document.getElementById('dz-open-meta').textContent=(d.created||'')+' · updated '+(d.updated||'')+(d.caseSlug?' · stands as case '+d.caseSlug:'');
    var keys=document.getElementById('dz-keys'); keys.innerHTML='';
    (d.keys||[]).forEach(function(k){ var row=h('div','defrow'); row.appendChild(h('b','',k.type||'')); row.appendChild(h('span','',k.value||'')); keys.appendChild(row); });
    if(!(d.keys||[]).length) keys.appendChild(h('p','muted','No keys tried yet.'));
    var els=document.getElementById('dz-elements'); els.innerHTML='';
    if(!(d.elements||[]).length) els.appendChild(h('p','muted','No elements yet — runs land their material here.'));
    (d.elements||[]).forEach(function(e){
      var box=h('div','msg');
      box.appendChild(h('b','',e.label||e.title||e.value||e.id));
      var text=e.markdown||e.text||e.summary||'';
      if(text){ var t=h('div','',String(text).slice(0,600)); t.style.whiteSpace='pre-wrap'; box.appendChild(t); }
      if(e.cases&&e.cases.length) box.appendChild(h('small','muted','Filed into: '+e.cases.map(function(c){return c.name;}).join(', ')));
      var row=h('div','btnrow');
      var pivot=h('button','','Pivot on this'); pivot.addEventListener('click', function(){ PET.dzAct({action:'pivot', keyType:e.keyType||e.type||'username', value:e.value||e.label||''}); });
      row.appendChild(pivot);
      var del=h('button','','Delete element'); del.addEventListener('click', function(){
        if(del.getAttribute('data-arm')){ PET.dzAct({action:'delete-element', elementId:e.id, dossierId:d.id}); }
        else { del.setAttribute('data-arm','1'); del.textContent='Delete everywhere it stands?'; }
      }); row.appendChild(del);
      box.appendChild(row); els.appendChild(box);
    });
    var links=document.getElementById('dz-links'); links.innerHTML='';
    if(!(d.links||[]).length) links.appendChild(h('p','muted','No links yet — pivots draw them.'));
    (d.links||[]).forEach(function(l){ var row=h('div','defrow'); row.appendChild(h('b','',l.label||'link')); row.appendChild(h('span','',(l.from||'')+' → '+(l.to||''))); links.appendChild(row); });
    var cs=document.getElementById('dz-case-select'); cs.innerHTML='';
    PET.get('/api/cases').then(function(cr){ (cr.cases||[]).forEach(function(c){ var o=h('option','',c.name); o.value=c.slug; cs.appendChild(o); }); });
    var ms=document.getElementById('dz-merge-select'); ms.innerHTML='';
    (r.dossiers||[]).forEach(function(o2){ if(o2.id!==d.id){ var o=h('option','',o2.title); o.value=o2.id; ms.appendChild(o); } });
    document.getElementById('dz-opencase-btn').textContent = d.caseSlug ? 'Stands as case '+d.caseSlug : 'Open as a case';
  }
  var runs=document.getElementById('dossier-runs'); runs.innerHTML='';
  if(!(r.runs||[]).length) runs.appendChild(h('p','muted','No runs yet.'));
  (r.runs||[]).forEach(function(run){
    var box=h('div','msg');
    box.appendChild(h('b','',(run.keyType||'')+' '+(run.key||run.value||'')));
    box.appendChild(h('small','muted',' '+(run.at||'')));
    if(run.summary) box.appendChild(h('div','',run.summary));
    runs.appendChild(box);
  });
  var plan=document.getElementById('dossier-plan');
  if(r.plan){
    plan.innerHTML='';
    plan.appendChild(h('h4','','The composed run — '+r.plan.keyType+' '+r.plan.value));
    (r.plan.steps||[]).forEach(function(s){ var row=h('div','defrow'); row.appendChild(h('b','',s.shelf)); row.appendChild(h('span','',s.note+' · '+s.requests+' request(s)')); plan.appendChild(row); });
    plan.appendChild(h('p','muted',r.plan.totalRequests+' request(s) in all. '+(r.plan.after||'')));
    var fire=h('button','act','Run the plan'); fire.addEventListener('click', function(){ PET.dzAct({action:'run-plan', keyType:r.plan.keyType, value:r.plan.value, confirm:true}); });
    plan.appendChild(fire);
  } else if(r.planRan){
    plan.innerHTML=''; plan.appendChild(h('p','',(r.planRan||[]).join(' · ')));
  }
};
/* Casework wiring — every form and button in the suite. */
PET.wireCasework = function(){
  var on=function(id, ev, fn){ var el=document.getElementById(id); if(el) el.addEventListener(ev, fn); };
  var val=function(id){ var el=document.getElementById(id); return el?el.value:''; };
  on('case-new','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/create', {name:val('case-new-title'), client:val('case-new-client'), scope:val('case-new-scope'), fields:{summary:val('case-new-summary'), type:val('case-new-type'), priority:val('case-new-priority'), tags:val('case-new-tags'), sensitive:document.getElementById('case-new-sensitive').checked}}).then(function(r){
      if(r.ok&&r.case){ PET.openCase(r.case.slug); caseMsg('Case opened — with its own chat standing by.'); } else caseMsg((r&&r.reason)||'The case could not be opened.');
    }); });
  on('case-draft-btn','click', function(){ PET.openDraft(); });
  on('draft-swipe','click', function(){ PET.swipeDraft(); });
  on('draft-form','submit', function(ev){ ev.preventDefault(); PET.submitDraft(); });
  on('case-note-form','submit', function(ev){ ev.preventDefault(); var text=val('case-note-text');
    var el=h('div'); PET.writeOrQueue('case-note', function(){ return PET.post('/api/cases/'+encodeURIComponent(PET.currentCase)+'/notes',{text:text}); }, {caseId:PET.currentCase, text:text}, el).then(function(){ PET.openCase(PET.currentCase); }); });
  on('case-status-save','click', function(){ PET.post('/api/cases/'+encodeURIComponent(PET.currentCase)+'/status',{status:val('case-status')}).then(function(){ PET.openCase(PET.currentCase); }); });
  on('case-sensitive-toggle','change', function(ev){
    var want=ev.target.checked;
    PET.post('/api/cases/update', {case:PET.currentCase, fields:{sensitive:want}}).then(function(r){
      if(r.ok&&r.case){ caseMsg(r.case.sensitive===want ? (want?'Sensitive is on — the bridge stored it.':'Sensitive is off — the bridge stored it.') : 'The bridge stored a different value than the flip asked for — showing what it holds.'); PET.renderCase(r.case); }
      else { caseMsg('The sensitive change could not be saved — the switch shows the stored state.'); PET.openCase(PET.currentCase); }
    }); });
  on('case-open-toggle','click', function(){
    PET.get('/api/cases/'+encodeURIComponent(PET.currentCase)).then(function(r){
      var slug=(r.case&&r.case.isOpen)?'':PET.currentCase;
      PET.post('/api/cases/open', {case:slug}).then(function(rr){ caseMsg(slug?'The open case is now this one — Navi files to it from chat.':'No case is open now.'); PET.openCase(PET.currentCase); });
    }); });
  on('case-chat-btn','click', function(){
    PET.post('/api/cases/chat', {case:PET.currentCase}).then(function(r){
      if(r.ok&&r.chatId){ PET.openChat(r.chatId); } else caseMsg((r&&r.reason)||'The case chat could not be opened.');
    }); });
  on('case-report-btn','click', function(){
    PET.post('/api/cases/report', {case:PET.currentCase}).then(function(r){
      if(r.ok){ var card=document.getElementById('case-report-card'); card.hidden=false;
        document.getElementById('case-report-text').textContent=r.report+(r.withheld?('\n— '+r.withheld+' internal note(s) withheld, and counted above.'):'');
        PET._reportText=r.report;
      } else caseMsg((r&&r.reason)||'The report could not be exported.');
    }); });
  on('case-report-dl','click', function(){
    var blob=new Blob([PET._reportText||''], {type:'text/markdown'}); var a=h('a'); a.href=URL.createObjectURL(blob); a.download='report.md'; a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
  });
  on('case-edit','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/update', {case:PET.currentCase, fields:{summary:val('ce-summary'), type:val('ce-type'), priority:val('ce-priority'), status:val('ce-status'), tags:val('ce-tags'), owner:val('ce-owner'), related:val('ce-related'), outcome:val('ce-outcome')}}).then(function(r){
      if(r.ok&&r.case){ caseMsg('Saved — the case shows what the bridge stored.'); PET.renderCase(r.case); } else caseMsg('The case could not be saved: '+((r&&r.reason)||'the bridge did not answer'));
    }); });
  on('finding-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/file', {case:PET.currentCase, kind:'finding', title:val('ff-title'), body:val('ff-body'), severity:val('ff-sev'), internal:document.getElementById('ff-internal').checked}).then(function(r){
      if(r.ok){ caseMsg('Finding filed.'); PET.openCase(PET.currentCase); } else caseMsg((r&&r.reason)||'The finding could not be filed.');
    }); });
  on('entity-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/register', {case:PET.currentCase, register:'entities', heading:val('ef-name'), fields:{type:val('ef-type'), role:val('ef-role')}, body:''}).then(function(r){
      if(r.ok&&r.case){ caseMsg('Entity added — confirmed, as your own filing.'); PET.renderCase(r.case); } else caseMsg((r&&r.reason)||'The entity could not be added.');
    }); });
  on('obs-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/register', {case:PET.currentCase, register:'observables', heading:val('of-value'), fields:{kind:val('of-kind')}, body:val('of-ctx')}).then(function(r){
      if(r.ok&&r.case){ caseMsg('Observable added — it now feeds the Wire matching.'); PET.renderCase(r.case); } else caseMsg((r&&r.reason)||'The observable could not be added.');
    }); });
  on('task-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/register', {case:PET.currentCase, register:'tasks', heading:val('tf-text'), fields:{}, body:''}).then(function(r){
      if(r.ok&&r.case){ caseMsg('Task added.'); PET.renderCase(r.case); } else caseMsg((r&&r.reason)||'The task could not be added.');
    }); });
  on('timeline-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/timeline', {case:PET.currentCase, title:val('tf-title'), body:val('tf-body')}).then(function(r){
      if(r.ok){ caseMsg('Entry added.'); PET.openCase(PET.currentCase); } else caseMsg((r&&r.reason)||'The entry could not be added.');
    }); });
  on('shelf-form','submit', function(ev){ ev.preventDefault();
    PET.post('/api/cases/shelf', {case:PET.currentCase, act:'add', card:{title:val('sf-title'), text:val('sf-text'), url:val('sf-url'), source:'case'}}).then(function(r){
      if(r.ok){ caseMsg('Card shelved.'); PET.openCase(PET.currentCase); } else caseMsg((r&&r.reason)||'The card could not be shelved.');
    }); });
  on('ev-upload','click', function(){
    var inp=document.getElementById('ev-file'); var f=inp.files&&inp.files[0];
    if(!f){ caseMsg('Pick the evidence file first.'); return; }
    var rd=new FileReader();
    rd.onload=function(){
      var b64=String(rd.result||'').split(',')[1]||'';
      PET.post('/api/cases/evidence', {case:PET.currentCase, name:f.name, dataBase64:b64, description:val('ev-desc'), acquired:val('ev-acq'), custody:val('ev-custody')}).then(function(r){
        if(r.ok){ caseMsg('Evidence filed — SHA-256 '+(r.evidence&&r.evidence.sha256||'')); PET.openCase(PET.currentCase); } else caseMsg((r&&r.reason)||'The evidence could not be filed.');
      });
    };
    rd.readAsDataURL(f);
  });
  on('vault-export-btn','click', function(){
    PET.get('/api/vault/export').then(function(r){
      var blob=new Blob([JSON.stringify(r.notes||[], null, 2)], {type:'application/json'}); var a=h('a'); a.href=URL.createObjectURL(blob); a.download='vault-export.json'; a.click(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 4000);
    }); });
  on('vault-folder-del','click', function(){
    var f=val('vault-folder'); var m=document.getElementById('vault-msg');
    if(!f){ m.textContent='Pick the folder above first — the folder filter is the selection.'; return; }
    PET.post('/api/vault/folder/delete', {folder:f}).then(function(r){ m.textContent=r.ok?('Folder deleted — '+r.deleted+' note(s) went with it.'):((r&&r.reason)||'Refused'); PET.views.vault(); });
  });
  on('dossier-run-form','submit', function(ev){ ev.preventDefault();
    PET.dzAct({action:'run', keyType:val('dz-type'), value:val('dz-value')}); });
  on('dz-plan-btn','click', function(){
    PET.dzAct({action:'plan', keyType:val('dz-type'), value:val('dz-value')}); });
  on('dossier-new-form','submit', function(ev){ ev.preventDefault();
    PET.dzAct({action:'new', title:val('dz-new-title')}); });
  on('dz-file-btn','click', function(){
    var d=PET.dossierState&&PET.dossierState.open; if(!d) return;
    PET.dzAct({action:'file', dossierId:d.id, case:val('dz-case-select')}); });
  on('dz-opencase-btn','click', function(){
    var d=PET.dossierState&&PET.dossierState.open; if(!d) return;
    PET.dzAct({action:'open-case', dossierId:d.id}).then(function(){ PET.views.cases(); }); });
  on('dz-merge-btn','click', function(){
    var d=PET.dossierState&&PET.dossierState.open; if(!d) return;
    PET.dzAct({action:'merge', keepId:d.id, dropId:val('dz-merge-select')}); });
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
  PET.wireCasework();
  document.getElementById('vault-search-btn').addEventListener('click', PET.views.vault);
  document.getElementById('note-new-btn').addEventListener('click', function(){ document.getElementById('note-id').value=''; document.getElementById('note-title').value=''; document.getElementById('note-text').value=''; document.getElementById('note-folder').value=''; PET.openSheet('sheet-note'); });
  document.getElementById('note-form').addEventListener('submit', function(ev){ ev.preventDefault(); var id=document.getElementById('note-id').value; var payload={title:document.getElementById('note-title').value, text:document.getElementById('note-text').value, folder:document.getElementById('note-folder').value};
    var el=h('div'); var direct=id? function(){ return PET.post('/api/vault/notes/'+encodeURIComponent(id), payload); } : function(){ return PET.post('/api/vault/notes', payload); };
    if(id) payload.id=id;
    PET.writeOrQueue('vault-note', direct, payload, el).then(function(){ PET.closeSheets(); PET.views.vault(); }); });
  document.getElementById('note-delete').addEventListener('click', function(){ var id=document.getElementById('note-id').value; if(id) PET.post('/api/vault/notes/'+encodeURIComponent(id)+'/delete').then(function(){ PET.closeSheets(); PET.views.vault(); }); });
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
