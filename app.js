/* AppliMémo — socle : utilitaires, état, annulation, fenêtres, menu, routeur, barre du haut.
 * Les pages sont dans notes.js, lists.js, library.js, settings.js ; le démarrage dans main.js. */
'use strict';

const APP_VERSION = '1.2.2';
// clés propres à la 1.2 : les données de la 1.1.7 ne sont ni lues ni modifiées (reprise par export / import .json)
const STORE_KEY = 'applimemo2.data';
const PREFS_KEY = 'applimemo2.prefs';   // préférences propres à l'appareil
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TYPE_META = {
  divers:    { icon: '📝', label: 'Mémos', one: 'Mémo', def: '' },
  listes:    { icon: '📋', label: 'Liste', one: 'Liste', def: 'Liste' },   // rubrique, pas un type : check-listes et listes
  checklist: { icon: '☑️', label: 'Check-listes', one: 'Check-liste', def: 'Check-liste' },
  liste:     { icon: '🗒️', label: 'Listes', one: 'Liste', def: 'Liste' },
  password:  { icon: '🔐', label: 'Coffres-forts', one: 'Coffre-fort', def: 'Coffres-forts' },   // rubrique : documents protégés et « Mes mots de passe », pas un type
  ecritures: { icon: '✍️', label: 'Écritures', one: 'Écriture', def: 'Écriture' },
  birthdays: { icon: '🎂', label: 'Anniversaires', one: 'Anniversaires', def: 'Anniversaires' },
  links:     { icon: '🌐', label: 'Adresses web', one: 'Adresses web', def: 'Adresses web' },
  emails:    { icon: '✉️', label: 'Adresses mail', one: 'Adresses mail', def: 'Adresses mail' },
  places:    { icon: '📍', label: 'Lieux', one: 'Lieux', def: 'Lieux' },
  voice:     { icon: '🎙️', label: 'Mémos vocaux', one: 'Mémo vocal', def: 'Mémos vocaux' },
};
const isListType = t => t === 'checklist' || t === 'liste';
/** Rubrique d'un type dans l'onglet Mémos : les check-listes et les listes sont réunies dans « Liste ». */
const catOf = t => (isListType(t) ? 'listes' : t);
const MEMO_CATS = ['divers', 'listes', 'password', ...Core.TYPES.filter(t => t !== 'divers' && !isListType(t))];   // listes et password : rubriques, pas des types

/* ---------- Utilitaires ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let lastUid = 0;   // croissant même dans la même milliseconde : l'ordre des identifiants = ordre de création
const uid = () => { let t = Date.now(); if (t <= lastUid) t = lastUid + 1; lastUid = t; return t.toString(36) + Math.random().toString(36).slice(2, 5); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const dateFR = ms => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const searchHTML = (id, ph, v = '') => `<input type="search" id="${id}" class="root-q" placeholder="${ph}" value="${esc(v)}" autocomplete="off">`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
async function copyText(text, what = 'Copié') {
  try { await navigator.clipboard.writeText(text); toast(what + ' ✓'); } catch (e) { toast('Copie impossible.'); }
}

/* ---------- Préférences (appareil) ---------- */
function loadPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { /* ignoré */ }
  if (p.autoLock === undefined && p.lockMin !== undefined && p.lockMin !== 2) p.autoLock = p.lockMin;   // réglage choisi auparavant (2 = ancienne valeur par défaut)
  delete p.lockMin;
  return Object.assign({ theme: 'auto', autoLock: -1, gmail: '', gClient: '', gCal: 'primary', gTitleOnly: true }, p);
}
let prefs = loadPrefs();
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignoré */ } applyTheme(); }
function applyTheme() { document.documentElement.dataset.theme = prefs.theme; }

/* ---------- État & persistance ---------- */
function loadState() {
  try { return Core.migrate(JSON.parse(localStorage.getItem(STORE_KEY))); }
  catch (e) { return Core.emptyState(); }   // données corrompues : on repart de zéro
}
let state = loadState();
const now = () => Date.now();
const touch = x => { x.updatedAt = now(); return x; };
const kill = x => { x.deletedAt = x.updatedAt = now(); return x; };   // suppression « pierre tombale »
const live = list => list.filter(x => !x.deletedAt);
const newestFirst = list => list.sort((a, b) => (a.id < b.id ? 1 : -1));
const liveNotes = () => live(state.notes);
const noteById = id => liveNotes().find(n => n.id === id);
const templateById = id => live(state.lists).find(l => l.id === id && l.kind === 'template');

