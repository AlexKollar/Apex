"use strict";
// menu.js: The menu's model: destinations, groups, labels and icons.

var NAV = ["Chat", "NocturneRow", "Chips", "ChipDeck", "RAG", "PersonaStudio", "WarRoom", "Vault", "DHD", "Mesh", "Federation", "Seraph", "GitHub", "Docs", "Settings", "Guardian"];
// The grouped menu (0.1.9e Build 4): Chat pinned at the top; the
// Network group (Federation / Mesh / DHD — Node and DHD both open
// the DHD view, whose page holds the Node controls); the flat work
// surfaces; and the Utilities drop-up at the foot. NAV keeps
// every REACHABLE view key for the active-state sweep; NAV_GROUPS
// drives what the menu renders, and the Memory view is retired —
// its chats live on in the status pane's Chats tab (Build 6,
// #108), its memory entries under Settings -> Operator (the
// operator's file) and Settings -> Persona (hers).
// Build 6 (#106): the Updater leaves the flat block for
// Utilities. The drop-up's children paint above its header in
// DOM order (the container is a plain column), so the child
// list IS the on-screen reading order, top to bottom:
// Settings, Updater, GitHub, Docs — verified in pixels by the
// real-browser geometry gate, not just in the markup.
// Navi (Build 6, #112, as amended by #113): her mind
// and tools — Chips, ChipDeck, RAG. v0.7.2e (#396):
// Nocturne Row closes the group, after RAG — her chips,
// her deck, her library, her crew's record and her show.
// (Voice was drafted into
// this group for one amendment and retired as a view by the
// next; it lives in Settings → Voice now, and appears nowhere
// in the menu.) Build 12 (#137): the Vault leaves the flat row
// for the new Casework group, seated directly under Case
// Files — the first app — because the desk and the casework
// are one work surface now. Nav placement only: the Vault's
// view, route and behavior are exactly as #134/#135 left them.
var NAV_GROUPS = {
  network: { label: "Network", children: [["Federation", "Federation"], ["FediChat", "FediChat"], ["Mesh", "Mesh"], ["DHD", "DHD"], ["Doors", "Doors"]] },
  siem: { label: "SIEM", children: [["Seraph", "Seraph"]] },
  navi: { label: "Navi", children: [["Chips", "Chips"], ["ChipDeck", "ChipDeck"], ["RAG", "RAG"], ["Persona Studio", "PersonaStudio"], ["Nocturne Row", "NocturneRow"], ["War Room", "WarRoom"]] },
  // Build 9: the Threat Intelligence section wears a new display
  // name — The Wire — and the CTF Board's separate menu entry is
  // retired into the CTFs tab inside it (the board's home now).
  // Display only: the view keys (ThreatIntel, CTFBoard) and every
  // internal name stay exactly as they were; only the labels moved.
  apps: { label: "Casework", children: [["The Wire", "ThreatIntel"], ["Case Files", "CaseFiles"], ["The Dossier", "Dossier"], ["Vault", "Vault"]] },
  utilities: { label: "Utilities", children: [["Settings", "Settings"], ["GitHub", "GitHub"], ["Docs", "Docs"], ["Guardian", "Guardian"], ["Sync", "Sync"]] }
};
var NAV_FLAT = ["Chat"];
// Display names (0.1.9e, issue #92; the pipe separator is Build 4):
// the view keys stay what they have always been; the labels wear
// the product line — Apex | DHD, Apex | Mesh.
var NAV_LABELS = { DHD: "DHD", Mesh: "Mesh", Federation: "Federation" };
function navLabel(name) { return NAV_LABELS[name] || name; }
// Every menu option carries its own icon beside the label (the same
// Lucide-style stroke set the Apex test bench uses). Collapsed
// to its rail, the icon alone identifies the view.
var NAV_ICON_PATHS = {
  Home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M9 22V12h6v10"/>',
  Chat: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  Voice: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>',
  Chips: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  Memory: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/>',
  RAG: '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
  Vault: '<path d="M4 4a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6a2 2 0 0 1-2-2z"/><path d="M8 2v20"/><path d="M12 7h5"/><path d="M12 11h5"/>',
  CaseFiles: '<path d="M4 7a2 2 0 0 1 2-2h4l2 2h6a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><path d="M4 7h16"/><circle cx="16.6" cy="15.6" r="3.1"/><path d="M19 18l2.4 2.4"/>',
  Updater: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  GitHub: '<path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/>',
  Settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  Docs: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  Guardian: '<path d="M12 22s8-3.6 8-10V5l-8-3-8 3v7c0 6.4 8 10 8 10z"/><path d="M5.5 12h3.7l1.6-3.2 2.9 6.4 1.6-3.2h3.2"/>',
  Sync: '<path d="M21 12a9 9 0 1 1-2.6-6.3"/><path d="M21 3v6h-6"/>',
  // Threat Intelligence wears the radar — the standing watch, sweeping for
  // what is coming (0.1.9 full release; the Center shipped in Build 15 with
  // no entry here and its nav child rendered an empty frame — issue #168).
  ThreatIntel: '<path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/><path d="M4 6h.01"/><path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/><path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/><path d="M12 18h.01"/><path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/><circle cx="12" cy="12" r="2"/><path d="m13.41 10.59 5.66-5.66"/>',
  Doors: '<rect x="5" y="3" width="14" height="18" rx="1.5"/><circle cx="15.5" cy="12" r="1.1" fill="currentColor" stroke="none"/>',
  // NocturneRow carries no stroke glyph any more: v0.7.2e
  // (#396) seats the Row's own mark — the site's logo.png,
  // bundled at assets/row-logo.png — in its menu slot;
  // navIcon renders the image for it (see below).
  Seraph: '<circle cx="12" cy="12" r="8.6"/><circle cx="12" cy="12" r="4.6"/><path d="M12 9.4c.9 1.3 1.7 2.1 1.7 3.2a1.7 1.7 0 1 1-3.4 0c0-1.1.8-1.9 1.7-3.2z"/>',
  // v0.7.10e (#432): the War Room — crossed swords over a
  // round table's ring, in the same stroke family.
  WarRoom: '<circle cx="12" cy="12" r="8.6"/><path d="M6.5 6.5l7 7"/><path d="M17.5 6.5l-7 7"/><path d="M5 9l1.5-1.5L9 5"/><path d="M19 9l-1.5-1.5L15 5"/>',
  // v0.9.4e: Persona Studio shipped in Chapter 0.9 with NO
  // entry in this map and no navIcon special case, so its
  // nav child rendered the fallback's empty frame — the
  // #168 shape, standing in the Navi group beside three
  // glyph-carrying siblings (Alex's field note, Live Test
  // Three: "persona studio still does not hold an icon" —
  // the v0.9.2e icon wired the Studio's header mark only).
  // The glyph is the Studio's mark in the nav's own stroke
  // family: the faceted mask of the header artwork, split
  // clean down the middle into two non-matching halves — a
  // diamond eye and facet lines on the left, a round eye
  // and its own facet on the right.
  PersonaStudio: '<path d="M12 3a7.5 7.5 0 0 1 7.5 7.5c0 5-3.4 10.5-7.5 10.5S4.5 15.5 4.5 10.5A7.5 7.5 0 0 1 12 3z"/><path d="M12 3v18"/><path d="M7.1 10.3l1.7-1.4 1.7 1.4-1.7 1.4z"/><circle cx="15.6" cy="10.2" r="1.25"/><path d="M5.3 14.6l4.4-.9"/><path d="M18.7 16.8l-4.2-.6"/>',
  // (NocturneRow is NOT missing from this map by the same
  // construction: navIcon special-cases it to the Row's
  // mask span — v0.7.3e #403 — above the map lookup. The
  // v0.9.4e completeness sweep flagged it once, read the
  // special case, and stood down.)
};
// The DHD glyph (build .74): the same dial the bench draws - an
// outer ring, twelve plain wedge buttons, one large center circle.
// Ring and wedges take currentColor, which the themes resolve like
// the other nav icons (per-theme .nav-ico-dhd rules ride the theme
// blocks); the center keeps its warm red-orange in every theme.
function dhdGlyphSvg() {
  var inner = "<circle cx='12' cy='12' r='11.2' fill='none' stroke='currentColor' stroke-width='1.6'/>";
  for (var i = 0; i < 12; i++) {
    var a0 = (i * 30 - 90 - 11) * Math.PI / 180, a1 = (i * 30 - 90 + 11) * Math.PI / 180;
    var rO = 10.1, rI = 6.6;
    var p = function (r, a) { return (12 + r * Math.cos(a)).toFixed(2) + " " + (12 + r * Math.sin(a)).toFixed(2); };
    inner += "<path d='M " + p(rO, a0) + " A " + rO + " " + rO + " 0 0 1 " + p(rO, a1) + " L " + p(rI, a1) + " A " + rI + " " + rI + " 0 0 0 " + p(rI, a0) + " Z' fill='currentColor' stroke='none' opacity='0.9'/>";
  }
  inner += "<circle cx='12' cy='12' r='4.9' fill='#f4502a' stroke='none'/>";
  return inner;
}
// The Mesh glyph (build .86's two-hexagon Hexlink, redrawn in
// Build 6, #111): the HEX TRIO — three hexagon outlines in a
// triangular cluster, one above and two below, edges just
// touching, a node dot at each center. The operator's verdict
// on the pair was that it read as a horizontal Venn diagram;
// three is the mark. Same stroke family, same nav-ico-mesh
// class, so the themes tune it the way they tune .nav-ico-dhd.
function meshGlyphSvg() {
  return "<path d='M12 3l3.72 2.15v4.3L12 11.6l-3.72-2.15V5.15z'/><path d='M7.6 10.1l3.72 2.15v4.3L7.6 18.7l-3.72-2.15v-4.3z'/><path d='M16.4 10.1l3.72 2.15v4.3l-3.72 2.15-3.72-2.15v-4.3z'/><circle cx='12' cy='7.3' r='1.15' fill='currentColor' stroke='none'/><circle cx='7.6' cy='14.4' r='1.15' fill='currentColor' stroke='none'/><circle cx='16.4' cy='14.4' r='1.15' fill='currentColor' stroke='none'/>";
}
// The FediChat glyph (v0.5.4e, #269 — the room mark, the
// operator's pick): a message-circle bubble holding the
// federation triangle as three filled node-dots on hairline
// links — Chat's bubble, Federation's triangle, Mesh's
// filled dots in one mark. Phase 1 shipped the destination
// with no icon at all (an empty frame — the #168 shape);
// the nav-icon completeness bench leg now refuses that.
function fedichatGlyphSvg() {
  return "<path d='M7.9 20A9 9 0 1 0 4 16.1L2 22Z'/><path d='M12 8l-3.4 6.2M12 8l3.4 6.2M8.6 14.2h6.8' stroke-width='1'/><circle cx='12' cy='8' r='1.25' fill='currentColor' stroke='none'/><circle cx='8.6' cy='14.2' r='1.25' fill='currentColor' stroke='none'/><circle cx='15.4' cy='14.2' r='1.25' fill='currentColor' stroke='none'/>";
}
// (Build 7, #126: the Node child's own glyph — Build 6's #111
// server tower — retired with the rail child it was drawn for.
// Apex Node keeps its DHD page and its Servers row; it simply
// has no rail slot and therefore no rail glyph.)

