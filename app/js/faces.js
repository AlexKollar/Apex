"use strict";
// faces.js: Names and faces in the thread: the operator's name, message
// avatars, and the Operator Badge.

function opName() { return (CONFIG.operatorName || "").trim() || "Operator"; }
// ---- Issue #116: chat faces -------------------------------------
// Navi's picture is the bundled lamp-post portrait asset; the
// operator's is theirs (upload in Settings -> Operator) or a
// generated placeholder until they set one. An Operator Badge is a
// self-portrait in the #100 card format with its payload inside the
// picture (tEXt, keyword navi-badge) - it is NEVER a credential:
// nothing anywhere reads a badge to authenticate anyone, and a
// damaged payload simply reads as no badge at all.
var NAVI_PORTRAIT_SRC = "assets/navi-portrait.jpg";
function fmtMsgTime(ts) {
  if (!ts) return "";
  var d = new Date(ts < 1e12 ? ts * 1000 : ts), now = new Date();
  var t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (d.toDateString() === now.toDateString()) return t;
  return d.toLocaleDateString([], { month: "short", day: "numeric" }) + ", " + t;
}
function msgName(m) {
  if (!m) return "";
  if (m.who === "YOU") return opName();
  if (m.who === "NAVI") return "Navi";
  if (m.who === "SHELL") return "Shell";
  return m.who || "";
}
function msgWhoHtml(m) {
  var t = fmtMsgTime(m && m.ts);
  return esc(msgName(m)) + (t ? " &middot; " + esc(t) : "");
}
function callTurnHtml(t) {
  // One call-transcript turn (issue #116): the same face, name and
  // timestamp the chat thread wears, with the spoken marker kept.
  var m = { who: String((t && t.who) || "").toUpperCase(), ts: t && t.ts, text: t && t.text };
  var who = msgWhoHtml(m) + " &middot; SPOKEN";
  return "<div class='msg'><div class='msg-row'>" + msgAvatarHtml(m) + "<div class='msg-body'><div class='who'>" + who + "</div>" + (t.text ? "<div>" + esc(t.who === "NAVI" ? stripCite(t.text) : t.text) + "</div>" : "") + (t.who === "NAVI" ? pillRow(null, t.sources, t.shard) : "") + (t.exec ? execHtml(t.exec) : "") + "</div></div></div>";
}
var badgeNodeName = "";
function refreshBadgeInfo() {
  if (CONFIG.backend !== "live" || badgeNodeName) return;
  fetch("/api/operator/badge-info").then(function (r) { return r.json(); }).then(function (j) { if (j && j.nodeName) badgeNodeName = String(j.nodeName); }).catch(function () {});
}
function badgeFaceHtml() {
  // The operator's chat picture CAN be the badge's face: with a
  // badge set, the face window (300x300 at 114,118 in the 528x616
  // card) is shown as the picture. The crop is presentational only.
  return CONFIG.operatorBadge || "";
}
var _opPlaceholderCache = {};
function operatorPlaceholderSrc(name) {
  var key = name || "Operator";
  if (_opPlaceholderCache[key]) return _opPlaceholderCache[key];
  try {
    var cv = document.createElement("canvas"); cv.width = 96; cv.height = 96;
    var cx = cv.getContext("2d");
    var seed = 0; for (var i = 0; i < key.length; i++) seed = (seed * 31 + key.charCodeAt(i)) >>> 0;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    cx.fillStyle = "#101418"; cx.fillRect(0, 0, 96, 96);
    var cell = 12;
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      if (rnd() < 0.30) { cx.fillStyle = "rgba(255,111,97,0.30)"; cx.fillRect(x * cell, y * cell, cell, cell); }
    }
    cx.fillStyle = "#ff6f61"; cx.font = "bold 44px sans-serif";
    cx.textAlign = "center"; cx.textBaseline = "middle";
    cx.fillText((key.trim().charAt(0) || "O").toUpperCase(), 48, 52);
    _opPlaceholderCache[key] = cv.toDataURL("image/png");
  } catch (e) { _opPlaceholderCache[key] = ""; }
  return _opPlaceholderCache[key];
}
function operatorPictureSrc() {
  if (CONFIG.operatorPicture) return CONFIG.operatorPicture;
  var bf = badgeFaceHtml();
  if (bf) return bf;
  return operatorPlaceholderSrc(opName());
}
function msgAvatarHtml(m) {
  if (!m) return "";
  // v0.6.16e (#356): her message icons read from the SAME
  // source of truth as the presence bar — presenceAvatarSrc():
  // Row's Own Mode on + a synced OnlyNavi picture → her chats
  // wear it; off, or no synced copy → the Apex portrait, never
  // broken. One rule, both surfaces, no second copy of it.
  if (m.who === "NAVI") return "<img class='m-av' src='" + esc(presenceAvatarSrc()) + "' alt=''>";
  if (m.who === "YOU") return "<img class='m-av' src='" + esc(operatorPictureSrc()) + "' alt=''>";
  if (m.who === "SHELL") return "<span class='m-av m-av-shell' aria-hidden='true'>&gt;_</span>";
  return "<span class='m-av m-av-shell' aria-hidden='true'></span>";
}
// PNG chunk plumbing for the badge payload (same tEXt discipline as
// the bridge's cartridges: keyword + JSON, invalid = absent).
var _crcTable = null;
function _crc32(bytes) {
  if (!_crcTable) {
    _crcTable = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      _crcTable[n] = c >>> 0;
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = _crcTable[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}
function _pngChunk(type, data) {
  var out = new Uint8Array(12 + data.length);
  var dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (var i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  var crcData = new Uint8Array(4 + data.length);
  for (var j = 0; j < 4; j++) crcData[j] = type.charCodeAt(j);
  crcData.set(data, 4);
  dv.setUint32(8 + data.length, _crc32(crcData));
  return out;
}
function _bytesToDataURL(bytes, mime) {
  var bin = "";
  for (var i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
  return "data:" + mime + ";base64," + btoa(bin);
}
function _dataURLToBytes(dataURL) {
  var b64 = String(dataURL || "").split(",")[1] || "";
  var bin = atob(b64);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function badgeParse(dataURL) {
  try {
    var bytes = _dataURLToBytes(dataURL);
    if (bytes.length < 8 || bytes[0] !== 0x89 || bytes[1] !== 0x50) return null;
    var pos = 8;
    while (pos + 8 <= bytes.length) {
      var len = (bytes[pos] << 24) | (bytes[pos + 1] << 16) | (bytes[pos + 2] << 8) | bytes[pos + 3];
      var type = String.fromCharCode(bytes[pos + 4], bytes[pos + 5], bytes[pos + 6], bytes[pos + 7]);
      if (type === "tEXt") {
        var data = bytes.subarray(pos + 8, pos + 8 + len);
        var nul = data.indexOf(0);
        if (nul > 0) {
          var kw = String.fromCharCode.apply(null, data.subarray(0, nul));
          if (kw === "navi-badge") {
            var payload = JSON.parse(new TextDecoder().decode(data.subarray(nul + 1)));
            if (payload && payload.kind === "operator-badge") return payload;
            return null;
          }
        }
      }
      if (type === "IEND") break;
      pos += 12 + len;
    }
  } catch (e) { return null; }
  return null;
}
function badgeForge(faceImg, name, nodeName, cb) {
  // Signature note: badgeForge(faceImg, name, nodeName, cb) — the
  // node name is part of the self-asserted payload (issue #116).
  var W = 528, H = 616;
  var cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  var cx = cv.getContext("2d");
  cx.fillStyle = "#0a0a0c"; cx.fillRect(0, 0, W, H);
  cx.fillStyle = "#ff6f61"; cx.fillRect(0, 0, W, 54); cx.fillRect(0, H - 54, W, 54);
  cx.fillStyle = "#0a0a0c"; cx.font = "bold 25px sans-serif"; cx.textAlign = "center"; cx.textBaseline = "middle";
  cx.fillText("OPERATOR BADGE", W / 2, 28);
  cx.font = "bold 17px sans-serif";
  cx.fillText("A P E X", W / 2, H - 27);
  var wx = (W - 300) / 2, wy = 118;
  cx.fillStyle = "#101418"; cx.fillRect(wx - 6, wy - 6, 312, 312);
  if (faceImg) {
    var s = Math.max(300 / faceImg.width, 300 / faceImg.height);
    var dw = faceImg.width * s, dh = faceImg.height * s;
    cx.save(); cx.beginPath(); cx.rect(wx, wy, 300, 300); cx.clip();
    cx.drawImage(faceImg, wx + (300 - dw) / 2, wy + (300 - dh) / 2, dw, dh);
    cx.restore();
  } else {
    var ph = new Image();
    ph.onload = function () {
      cx.drawImage(ph, wx, wy, 300, 300);
      badgeForgeFinish(cv, cx, name, nodeName, cb);
    };
    ph.onerror = function () { badgeForgeFinish(cv, cx, name, nodeName, cb); };
    ph.src = operatorPlaceholderSrc(name);
    return;
  }
  badgeForgeFinish(cv, cx, name, nodeName, cb);
}
function badgeForgeFinish(cv, cx, name, nodeName, cb) {
  var W = 528, H = 616;
  cx.fillStyle = "#e8e8ea"; cx.textAlign = "center"; cx.textBaseline = "middle";
  var label = (name || "Operator").toUpperCase();
  var size = 34;
  cx.font = "bold " + size + "px sans-serif";
  while (cx.measureText(label).width > W - 60 && size > 14) { size -= 2; cx.font = "bold " + size + "px sans-serif"; }
  cx.fillText(label, W / 2, 478);
  cx.font = "15px sans-serif"; cx.fillStyle = "#9a9aa2"; cx.textAlign = "left";
  cx.fillText("OPERATOR - APEX", 18, 528);
  cx.textAlign = "right";
  cx.fillText("V1", W - 18, 528);
  cv.toBlob(function (blob) {
    if (!blob) { cb(null); return; }
    blob.arrayBuffer().then(function (buf) {
      var png = new Uint8Array(buf);
      var payloadObj = { kind: "operator-badge", name: name || "Operator", v: 1 };
      if (nodeName) payloadObj.node = String(nodeName).slice(0, 80);
      var payload = JSON.stringify(payloadObj);
      var textData = new TextEncoder().encode("navi-badge\0" + payload);
      var chunk = _pngChunk("tEXt", textData);
      var ihdrLen = (png[8] << 24) | (png[9] << 16) | (png[10] << 8) | png[11];
      var cut = 8 + 12 + ihdrLen;
      var out = new Uint8Array(png.length + chunk.length);
      out.set(png.subarray(0, cut), 0);
      out.set(chunk, cut);
      out.set(png.subarray(cut), cut + chunk.length);
      cb(_bytesToDataURL(out, "image/png"));
    }).catch(function () { cb(null); });
  }, "image/png");
}
