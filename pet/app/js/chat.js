/* chat.js — chat list sheet, conversation, composer, push-to-talk, call surface, presence strip. */
window.PET = window.PET || {};
PET.chatId = null;
PET.loadChatList = function(){
  PET.get('/api/chats').then(function(r){
    var el=document.getElementById('chat-list'); el.innerHTML='';
    (r.chats||[]).forEach(function(c){
      var row=document.createElement('div'); row.className='chatrow';
      var b=document.createElement('button'); b.className='rowitem';
      b.innerHTML='<span class="grow">'+PET.esc(c.title)+'<small>'+PET.esc(c.turns||0)+' turns</small></span>';
      b.addEventListener('click', function(){ PET.closeSheets(); PET.openChat(c.id); });
      /* Workstream A: every chat row carries a proper delete
         button. Deleting asks first — the row itself becomes the
         confirmation — and the deletion is real: the store drops
         the chat and its turns, so backups and exports no longer
         carry it. Deleting the open chat lands on the most recent
         remaining chat, or a fresh one when none remain. */
      var del=document.createElement('button'); del.className='danger'; del.textContent='Delete';
      del.setAttribute('aria-label','Delete chat '+(c.title||''));
      del.addEventListener('click', function(){
        row.innerHTML='';
        var note=document.createElement('p'); note.className='grow';
        note.textContent='Delete \u201C'+(c.title||'this chat')+'\u201D and its turns?';
        var yes=document.createElement('button'); yes.className='danger'; yes.textContent='Delete';
        var no=document.createElement('button'); no.textContent='Keep';
        no.addEventListener('click', function(){ PET.loadChatList(); });
        yes.addEventListener('click', function(){
          PET.post('/api/chats/'+encodeURIComponent(c.id)+'/delete', {}).then(function(res){
            if(res && res.ok===false){ note.textContent=res.reason||'The chat could not be deleted.'; return; }
            if(PET.chatId===c.id){
              PET.closeSheets();
              PET.get('/api/chats').then(function(rr){
                var rest=rr.chats||[];
                if(rest.length){ PET.openChat(rest[0].id); }
                else { PET.post('/api/chats',{}).then(function(nr){ PET.openChat(nr.chat.id); }); }
              });
            } else {
              PET.loadChatList();
            }
          });
        });
        row.appendChild(note); row.appendChild(yes); row.appendChild(no);
      });
      row.appendChild(b); row.appendChild(del);
      el.appendChild(row);
    });
  }).catch(function(){ document.getElementById('chat-list').innerHTML='<p class="muted">'+PET.esc(PET.cache.age('chats'))+'</p>'; });
};
PET.openChat = function(id){
  PET.chatId=id; PET.cancelClear(); PET.showView('chat');
};
/* Turn loading lives here, NOT in openChat: views.chat refreshes
   through loadTurns, so showView('chat') can never re-enter
   openChat (the shipped cycle recursed to a RangeError and the
   chat never opened — field-fix round, 2026-12-11). */
PET.loadTurns = function(){
  var id=PET.chatId; if(!id) return;
  PET.get('/api/chats/'+encodeURIComponent(id)).then(function(r){
    if(PET.chatId!==id) return;
    PET.renderTurns((r.chat&&r.chat.turns)||[]);
    document.getElementById('chat-title').textContent=(r.chat&&r.chat.title)||'Chat';
  }).catch(function(){});
};
PET.scrollTurns = function(){
  var t=document.getElementById('turns'); if(t) t.scrollTop=t.scrollHeight;
};
PET.renderTurns = function(turns){
  var el=document.getElementById('turns'); el.innerHTML='';
  turns.forEach(function(t){
    var d=document.createElement('div'); d.className='msg'+(t.role==='user'?' me':'');
    d.innerHTML='<small>'+PET.esc(t.role)+(t.via?' · '+PET.esc(t.via):'')+'</small><div>'+PET.esc(t.text)+'</div>';
    el.appendChild(d);
  });
  PET.scrollTurns();
};
/* The composer is one bar of one height: the textarea rests at a
   single line (Send's height) and grows with wrapped text up to
   its max-height; the composer's align-items:stretch keeps Send
   at exactly the textarea's height in every state (Alex,
   2026-12-11 field ruling). */
PET.fitComposer = function(){
  var ta=document.getElementById('composer-text'); if(!ta) return;
  ta.style.height='auto';
  ta.style.height=Math.min(ta.scrollHeight, 120)+'px';
};
/* /clear (Workstream A): a composer command, intercepted in
   sendChat before anything is posted — it never reaches the
   engine as a message. It clears the CURRENT chat's turns only,
   behind the inline confirmation in the chat view; her
   per-account Memory is NOT wiped (memory management lives in
   Persona Studio). /clear is the only slash-command. */