function chipdeckGlyphSvg() {
  return "<circle cx='6.2' cy='5.4' r='1.9'/><circle cx='6.2' cy='12' r='1.9'/><circle cx='6.2' cy='18.6' r='1.9'/><path d='M9.4 3.6h9.1a1.9 1.9 0 0 1 1.9 1.9v13a1.9 1.9 0 0 1-1.9 1.9H9.4'/><path d='M15.9 8.2l3.1 4.6h-6.2z'/>";
}
function dossierGlyphSvg() {
  // The Dossier (v0.5.6e, #260): the person file — candidate
  // B, the mark Alex picked from three: a folder tab, the
  // head-and-shoulders on the record, two ruled lines.
  return "<path d='M3.5 6.5a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2v8.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z'/><circle cx='10' cy='11.2' r='1.9'/><path d='M6.9 17.3c.5-1.5 1.7-2.3 3.1-2.3s2.6.8 3.1 2.3'/><path d='M15.4 12h3.4M15.4 15.2h3.4'/>";
}
function navIcon(name) {
  if (name === "Network") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='2.5' y='3.5' width='19' height='7' rx='1.8'/><rect x='2.5' y='13.5' width='19' height='7' rx='1.8'/><circle cx='6.5' cy='7' r='1' fill='currentColor' stroke='none'/><circle cx='6.5' cy='17' r='1' fill='currentColor' stroke='none'/></svg>";
  if (name === "Utilities") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z'/></svg>";
  if (name === "ChipDeck") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-deck'>" + chipdeckGlyphSvg() + "</svg>";
  if (name === "Mesh") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-mesh'>" + meshGlyphSvg() + "</svg>";
  if (name === "Federation") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-fed'><circle cx='12' cy='5' r='2.6'/><circle cx='5' cy='18' r='2.6'/><circle cx='19' cy='18' r='2.6'/><path d='M10.2 7.2L6.6 15.6M13.8 7.2l3.6 8.4M7.6 18h8.8'/></svg>";
  if (name === "FediChat") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-fedichat'>" + fedichatGlyphSvg() + "</svg>";
  if (name === "Dossier") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-dossier'>" + dossierGlyphSvg() + "</svg>";
  if (name === "Navi") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='M12 2.5l2.3 7.2 7.2 2.3-7.2 2.3L12 21.5l-2.3-7.2-7.2-2.3 7.2-2.3z'/></svg>";
  if (name === "SIEM") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='12' cy='12' r='8.6'/><circle cx='12' cy='12' r='4.6'/><path d='M12 9.4c.9 1.3 1.7 2.1 1.7 3.2a1.7 1.7 0 1 1-3.4 0c0-1.1.8-1.9 1.7-3.2z'/></svg>";
  if (name === "Casework") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><rect x='3' y='3' width='8' height='8' rx='1.5'/><rect x='13' y='3' width='8' height='8' rx='1.5'/><rect x='3' y='13' width='8' height='8' rx='1.5'/><rect x='13' y='13' width='8' height='8' rx='1.5'/></svg>";
  if (name === "DHD") return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round' class='nav-ico-dhd'>" + dhdGlyphSvg() + "</svg>";
  // v0.7.3e (#403): the Row's glyph — the double arc
  // and street beam from her own mark, extracted from
  // the site logo's pixels (no redraw) and bundled as
  // assets/row-glyph-mask.png, served by the bridge on
  // the #116 precedent, so the menu renders it with no
  // network at all. A mask, not an image: the span's
  // background is currentColor, so every theme tints
  // the mark the way it tints its neighbours — the
  // v0.7.2e badge <img> could do neither this nor read
  // at 16px, and is retired.
  if (name === "NocturneRow") return "<span class='nav-ico-rowmask' aria-hidden='true'></span>";
  return "<svg aria-hidden='true' focusable='false' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'>" + (NAV_ICON_PATHS[name] || "") + "</svg>";
}