let saveTimer = null;
const saveHooks = [];   // fonctions appelées après chaque modification (synchronisation, Google Agenda)
function save() {
  $('#save-state').textContent = '…';
  saveHooks.forEach(f => f());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
function flush() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); $('#save-state').textContent = '✓'; }
  catch (e) { $('#save-state').textContent = '⚠'; toast('Stockage plein : exporte une sauvegarde.'); }
}
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/* ---------- Annuler ---------- */
function withUndo(message, action, onUndo) {   // onUndo : ce qui est hors de « state »
  const snap = JSON.stringify(state);
  action();
  save();
  toast(message, 'Annuler', () => {
    state = Core.restoreFrom(Core.migrate(JSON.parse(snap)), state, now());
    if (onUndo) onUndo();
    save(); render();
  });
}

/* ---------- Toast & feuilles modales ---------- */
let toastTimer;
function toast(msg, actionLabel, onAction) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  t.hidden = false;
  if (actionLabel) $('button', t).onclick = () => { t.hidden = true; onAction(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), actionLabel ? 6000 : 2500);
}
function openSheet(html, bind) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-card">${html}</div>`;
  s.hidden = false;
  s.onclick = e => { if (e.target === s) closeSheet(); };
  s.style.background = '';
  const card = $('.sheet-card', s);
  bind && bind(card);
  swipeToClose(s, card);
  return card;
}
/** Feuille du bas fermable en la glissant vers le bas. Désactivé si la feuille contient un champ de saisie
 *  (on ne perd pas un texte tapé par un geste involontaire) ; le geste ne démarre que si la feuille est défilée tout en haut. */