PET.askClearChat = function(){
  if(!PET.chatId) return;
  var bar=document.getElementById('clear-confirm'); if(bar) bar.style.display='';
};
PET.cancelClear = function(){
  var bar=document.getElementById('clear-confirm'); if(bar) bar.style.display='none';
};
PET.confirmClear = function(){
  var id=PET.chatId; PET.cancelClear(); if(!id) return;
  PET.post('/api/chats/'+encodeURIComponent(id)+'/clear', {}).then(function(res){
    if(res && res.ok===false){
      var el=document.getElementById('chat-err');
      if(el) el.textContent=res.reason||'The chat could not be cleared.';
      return;
    }
    PET.renderTurns([]);
  });
};
PET.sendChat = function(){
  var ta=document.getElementById('composer-text'); var text=ta.value.trim(); if(!text) return;
  if(text==='/clear'){ ta.value=''; PET.fitComposer(); PET.askClearChat(); return; }
  var send=function(id){
    var d=document.createElement('div'); d.className='msg me pending';
    d.innerHTML='<small>you</small><div>'+PET.esc(text)+'</div><small class="pending-note">Sending…</small>';
    document.getElementById('turns').appendChild(d); ta.value=''; PET.fitComposer(); PET.scrollTurns();
    PET.writeOrQueue('chat-send', function(){ return PET.post('/api/chats/'+encodeURIComponent(id)+'/send', {text:text}); }, {chatId:id, text:text}, d)
    .then(function(res){
      if(res && res.queued){ d.querySelector('.pending-note').textContent='Queued — will send on reconnect'; return; }
      d.classList.remove('pending'); d.querySelector('.pending-note').textContent='';
      if(res && res.reply){ var r=document.createElement('div'); r.className='msg'; r.innerHTML='<small>Navi'+(res.via?' · '+PET.esc(res.via):'')+'</small><div>'+PET.esc(res.reply)+'</div>'; document.getElementById('turns').appendChild(r); if(res.reply) PET.speak(res.reply, true); }
      PET.scrollTurns();
    });
  };
  if(PET.chatId){ send(PET.chatId); }
  else { PET.post('/api/chats', {}).then(function(r){ PET.chatId=r.chat.id; send(PET.chatId); }); }
};
PET.speak = function(text, onlyIfCall){
  if(onlyIfCall && !document.getElementById('call').classList.contains('on')) return;
  PET.post('/api/voice/speak', {text:text}).then(function(res){
    if(res instanceof Blob){ var u=URL.createObjectURL(res); var a=new Audio(u); a.play().catch(function(){}); }
    else if(res && res.ok===false){ var el=document.getElementById('call-status'); if(el) el.textContent = res.reason||res.fallback||'Voice unavailable'; }
  }).catch(function(){});
};
/* Push-to-talk: Web Speech where available, else record + POST /api/voice/stt */
PET.ptt = { rec:null, chunks:[], stream:null };
PET.pttStart = function(){
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if(SR){ var r=new SR(); r.lang='en-US'; r.onresult=function(e){ document.getElementById('composer-text').value = e.results[0][0].transcript; }; r.onerror=function(){}; r.start(); PET.ptt.rec=r; return; }
  if(!navigator.mediaDevices) return;
  navigator.mediaDevices.getUserMedia({audio:true}).then(function(stream){
    PET.ptt.stream=stream; PET.ptt.chunks=[]; var mr=new MediaRecorder(stream); PET.ptt.rec=mr;
    mr.ondataavailable=function(e){ PET.ptt.chunks.push(e.data); };
    mr.onstop=function(){
      stream.getTracks().forEach(function(t){t.stop();});
      var blob=new Blob(PET.ptt.chunks,{type:'audio/webm'}); var fr=new FileReader();
      fr.onload=function(){
        PET.post('/api/voice/stt', {audio_b64:String(fr.result).split(',')[1]}).then(function(res){
          if(res.ok) document.getElementById('composer-text').value=res.text||'';
          else { var el=document.getElementById('chat-err'); el.textContent = res.reason||'Speech recognition unavailable'; }
        });
      }; fr.readAsDataURL(blob);
    };
    mr.start();
  });
};
PET.pttStop = function(){ if(PET.ptt.rec){ try{ PET.ptt.rec.stop(); }catch(e){} PET.ptt.rec=null; } };
document.addEventListener('DOMContentLoaded', function(){
  document.getElementById('send-btn').addEventListener('click', PET.sendChat);
  document.getElementById('clear-yes').addEventListener('click', PET.confirmClear);
  document.getElementById('clear-no').addEventListener('click', PET.cancelClear);
  /* Enter sends; Shift+Enter is a newline (Alex, 2026-12-11 field ruling). */
  document.getElementById('composer-text').addEventListener('keydown', function(e){
    if(e.key==='Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); PET.sendChat(); }
  });
  document.getElementById('composer-text').addEventListener('input', PET.fitComposer);
  document.getElementById('chat-list-btn').addEventListener('click', function(){ PET.loadChatList(); PET.openSheet('sheet-chats'); });
  document.getElementById('new-chat-btn').addEventListener('click', function(){ PET.post('/api/chats',{}).then(function(r){ PET.closeSheets(); PET.openChat(r.chat.id); }); });
  document.getElementById('call-btn').addEventListener('click', function(){ document.getElementById('call').classList.add('on'); document.getElementById('call-name').textContent='Navi'; document.getElementById('call-status').textContent='Connected'; });
  document.getElementById('end-call-btn').addEventListener('click', function(){ document.getElementById('call').classList.remove('on'); });
  document.getElementById('call-ptt').addEventListener('pointerdown', function(e){ e.preventDefault(); PET.pttStart(); });
  document.getElementById('call-ptt').addEventListener('pointerup', function(){ PET.pttStop(); setTimeout(PET.sendChat, 600); });
});
