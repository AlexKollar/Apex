/* outbox.js — queues writes offline / on network failure; flushes in order via POST /api/outbox. */
window.PET = window.PET || {};
PET.outbox = {
  key:'pet-outbox',
  list:function(){ try{ return JSON.parse(localStorage.getItem(this.key)||'[]'); }catch(e){ return []; } },
  save:function(q){ localStorage.setItem(this.key, JSON.stringify(q)); PET.outbox.renderBadge(); },
  add:function(kind, payload){
    var q=this.list(); var id='c'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
    q.push({clientId:id, kind:kind, payload:payload, queuedAt:Date.now()}); this.save(q); this.flush(); return id;
  },
  renderBadge:function(){ var n=this.list().length; var el=document.getElementById('outbox-badge'); if(el){ el.textContent = n? (n+' pending') : ''; el.style.display = n? '' : 'none'; } },
  flush:function(){
    var q=this.list(); if(!q.length || !navigator.onLine) return;
    var self=this;
    PET.post('/api/outbox', {writes:q.map(function(w){return {clientId:w.clientId, kind:w.kind, payload:w.payload};})})
    .then(function(res){
      if(!res || !res.receipts) return;
      var done={}; res.receipts.forEach(function(r){ if(r.ok) done[r.clientId]=r; });
      var left=q.filter(function(w){ return !done[w.clientId]; });
      self.save(left);
      document.querySelectorAll('[data-client]').forEach(function(el){
        var r=done[el.getAttribute('data-client')]; if(r){ el.classList.remove('pending'); var s=el.querySelector('.pending-note'); if(s) s.textContent='Sent'; }
      });
    }).catch(function(){ /* stays queued */ });
  }
};
window.addEventListener('online', function(){ PET.outbox.flush(); });
/* writeOrQueue: try direct POST; on network failure queue with clientId and mark pending in place. */
PET.writeOrQueue = function(kind, directFn, payload, pendingEl){
  if(!navigator.onLine){ var id=PET.outbox.add(kind,payload); if(pendingEl) pendingEl.setAttribute('data-client',id); return Promise.resolve({ok:false, queued:true, clientId:id}); }
  return directFn().catch(function(e){ var id=PET.outbox.add(kind,payload); if(pendingEl) pendingEl.setAttribute('data-client',id); return {ok:false, queued:true, clientId:id}; });
};