function swipeToClose(s, card) {
  if (card.querySelector('input, textarea, select, [contenteditable]')) return;
  card.insertAdjacentHTML('afterbegin', '<div class="sheet-grip" aria-hidden="true"></div>');
  let y0 = 0, dy = 0, drag = false, atTop = false;
  card.addEventListener('touchstart', e => { if (e.touches.length !== 1) return; y0 = e.touches[0].clientY; dy = 0; drag = false; atTop = card.scrollTop <= 0; card.style.transition = 'none'; }, { passive: true });
  card.addEventListener('touchmove', e => {
    const d = e.touches[0].clientY - y0;
    if (!drag) { if (atTop && d > 8) drag = true; else return; }
    e.preventDefault();   // la feuille suit le doigt au lieu de défiler
    dy = Math.max(0, d);
    card.style.transform = `translateY(${dy}px)`;
    s.style.background = `rgba(0,0,0,${.4 * (1 - Math.min(1, dy / (card.offsetHeight || 1)))})`;
  }, { passive: false });
  const end = () => {
    if (!drag) return;
    drag = false; card.style.transition = 'transform .18s ease-out';
    if (dy > 80 || dy > card.offsetHeight * .3) { card.style.transform = 'translateY(100%)'; s.style.background = 'rgba(0,0,0,0)'; setTimeout(closeSheet, 170); }
    else { card.style.transform = ''; s.style.background = ''; }
  };
  card.addEventListener('touchend', end); card.addEventListener('touchcancel', end);
}
function closeSheet() { $('#sheet').hidden = true; $('#sheet').innerHTML = ''; }
function confirmSheet(title, okLabel, onOk) {
  openSheet(`<h3>${esc(title)}</h3><div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-red" data-ok>${esc(okLabel)}</button></div>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => { closeSheet(); onOk(); };
  });
}
/** Demande un texte : onOk(valeur, champs du formulaire). extra : champs supplémentaires. */
function promptSheet(title, { label = '', value = '', okLabel = 'OK', prefix = '', extra = '' } = {}, onOk) {
  openSheet(`<h3>${esc(title)}</h3><form><label>${esc(label)}<div class="row">${prefix ? `<span style="font-weight:600">${esc(prefix)}</span>` : ''}
    <input type="text" name="v" value="${esc(value)}" autocomplete="off" class="grow"></div></label>${extra}
    <div class="row" style="margin-top:12px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">${esc(okLabel)}</button></div></form>`, c => {
    const input = $('input', c); setTimeout(() => { input.focus(); input.select(); }, 50);
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => { e.preventDefault(); const v = input.value, fields = new FormData(e.target); closeSheet(); onOk(v, fields); };
  });
}

/* ---------- Routeur (hash) ----------
 * #/menu  #/classeurs  #/classeur/<id>  #/classeur/<id>/note/<id>  #/memos  #/memos/type/<type>  #/memos/modele/<id>
 * #/note/<id>  #/biblio  #/tag/<clé>  #/reglages  #/mdp  #/mdp/<dossier> (Mes mots de passe) */
const VIEWS = {};            // rempli par les fichiers de pages : VIEWS[nom] = (app, params) => …
let renderTok = 0;           // invalide les rendus asynchrones périmés
const TITLES = { menu: `APPLI MEMO / version N° ${APP_VERSION}`, classeurs: 'CLASSEURS', memos: 'MÉMOS', biblio: 'BIBLIOTHÈQUE', reglages: 'PRÉFÉRENCES' };
const TAB_OF = { mdp: 'memos', classeurs: 'classeurs', classeur: 'classeurs', memos: 'memos', type: 'memos', modele: 'memos', note: 'memos', biblio: 'biblio', tag: 'biblio' };
const PARENT = { mdp: '#/memos/type/password', type: '#/memos', modele: '#/memos/type/listes', tag: '#/biblio', reglages: '#/menu' };
/** Onglet d'une page : une note ouverte depuis un classeur reste dans l'onglet Classeurs. */
const tabOf = r => (r.name === 'note' && r.binder ? 'classeurs' : TAB_OF[r.name]);

function parseRoute(hash = location.hash) {
  const parts = decodeURIComponent(hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const name = parts[0] || 'menu';
  if (name === 'memos' && parts[1] === 'type') return { name: 'type', type: parts[2] };
  if (name === 'memos' && parts[1] === 'modele') return { name: 'modele', id: parts[2] };
  if (name === 'classeur') return parts[2] === 'note' ? { name: 'note', id: parts[3], binder: parts[1] } : { name: 'classeur', id: parts[1] };
  if (name === 'note') return { name: 'note', id: parts[1] };
  if (name === 'tag') return { name: 'tag', key: parts[1] };
  if (name === 'mdp') return { name, id: parts[1] || '' };
  return { name: VIEWS[name] ? name : 'menu' };
}
/** Page « au-dessus » dans l'arborescence (null : page racine). */
function parentHash(r) {
  if (r.name === 'mdp' && r.id) { const up = mdpParent(r.id); return up ? '#/mdp/' + up : '#/mdp'; }
  if (r.name === 'classeur') { const b = binderById(r.id), up = b && parentOf(b); return up ? '#/classeur/' + up : '#/classeurs'; }
  if (r.name !== 'note') return PARENT[r.name] || null;
  if (r.binder) return binderExists(r.binder) ? '#/classeur/' + r.binder : '#/classeurs';
  const n = noteById(r.id);
  return n ? '#/memos/type/' + catOf(n.type) : '#/memos';
}

/* Mémoire par onglet : on retrouve la dernière fenêtre ouverte dans un onglet en y revenant depuis un autre ; un clic sur l'onglet déjà actif ramène à sa racine. */
const tabLast = {};
const rememberedHash = tab => {
  const h = tabLast[tab]; if (!h) return '#/' + tab;
  const r = parseRoute(h);
  const gone = (r.name === 'note' && (!noteById(r.id) || (r.binder && !binderExists(r.binder))))
    || (r.name === 'modele' && !templateById(r.id)) || (r.name === 'classeur' && !binderExists(r.id));
  return gone ? '#/' + tab : h;   // la note, le classeur ou la liste type a été supprimé : retour à la racine
};
function nav(hash) { if (location.hash === hash) render(); else location.hash = hash; }

/* ---------- Page MENU d'accueil (barre du bas masquée) ---------- */
VIEWS.menu = app => {
  const big = (go, ic, lab) => `<button type="button" class="menu-btn" data-go="${go}"><span class="mi">${ic}</span><strong>${lab}</strong></button>`;
  app.innerHTML = `<div class="menu-wrap"><div class="menu-all">
    <div class="menu-grid">${big('classeurs', '🗂️', 'Classeurs')}${big('memos', '📝', 'Mémos')}${big('biblio', '📚', 'Bibliothèque')}${big('quick', '<b class="rb-star">★</b>', 'Accès rapide')}</div>
    <div class="menu-low"><button type="button" class="menu-small" data-go="reglages"><span class="mi">⚙︎</span><span>Préférences</span></button>
    <button type="button" class="menu-small menu-create" id="menu-add"><span class="mi">＋</span><span>Créer</span></button>
    <button type="button" class="menu-small menu-amelio ${ameliIsOn() ? 'on' : ''}" id="menu-amelio" aria-pressed="${ameliIsOn()}"><span class="mi">💡</span><span>Améliorations</span></button></div></div></div>`;
  $$('[data-go]', app).forEach(b => (b.onclick = () => {
    const v = b.dataset.go;
    if (v === 'reglages') return nav('#/reglages');
    if (v === 'biblio' || v === 'quick') { libOverview = v === 'quick'; return nav('#/biblio'); }   // Bibliothèque et Accès rapide : deux boutons distincts
    nav(rememberedHash(v));
  }));
  $('#menu-add', app).onclick = quickAddSheet;
  $('#menu-amelio', app).onclick = ameliToggle;
};

/* Couleurs par rubrique : barre du haut (--sbar) et fond de page (--sbg), voir styles.css « body[data-sect] ».
 * MENU et Préférences gardent le jaune d'origine. Les check-listes et les listes sont en vert. */
const SECT_BAR = { classeurs: '#3d7edb', memos: '#e39f17', listes: '#15cf5c', lib: '#9278b0', quick: '#b3b3b3' };
function sectionOf(r, n) {
  if (r.name === 'biblio') return libOverview ? 'quick' : 'lib';   // Accès rapide = page 2/2 de la Bibliothèque
  if (r.name === 'tag') return 'lib';
  if (r.name === 'modele' || (r.name === 'type' && r.type === 'listes') || (n && isListType(n.type))) return 'listes';
  if (r.name === 'classeurs' || r.name === 'classeur') return 'classeurs';
  return TAB_OF[r.name] === 'memos' ? 'memos' : '';
}
/** color : couleur choisie pour un classeur (sa page), sinon ''. */
function applySection(sect, color = '') {
  const body = document.body;
  if (sect) body.dataset.sect = sect; else delete body.dataset.sect;
  body.classList.toggle('binder-colored', !!color);
  body.classList.toggle('bar-light', !!color && isLightColor(color));
  if (color) { body.style.setProperty('--bc', color); body.style.setProperty('--bc-bg', paleColor(color)); }
  else { body.style.removeProperty('--bc'); body.style.removeProperty('--bc-bg'); }
  const m = $('meta[name=theme-color]'); if (m) m.content = color || SECT_BAR[sect] || '#c4a33f';
}

let slideDir = 0;   // sens du dernier glissement entre rubriques (+1 suivante, −1 précédente) : anime l'arrivée de la page, voir swipe.js
function render() {
  closeSheet();
  const r = parseRoute(), app = $('#app');
  renderTok++;
  const n = r.name === 'note' ? noteById(r.id) : null;
  const tab = tabOf(r);
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.view === tab));
  if (tab) tabLast[tab] = location.hash || '#/' + tab;
  $('#view-title').textContent = TITLES[r.name] || '';
  $('#view-title').classList.remove('tt'); topSub = ''; titleEdit = null;
  $('.top-row').classList.remove('has-tgl');
  document.body.classList.remove('tpl-page');   // fond vert des listes types : posé par leur page
  const binder = r.name === 'classeur' && binderById(r.id);
  applySection(sectionOf(r, n), (binder && binder.color) || '');
  document.body.classList.toggle('on-menu', r.name === 'menu');
  { const fr = $('#filter-rows'); fr.hidden = true; fr.innerHTML = ''; }   // lignes de filtres : propres à la liste complète d'Accès rapide
  libChrome();
  { // à gauche de la barre du haut : flèches « page précédente » + icône de la rubrique
    const ico = { classeurs: '🗂️', memos: '📝', biblio: libOverview ? '<b class="rb-star">★</b>' : '📚' }[tab] || '';
    const ti = $('#top-ico'); ti.innerHTML = ico; ti.hidden = !ico;
    const up = !!parentHash(r);
    $('#top-arrow').hidden = !up;
    $('#top-back').hidden = !ico && !up;
  }
  setActions(null);
  VIEWS[r.name](app, r);
  Hist.open();
  syncTop();
  window.scrollTo(0, 0);
  if (slideDir) { app.removeAttribute('data-slide'); void app.offsetWidth; app.setAttribute('data-slide', slideDir > 0 ? 'next' : 'prev'); slideDir = 0; } else app.removeAttribute('data-slide');
}

/* ---------- Barre du haut ----------
 * Les boutons d'une page s'ouvrent dans la LUCARNE, une fenêtre au centre de l'écran, par un clic sur le titre (un second clic sur le titre,
 * ou en dehors, la referme). Sous la barre, une bande (#fmt-strip) : « Mise en forme » et « Ajouts » (dès que la page contient un texte à
 * remplir, .rte ; chacun 2 lignes que l'on rétracte / déplie, voir Rich.mountRows) et « annuler / rétablir » (pages modifiables, voir annuler.js). */
let topActions = [];
let barOpen = false;
let titleEdit = null;   // { name, fn } : la page peut être renommée (ligne « nom ✏️ » en haut de la lucarne)
let topSub = '';        // petite ligne sous le titre (type d'un mémo nommé)
/** Titre d'une page de mémo : « icône + nom » dans la barre du haut ; onEdit : renommer. */
function setNoteTitle({ icon, name, sub, onEdit, extra = '' }) {
  titleEdit = onEdit ? { name, fn: onEdit } : null;
  const t = $('#view-title');
  t.classList.add('tt');
  t.innerHTML = `<span class="tt-ico">${icon}</span><span class="tt-name">${esc(name)}</span>${extra}`;
  topSub = sub || ''; syncTop();
}
const setTitle = t => { $('#view-title').textContent = t; };
/** Boutons de la page : [{ icon, label, fn, cls }]. */
function setActions(list) { topActions = list || []; if (!topActions.length) barOpen = false; syncTop(); }
function renderBarPop(show) {
  const bp = $('#bar-pop'); bp.hidden = !show;
  if (!show) return;
  const head = $('.bp-title', bp);
  head.classList.toggle('rn', !!titleEdit);
  if (titleEdit) head.innerHTML = `<button type="button" class="bp-rename" data-rename title="Renommer"><span class="bp-name">${esc(titleEdit.name)}</span><span class="bp-pen" aria-label="Renommer">✏️</span></button>`;
  else head.textContent = ($('#view-title').innerText || '').replace(/\s+/g, ' ').trim();
  $('.bp-grid', bp).innerHTML = topActions.map((a, i) => `<button type="button" data-i="${i}" class="${a.cls || ''}"><span>${a.icon}</span>${esc(a.label)}</button>`).join('');
}
function updateTop() { document.documentElement.style.setProperty('--toph', $('.topbar').offsetHeight + 'px'); }
function syncTop() {
  renderBarPop(barOpen && topActions.length > 0);
  const hasText = !!$('#app .rte'), editable = typeof Hist !== 'undefined' && !!Hist.target();
  $('#fmt-strip').hidden = !hasText && !editable;
  ['#ft-fmt', '#ft-add', '#fmt-bar', '#add-bar'].forEach(s => { $(s).hidden = !hasText; });
  $('#hist').hidden = !editable;
  if (!hasText) $('#fmt-pop').hidden = true;
  const sub = $('#top-sub'); sub.textContent = topSub; sub.hidden = !topSub;
  document.body.toggleAttribute('data-sub', !!topSub);
  updateTop();
}
const toggleBar = open => { barOpen = open; syncTop(); };
// lucarne : un clic en dehors la ferme ; un bouton la ferme puis lance son action
$('#bar-pop').addEventListener('click', e => {
  if (e.target === $('#bar-pop')) return toggleBar(false);
  if (e.target.closest('[data-rename]')) { const t = titleEdit; toggleBar(false); if (t) t.fn(); return; }
  const b = e.target.closest('button[data-i]'), a = b && topActions[+b.dataset.i];
  if (a) { toggleBar(false); a.fn(); }
});
// La hauteur de la barre change aussi sans re-rendu (mise en forme rétractée / dépliée) : le contenu doit toujours rester sous elle
if (window.ResizeObserver) new ResizeObserver(updateTop).observe($('.topbar'));
document.addEventListener('transitionend', e => { if (e.target.closest && e.target.closest('.topbar')) updateTop(); });
document.addEventListener('fmtlayout', updateTop);   // émis par Rich.mountBar à chaque rétractation / dépliage d'une ligne
window.addEventListener('resize', updateTop);
const titleEl = $('#view-title');
const titleClick = e => { if (!e.target.closest('button, a')) toggleBar(!barOpen); };
titleEl.addEventListener('contextmenu', e => e.preventDefault());
titleEl.addEventListener('click', titleClick);
titleEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); titleClick(e); } });
// un éditeur de texte qui apparaît / disparaît fait apparaître / disparaître la bande de mise en forme
new MutationObserver(syncTop).observe($('#app'), { childList: true, subtree: true });
window.addEventListener('hashchange', () => { barOpen = false; render(); });
$('#tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-view]'); if (!b) return;
  const v = b.dataset.view;
  nav(tabOf(parseRoute()) === v ? '#/' + v : rememberedHash(v));   // autre onglet : dernière fenêtre ; onglet actif : racine (« Menu » : toujours le menu)
});
$('#top-back').onclick = () => nav(parentHash(parseRoute()) || '#/menu');   // flèches + icône de la rubrique : un niveau au-dessus
