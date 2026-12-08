"use strict";
// util.js: Small helpers every other file uses.
// One of the app's classic scripts; index.html loads them in order
// and they share one global scope.

// esc(s): text made safe to put in markup, in element content or in
// an attribute value with either quote. Views build HTML as strings
// and put names from GitHub, Mesh peers and the Fedinet inside
// single-quoted attributes, so a quote must never pass through raw:
// a chip named  x' onfocus='…  would otherwise add an attribute.
function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
