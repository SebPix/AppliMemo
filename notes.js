/* Mémos : accueil, page « Mémos », liste d'un autre type, page d'une note.
 * Le contenu des autres types est ailleurs : fiches.js, coffre.js, voice.js ; les mémos types : memotypes.js. */
'use strict';

/* ---------- Données ---------- */
const defaultData = type => Core.emptyData(type);
function newNote(type, title, binders = []) {
  const n = touch({ id: uid(), type, title, fav: false, data: defaultData(type), ...(binders.length ? { binders } : {}) });
  state.notes.push(n); save();
  return n;
}
/** Texte brut d'une note (recherche, hashtags). Le coffre n'est jamais indexé. */
function noteText(n) {
  const d = n.data;
  if (n.type === 'divers' || n.type === 'ecritures') return d.text;
  if (n.type === 'voice') return d.items.map(i => [i.titre, i.note].filter(Boolean).join(' ')).join('\n');
  return d.items.map(it => Object.entries(it).filter(([k, v]) => k !== 'id' && k !== 'done' && v !== null && v !== '').map(([, v]) => v).join(' ')).join('\n');
}
function noteMeta(n) {
  const d = n.data;
  if (n.lock) return '';   // protégé : le cadenas suffit (voir lockBadge)
  if (n.type === 'divers' || n.type === 'ecritures') return '';   // le nom seulement, pas le début du texte
  if (n.type === 'voice') { const it = d.items[0]; return d.items.length === 1 && it ? [fmtDur(it.dur || 0), it.at ? dateFR(it.at) : ''].filter(Boolean).join(' · ') : `${d.items.length} enregistrement${d.items.length > 1 ? 's' : ''}`; }
  return `${d.items.length} élément${d.items.length > 1 ? 's' : ''}`;
}
const noteTitle = n => n.title || (n.type === 'voice' && n.data && n.data.items && n.data.items[0] && n.data.items[0].titre) || TYPE_META[n.type].one;
/** Nouveau nom d'un document ; un vocal garde le titre de son enregistrement identique. */
function applyTitle(n, v, notes) {
  n.title = v.trim() || TYPE_META[n.type].def;
  if (n.type === 'voice' && n.data.items.length === 1) { n.data.items[0].titre = n.title; if (notes != null) n.data.items[0].note = String(notes).trim(); }
  touch(n); save();
}
/** Fenêtre « Renommer » (centrale, fond flou) ; un vocal a aussi une zone « Notes ». */
function renameDoc(n, okLabel = 'Renommer') {
  const vo = n.type === 'voice' && n.data.items.length === 1;
  promptSheet('Renommer', { label: 'Nom', value: noteTitle(n), okLabel,
    extra: vo ? `<label style="display:block;margin-top:10px">Notes<textarea name="notes" rows="4" style="min-height:90px" placeholder="Texte libre ; #mot pour le classer">${esc(n.data.items[0].note || '')}</textarea></label>` : '' },
    (v, f) => { applyTitle(n, v, vo ? f.get('notes') : undefined); render(); });
}
const noteIcon = n => (n.per ? perIcon(n.per, n.on) : TYPE_META[n.type].icon);
const tagChips = (text, max = 6) => Core.extractTags(text).slice(0, max).map(t => `<a class="chip" href="#/tag/${encodeURIComponent(t.key)}">#${esc(t.label)}</a>`).join('');
/** Titre en HTML : l'heure finale d'un nom automatique (« … 14:35 ») est réduite. */
const titleHTML = t => esc(t).replace(/\s(\d{2}:\d{2})$/, ' <small class="t-hm">$1</small>');
/** Nom par défaut (la date du jour si rien n'est précisé), suivi de (2), (3)… si ce nom est déjà pris. */
function dateName(taken, base = dateFR(Date.now())) {
  const used = new Set(taken);
  let name = base;
  for (let i = 2; used.has(name); i++) name = `${base} (${i})`;
  return name;
}
const newNoteName = (type, base) => dateName(liveNotes().filter(n => n.type === type).map(n => n.title), base);
/** Ligne d'une note dans une liste : meta = texte à droite ; under = HTML sous le titre. */
/** Enveloppe d'une ligne de document : on peut la glisser vers la gauche pour révéler ses options (voir rowswipe.js). */
/** Bande de 4 caractères à droite d'une ligne : flèche « ‹ » ; on y glisse vers la gauche ou on la touche pour révéler / refermer les options. */
const rowHandle = '<span class="rsw-handle" role="button" tabindex="0" aria-label="Options : glisser vers la gauche ou toucher" title="Options">‹</span>';
const rowWrap = (n, html, cls = '') => `<div class="rsw ${/\bgrow\b/.test(cls) ? 'grow' : ''}" data-nid="${n.id}">${html}</div>`;
const noteRow = (n, meta = '', cls = '', { href = '#/note/' + n.id, under = '', from = '', color = docColor(n, from) } = {}) => (n.type === 'voice' && !n.lock && n.data.items.length === 1 ? voiceRow(n, { href, color, from }) : rowWrap(n, `<a class="card item lrow ${keepClass(n)} ${isEph(n) ? 'eph' : ''} ${color ? 'bcol' : ''} ${cls}" style="${colorVars(color)}" href="${href}"><span>${isEph(n) ? ephGlass : n.fav ? '★' : noteIcon(n)}</span>
  <span class="grow"><span class="nm">${titleHTML(noteTitle(n))}</span>${under}</span>${meta ? `<span class="meta">${esc(meta)}</span>` : ''}${lockBadge(n)}${rowHandle}</a>`, cls));

/** Ouvre un nouveau document, enregistré dès son premier contenu (voir app.js « Nouveau document »). */
function draftNote(type, title, binders = [], data = defaultData(type)) {
  const n = touch({ id: uid(), type, title, fav: false, data, ...(binders.length ? { binders } : {}) });
  openDraft('notes', n);
  return n;
}
/** Crée le document et l'ouvre directement, nommé à la date du jour ou `name` (renommable en touchant son nom). */
function createNoteFlow(type, { eph = false, quick = false, name } = {}) {
  const here = currentBinder(), pre = presetBinder(), loose = parseRoute().id === UNFILED;
  const n = draftNote(type, newNoteName(type, name), pre ? [pre] : []);
  if (quick) n.quick = todayISO();
  if (eph) { setKeep(n, 'eph'); toast('Éphémère : supprimée dans 24 heures.'); }
  // la note s'ouvre dans le classeur d'où on l'a créée (ou dans « Non classé »), si elle y est
  nav(noteHref(n.id, loose && !n.binders ? UNFILED : (n.binders || []).includes(here) ? here : ''));
}
/** « Note rapide » (menu, ＋ Créer) : une note vierge « Now ! », éphémère, prête à écrire. */
function quickNote() {
  window.addEventListener('hashchange', () => { const ed = $('#app .rte'); if (ed) ed.focus(); }, { once: true });   // après le rendu de la page
  createNoteFlow('divers', { eph: true, quick: true, name: 'Now !' });
}
/** Copie d'une note (sans sa date Google Agenda : pas de second événement sans le demander). */
function cloneNote(src) {
  const c = JSON.parse(JSON.stringify(src));
  Object.assign(c, { id: uid(), title: noteTitle(src) + ' (copie)', fav: false, updatedAt: now() });
  delete c.deletedAt; delete c.cal; delete c.calTime; delete c.per; delete c.on; delete c.quick;   // une seule note par période : la copie est une note ordinaire
  const renew = (items, audio) => items.forEach(it => { const old = it.id; it.id = uid(); if (audio) copyAudio(old, it.id); });
  if (c.data.items) renew(c.data.items, c.type === 'voice');
  state.notes.push(c); return c;
}

/** Rubrique « Mots de passe » : tout document protégé par mot de passe (il reste aussi dans sa rubrique). */
const inCat = (n, t) => n.type === t || (t === 'password' && !!n.lock);

/* ---------- Accueil Mémos ---------- */
/** Première ligne : les genres de notes (toutes, rapides, datées) vers la page Notes déjà filtrée, et la Note calendrier. */
function memoKinds(notes) {
  const docs = notes.filter(n => inCat(n, 'divers')), cnt = k => docs.filter(n => noteKind(n) === k).length;
  const kind = (k, icon, label, n) => `<a class="tile" href="#/memos/type/divers" data-kind="${k}"><span class="ti">${icon}</span><strong>${label}</strong><span class="meta">${n}</span></a>`;
  return kind('', '📝', 'Notes', docs.length) + kind('quick', QUICK_ICON, 'Notes rapides', cnt('quick')) + kind('dated', DATED_ICON, 'Notes datées', cnt('dated'))
    + `<a class="tile" href="#/calnote"><span class="ti">${CALNOTE_ICON}</span><strong>Note calendrier</strong><span class="meta">${notes.filter(n => n.per).length}</span></a>`;
}
let mmQ = '';
VIEWS.memos = app => {
  const notes = activeNotes();
  const favs = notes.filter(n => n.fav), recents = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const list = arr => docList(arr, viewOf('memos'), n => noteRow(n));   // favoris et récents : le titre seulement
  app.innerHTML = `
    <div class="tiles mm-kinds">${memoKinds(notes)}</div>
    <div class="tiles mm-grid">${MEMO_CATS.filter(t => t !== 'divers').map(t => `<a class="tile" href="#/memos/type/${t}"><span class="ti">${TYPE_META[t].icon}</span>
      <strong>${TYPE_META[t].label}</strong><span class="meta">${notes.filter(n => inCat(n, t)).length}</span></a>`).join('')}</div>
    ${searchHTML('mm-q', 'Rechercher un mémo…', mmQ)}<div id="mm-res" hidden></div>
    <div id="mm-body">${favs.length ? `<div class="h2">★ Favoris</div>${list(favs)}` : ''}
    ${recents.length ? `<div class="h2">Récents</div>${list(recents)}` : '<p class="empty">Aucun mémo pour l’instant.<br>Choisis un type ci-dessus pour commencer.</p>'}</div>`;
  $$('[data-kind]', app).forEach(a => (a.onclick = () => { pageOpt.divers.kind = a.dataset.kind; }));   // la page Notes s'ouvre déjà filtrée
  const search = () => {
    const words = norm(mmQ).split(/\s+/).filter(Boolean), res = $('#mm-res', app);
    res.hidden = !words.length; $('#mm-body', app).hidden = !!words.length;
    if (!words.length) return;
    const hits = notes.filter(n => words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w))).sort((x, y) => y.updatedAt - x.updatedAt);
    res.innerHTML = hits.length ? docList(hits, viewOf('memos'), n => noteRow(n, TYPE_META[n.type].one)) : '<p class="empty small">Aucun mémo ne correspond.</p>';
  };
  $('#mm-q', app).oninput = debounce(e => { mmQ = e.target.value; search(); }, 120);
  search();
};

/* ---------- Page « Notes » : création, notes types, affichage par classeur, recherche, sélection ---------- */
const pageSel = { divers: new Set(), voice: new Set(), vocbox: new Set() };   // notes cochées
const pageQ = { divers: '', voice: '', vocbox: '' };
/* Bouton « Filtre » : déroule une ligne classeur · favoris · récents · durée de conservation ('' : toutes). open : ligne déroulée. */
const pageOpt = { divers: { open: false, fav: false, rec: false, keep: '', kind: '', select: false, tagRow: false }, voice: { open: false, fav: false, rec: false, keep: '', select: false, tagRow: false }, vocbox: { open: false, fav: false, rec: false, keep: '', select: false, tagRow: false } };   // tagRow : ligne de filtre par # déroulée
const pageTags = { divers: new Set(), voice: new Set(), vocbox: new Set() };   // # cochés (clés) : le document doit tous les porter   // select : mode « Sélectionner » (cases à cocher + actions groupées)
const RECENT_MAX = 10;   // « Récents » : les derniers modifiés
const KEEP_SHORT = { '': 'Toutes', never: 'Sans limite', eph: 'Éphémère', arch: 'Archivage' };
const NOTE_KINDS = [['', 'Toutes'], ['quick', 'Rapides'], ['note', 'Notes'], ['dated', 'Datées']];   // rubriques de la page Notes
/** Bouton « Filtre » : en surbrillance quand la ligne est déroulée ou qu'un filtre agit (leur nombre est alors indiqué). */
function filterToggleHTML(key) {
  const o = pageOpt[key], k = [pageFilter[key], o.fav, o.rec, o.keep].filter(Boolean).length;
  return `<button type="button" class="new-side ${o.open || k ? 'on' : ''}" id="nf-toggle" aria-expanded="${o.open}" aria-controls="nf-row">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h18l-7 8.5V20l-4-2v-5.5z"/></svg>Filtre${k ? ` (${k})` : ''}</button>`;
}
function filterRowHTML(key) {
  const o = pageOpt[key], btn = (id, on, ic, label, extra = '') => `<button type="button" id="${id}" class="${on ? 'on' : ''}" ${extra}><span class="nf-ic">${ic}</span><span class="nf-txt">${label}</span></button>`;
  return `<div class="nf-row" id="nf-row">${binderFilterHTML(key)}${btn('nf-fav', o.fav, '★', 'Favoris', `aria-pressed="${o.fav}"`)}${btn('nf-rec', o.rec, '🕘', 'Récents', `aria-pressed="${o.rec}"`)}${
    btn('nf-keep', o.keep, o.keep ? KEEP[o.keep].icon : '⏱', o.keep ? KEEP_SHORT[o.keep] : 'Durée', 'title="Durée de conservation"')}</div>`;
}
function bindOptFilters(app, o, notes) {
  $('#nf-toggle', app).onclick = () => { o.open = !o.open; render(); };
  if (!o.open) return;
  $('#nf-fav', app).onclick = () => { o.fav = !o.fav; render(); };
  $('#nf-rec', app).onclick = () => { o.rec = !o.rec; render(); };
  $('#nf-keep', app).onclick = () => {
    const option = (k, icon, name) => `<button type="button" class="fopt" data-k="${k}"><span>${icon}</span><span class="grow">${name}</span><span class="meta">${notes.filter(n => !k || keepOf(n) === k).length}</span>${k === o.keep ? '<b>✓</b>' : ''}</button>`;
    openSheet(`<h3>Durée de conservation</h3><div class="btn-list">${option('', '🗂', 'Toutes')}${Core.KEEPS.map(k => option(k, KEEP[k].icon, KEEP[k].label)).join('')}</div>`, c =>
      $$('[data-k]', c).forEach(b => (b.onclick = () => { o.keep = b.dataset.k; closeSheet(); render(); })));
  };
}
/** Page « Mémos » / « Mémos vocaux ». ctx : la page du classeur « Vocaux » (mêmes boutons, plus ses sous-classeurs) = { key, binder }. */
function notesPage(app, type, ctx = null) {
  const key = ctx ? ctx.key : type, sel = pageSel[key];
  const voice = type === 'voice', what = voice ? 'vocal' : 'note', none = voice ? 'Aucun' : 'Aucune', ce = voice ? 'ce' : 'cette';
  const vb = ctx ? binderById(ctx.binder) : null;
  if (ctx && !vb) return nav('#/classeurs');
  if (vb) {
    setNoteTitle({ icon: binderIcon(vb), name: vb.name, sub: 'Classeur · tous les vocaux', onEdit: () => renameBinder(vb) });
    setActions([
      { icon: '🎨', label: 'Couleur et icône', fn: () => lookSheet(vb) },
      { icon: FAN_ICON, label: 'Nouveau sous-dossier', fn: () => createBinderFlow(vb.id) },
    ]);
  } else setTitle(TYPE_META[type].label.toUpperCase());
  const all = (ctx ? notesUnder(ctx.binder) : activeNotes().filter(n => n.type === type)).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  if (pageFilter[key] && !binderExists(pageFilter[key])) pageFilter[key] = '';
  const shownBinder = pageFilter[key];
  const opt = pageOpt[key], inside = all.filter(n => inBinder(n, shownBinder));
  // # présents dans les documents affichés (hors filtre #) ; un # qui n'existe plus est décoché
  const tsel = pageTags[key], tagMap = new Map();
  inside.forEach(n => Core.extractTags(noteTitle(n) + '\n' + noteText(n)).forEach(t => { const x = tagMap.get(t.key) || tagMap.set(t.key, { key: t.key, label: t.label, count: 0 }).get(t.key); x.count++; }));
  [...tsel].forEach(k => { if (!tagMap.has(k)) tsel.delete(k); });
  const kind = !ctx && !voice ? opt.kind : '';
  let notes = inside.filter(n => (!kind || noteKind(n) === kind) && (!opt.keep || keepOf(n) === opt.keep) && (!opt.fav || n.fav) && (!tsel.size || [...tsel].every(k => tagKeysOf(n).includes(k))));
  if (kind === 'dated') notes.sort(byTime);
  if (opt.rec) notes = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, RECENT_MAX);
  [...sel].forEach(id => { if (!notes.some(n => n.id === id)) sel.delete(id); });
  const empty = kind || opt.fav || opt.keep || tsel.size || (opt.rec && inside.length) ? `${none} ${what} ne correspond à ces filtres.` : shownBinder ? `${none} ${what} dans ce classeur.` : voice ? 'Aucun vocal pour l’instant.<br>Appuie sur « Nouveau vocal » pour enregistrer.' : 'Aucune note pour l’instant.';
  const view = ctx ? binderView() : viewOf(type), cols = COLS[view];
  const vsub = ctx ? new Set(subtreeIds(ctx.binder).slice(1)) : null;
  const boxIn = n => (n.binders || []).find(x => vsub.has(x)) || ctx.binder;   // dossier d'où on prend le fichier (glisser-déposer)
  const entry = (n, from) => {
    const href = ctx ? noteHref(n.id, ctx.binder) : '#/note/' + n.id;
    const item = cols ? noteTile(n, { href, from }) : noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '), 'grow', { under: binderLabels(n, from), from, ...(ctx ? { href } : {}) });
    return `<div class="cl-li" data-id="${n.id}" ${ctx ? `data-from="${from}"` : ''}>${opt.select ? `<input type="checkbox" data-sel aria-label="Sélectionner" ${sel.has(n.id) ? 'checked' : ''}>` : ''}
      ${item}</div>`;
  };
  const asTree = !!ctx && view === 'list' && childrenOf(ctx.binder).length > 0;
  const listHTML = asTree
    ? treeHTML(ctx.binder, entry, id => notes.filter(n => (n.binders || []).includes(id))) + notes.filter(n => !(n.binders || []).some(x => vsub.has(x))).map(n => entry(n, ctx.binder)).join('')
    : (cols && ctx ? childrenOf(ctx.binder).map(binderTile).join('') : '') + notes.map(n => entry(n, ctx ? boxIn(n) : shownBinder)).join('');
  const kinds = voice || ctx ? '' : `<div class="new-kinds"><button type="button" id="dv-quick"><span aria-hidden="true">${QUICK_ICON}</span>＋ Note rapide</button><button type="button" id="dv-new"><span aria-hidden="true">📝</span>＋ Note</button><button type="button" id="dv-dated"><span aria-hidden="true">${DATED_ICON}</span>＋ Note datée</button><a href="#/calnote"><span aria-hidden="true">${CALNOTE_ICON}</span>Note calendrier</a><button type="button" id="dv-tpl"><span aria-hidden="true">📑</span>Note type</button></div>
    <div class="kind-row" role="group" aria-label="Genre de note">${NOTE_KINDS.map(([k, label]) => `<button type="button" data-kind="${k}" class="${k === kind ? 'on' : ''}" aria-pressed="${k === kind}">${label}<small>${k ? inside.filter(n => noteKind(n) === k).length : inside.length}</small></button>`).join('')}</div>`;
  app.innerHTML = `${kinds}<div class="new-row ${ctx ? 'wraps' : kinds ? 'tools' : ''}">${kinds ? '' : `<button type="button" class="btn-gold new-memo" id="dv-new">${voice ? '＋ Nouveau vocal' : '＋ Note'}</button>`}
      ${ctx ? '<button type="button" class="new-side" id="dv-sub" title="Nouveau sous-classeur" aria-label="Nouveau sous-dossier"><span aria-hidden="true">＋</span>Sous-dossier</button>' : ''}
      ${voice || kinds ? '' : '<button type="button" class="new-side" id="dv-tpl"><span aria-hidden="true">📑</span>Note type</button>'}<button type="button" class="new-side ${opt.select ? 'on' : ''}" id="dv-select" aria-pressed="${opt.select}"><span aria-hidden="true">☑</span>Sélectionner</button>${filterToggleHTML(key)}<button type="button" class="new-side new-hash ${opt.tagRow || tsel.size ? 'on' : ''}" id="dv-tags" aria-expanded="${opt.tagRow}" aria-controls="tg-row" title="Filtrer par #"><span aria-hidden="true">#</span>${tsel.size ? tsel.size : 'Tags'}</button></div>${opt.open ? filterRowHTML(key) : ''}
    ${opt.tagRow ? `<div class="tg-row" id="tg-row" role="group" aria-label="Filtrer par #">${tagMap.size ? [...tagMap.values()].sort((a, b) => a.label.localeCompare(b.label, 'fr')).map(t => `<button type="button" class="tgchip ${tsel.has(t.key) ? 'on' : ''}" data-tk="${esc(t.key)}" aria-pressed="${tsel.has(t.key)}">#${esc(t.label)} <span class="meta">${t.count}</span></button>`).join('') : '<span class="meta">Aucun # pour l’instant : écris #mot dans un document.</span>'}</div>` : ''}
    ${ctx && !view ? `<div class="tiles">${childrenOf(ctx.binder).map(binderTile).join('')}</div>` : ''}
    ${voice ? `<div class="vtrans"><a class="btn-gold vtrans-btn" href="https://pocketweb.tools/transcription" target="_blank" rel="noopener noreferrer">Audio Transcription</a>
      <span class="meta">site en ligne permettant de transcrire un audio en texte, gratuit, sans compte, traité sur ton appareil (+ traduction possible vers l’anglais)</span></div>` : ''}
    ${searchHTML('pg-q', voice ? 'Rechercher un vocal…' : 'Rechercher une note…', pageQ[key])}
    ${notes.length && opt.select ? `<div class="cl-sel"><label class="cl-all"><input type="checkbox" id="pg-all" aria-label="Tout sélectionner"> <span class="meta" id="pg-cnt"></span></label>
      <div class="cl-acts"><button class="mini" data-act="file">📁 Classer</button><button class="mini" data-act="rename">✎ Renommer</button>${voice ? '' : '<button class="mini" data-act="dup">⧉ Dupliquer</button>'}<button class="mini danger" data-act="del">🗑 Supprimer</button><i class="cl-sep" aria-hidden="true"></i><button class="mini" data-act="prot">🔐 Protéger</button><button class="mini" data-act="keep">⏱ Durée</button><button class="mini" data-act="cal">📆 Agenda</button><button class="mini" data-act="tag">#️⃣ Raccourcis</button><button class="mini" data-act="share">📤 Partager</button><button class="mini" data-act="dl">⬇️ Télécharger</button></div></div>` : ''}
    <div id="pg-list" class="${cols ? 'tiles cols-' + cols : asTree ? 'tree-list' : ''}">${listHTML}</div>${notes.length ? '' : `<p class="empty">${empty}</p>`}`;
  if (ctx) bindTree(app);
  const visible = () => {
    const words = norm(pageQ[key]).split(/\s+/).filter(Boolean);
    return notes.filter(n => words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w)));
  };
  const sync = () => {
    const vis = visible(), ids = new Set(vis.map(n => n.id));
    $('#pg-list', app).classList.toggle('searching', !!norm(pageQ[key]).trim());
    $$('#pg-list .cl-li', app).forEach(el => { el.hidden = !ids.has(el.dataset.id); const cb = $('[data-sel]', el); if (cb) cb.checked = sel.has(el.dataset.id); });
    const picked = vis.filter(n => sel.has(n.id)), box = $('#pg-all', app);
    if (!box) return;
    box.checked = vis.length > 0 && picked.length === vis.length;
    $('#pg-cnt', app).textContent = picked.length ? `${picked.length} sélectionné${picked.length > 1 ? 's' : ''}` : 'Tout sélectionner';
    $$('[data-act]', app).forEach(b => { b.disabled = ['rename', 'prot', 'cal', 'share', 'dl'].includes(b.dataset.act) ? picked.length !== 1 : !picked.length; });
  };
  $('#pg-q', app).oninput = debounce(e => { pageQ[key] = e.target.value; sync(); }, 120);
  $$('#pg-list [data-sel]', app).forEach(cb => (cb.onchange = () => { const id = cb.closest('.cl-li').dataset.id; cb.checked ? sel.add(id) : sel.delete(id); sync(); }));
  const box = $('#pg-all', app);
  if (box) box.onchange = () => { visible().forEach(n => (box.checked ? sel.add(n.id) : sel.delete(n.id))); sync(); };
  $$('[data-act]', app).forEach(b => (b.onclick = () => {
    const ps = visible().filter(n => sel.has(n.id)), one = ps[0], a = b.dataset.act;
    if (a === 'file') fileSheet(ps, () => { sel.clear(); toast('Classement enregistré ✓'); render(); });
    else if (a === 'rename') renameDoc(one);
    else if (a === 'tag') tagsSheet(ps, () => render());
    else if (a === 'share') shareNote(one);
    else if (a === 'dl') downloadNote(one);
    else if (a === 'dup') { ps.forEach(cloneNote); save(); sel.clear(); toast(ps.length > 1 ? `${ps.length} éléments dupliqués.` : 'Élément dupliqué.'); render(); }
    else if (a === 'prot') { if (one.lock) protectionSheet(one); else protectNote(one); }
    else if (a === 'cal') Gcal.noteSheet(one, render);
    else if (a === 'keep') keepManySheet(ps, () => { sel.clear(); render(); });
    else if (a === 'del') confirmSheet(ps.length > 1 ? `Supprimer ces ${ps.length} éléments ?` : `Supprimer « ${noteTitle(one)} » ?`, 'Supprimer',
      () => { withUndo('Supprimé', () => ps.forEach(kill)); sel.clear(); render(); });
  }));
  sync();
  $('#dv-tags', app).onclick = () => { opt.tagRow = !opt.tagRow; render(); };
  $$('#tg-row [data-tk]', app).forEach(b => (b.onclick = () => { const k = b.dataset.tk; if (tsel.has(k)) tsel.delete(k); else tsel.add(k); render(); }));
  $('#dv-select', app).onclick = () => { opt.select = !opt.select; if (!opt.select) sel.clear(); render(); };
  const strip = $('.cl-acts', app); if (strip) strip.scrollLeft = 0;
  if (opt.open) bindBinderFilter(app, key, all);
  bindOptFilters(app, opt, inside);
  $('#dv-new', app).onclick = voice ? newVocalSheet : () => createNoteFlow('divers');
  if (kinds) {
    $('#dv-quick', app).onclick = quickNote;
    $('#dv-dated', app).onclick = () => datedSheet();
    $$('.kind-row [data-kind]', app).forEach(b => (b.onclick = () => { opt.kind = b.dataset.kind; render(); }));
  }
  if (ctx) $('#dv-sub', app).onclick = () => createBinderFlow(ctx.binder);
  if (!voice) $('#dv-tpl', app).onclick = () => memoTemplates();   // sans l'évènement : l'argument est le genre de modèle
  if (!voice && tplReturn === 'divers') { tplReturn = false; memoTemplates(); }
}

/* ---------- Liste d'un type ---------- */
VIEWS.type = (app, r) => {
  const t = r.type;
  if (t === 'divers' || t === 'voice') return notesPage(app, t);
  if (t === 'password') return coffresPage(app);
  if (!TYPE_META[t]) return nav(t === 'listes' ? '#/memos/type/divers' : '#/memos');   // ancienne adresse de la page « Liste »
  setTitle(TYPE_META[t].label.toUpperCase());
  const notes = activeNotes().filter(n => n.type === t).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  const tpl = t === 'ecritures';   // les écritures ont leurs modèles (memotypes.js)
  app.innerHTML = `<div class="row t-top" style="margin-bottom:12px"><button class="btn-gold grow" id="t-new">＋ Nouveau : ${esc(TYPE_META[t].one)}</button>${tpl ? '<button type="button" id="t-tpl"><span aria-hidden="true">📑</span> Modèle</button>' : ''}</div>
    ${notes.length ? docList(notes, viewOf(t), n => noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '))) : '<p class="empty">Rien ici pour l’instant.</p>'}`;
  $('#t-new', app).onclick = () => createNoteFlow(t);
  if (tpl) { $('#t-tpl', app).onclick = () => memoTemplates('ecritures'); if (tplReturn === 'ecritures') { tplReturn = false; memoTemplates('ecritures'); } }
};

/* ---------- Page d'une note ---------- */
const favStar = on => `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.4 6.3 20.5l1.2-6.4L2.8 9.6l6.4-.9z" fill="${on ? '#fff' : 'none'}" stroke="#fff" stroke-width="1" stroke-linejoin="round"/></svg>`;
const BODY = { divers: bodyDivers, ecritures: bodyDivers, voice: (...a) => bodyVoice(...a) };

VIEWS.note = (app, r) => {
  const n = noteById(r.id);
  if (!n) { app.innerHTML = '<p class="empty">Ce mémo n’existe plus.<br><a href="#/memos">Retour aux mémos</a></p>'; return; }
  const eph = isEph(n), expiry = eph ? '' : keepSentence(n);
  const expiryHTML = expiry ? `<button type="button" class="keep-line ${keepClass(n)}" id="n-keep">${KEEP[keepOf(n)].icon} ${esc(expiry)}</button>` : '';
  // classeurs de la note ; celui par lequel on y est entré en premier
  const seen = r.binder && binderById(r.binder) ? new Set(subtreeIds(r.binder)) : null;
  const bs = bindersOf(n).sort((a, b) => (seen ? seen.has(b.id) - seen.has(a.id) : 0));
  const overHTML = n.per && !expiry && !eph && isArchived(n) ? '<p class="arch-line">🗄️ Période terminée : cette note est archivée (Bibliothèque).</p>' : '';
  app.innerHTML = `${expiryHTML}${overHTML}<div id="n-body" class="${n.per ? 'dated' : ''}"></div>${n.per ? recapHTML(n) : ''}`;
  // onglet « Affichage » de la bande sous la barre du haut : classement et arborescence
  const file = () => fileSheet([n], render);
  setViewBar({ filed: bs.length, onFile: file, onTree: () => treePop(n) });
  $('#view-title').classList.toggle('eph', eph);   // nom en rouge
  // #raccourcis de la note : dans la bande, à droite du classement
  const refreshTags = () => {   // différé pendant la saisie : la page a pu changer entre-temps
    if (parseRoute().id !== n.id) return;
    const el = $('#tag-slot'), html = tagChips(n.title + ' ' + noteText(n), 12);
    if (el.innerHTML !== html) { el.innerHTML = html; syncTop(); }
  };
  refreshTags();
  const rename = () => renameDoc(n, 'OK');
  // un document éphémère ne peut pas être favori : le sablier prend la place de l'étoile, suivi du temps restant (le toucher : conservation)
  const fav = eph ? `${ephGlass}<button type="button" class="eph-msg" id="n-keep" title="Conservation"><span>Éphémère </span><span class="eph-left">${hoursShort(n)}</span></button><button type="button" class="eph-add" id="n-eph-add" title="Ajouter 24 heures">+24h</button>` : `<button type="button" id="n-fav" class="title-fav" aria-label="Favori">${favStar(n.fav)}</button>`;
  setNoteTitle({ icon: noteIcon(n), name: noteTitle(n), sub: n.per ? 'Note datée · ' + PER_META[n.per].one : n.title ? TYPE_META[n.type].one : '', onEdit: rename, extra: lockBadge(n) + fav });
  const keepBtn = $('#n-keep'); if (keepBtn) keepBtn.onclick = () => keepSheet(n, render);   // dans le titre (éphémère) ou dans la page (date)
  const plus = $('#n-eph-add');
  if (plus) plus.onclick = e => {
    e.stopPropagation();
    addDay(n);
    const y = window.scrollY, by = document.body.scrollTop;
    render(); document.body.scrollTop = by; if (y) window.scrollTo(0, y);
    toast(`+24 h : échéance dans ${hoursLeft(n)}.`);
  };
  const star = $('#n-fav');
  if (star) star.onclick = e => { e.stopPropagation(); n.fav = !n.fav; touch(n); save(); star.innerHTML = favStar(n.fav); };
  // boutons de la page (lucarne : clic sur le titre)
  // nouveau document encore vide : pas d'action qui l'enregistrerait ailleurs ; le supprimer, c'est simplement le quitter
  const filled = fn => () => (isBlankFresh(n) ? toast('Écris d’abord quelque chose.') : fn());
  const delNote = () => isBlankFresh(n) ? nav(parentHash(r)) : confirmSheet(`Supprimer « ${noteTitle(n)} » ?`, 'Supprimer', () => { const up = parentHash(r); withUndo('Supprimé', () => kill(n)); nav(r.binder ? up : '#/memos/type/' + n.type); });
  setBarOpts({ get: () => n.open, set: v => { if (v === '000') delete n.open; else n.open = v; touch(n); save(); } });   // « Options déployées à l'ouverture »
  const secured = !!n.lock;
  setActions([
    keepAction(n, render),
    { icon: '📁', label: 'Classeurs', fn: file },
    { icon: '🎨', label: 'Couleur', fn: () => noteColorSheet(n, r.binder || '') },
    { icon: n.cal ? '📆✓' : '📆', label: 'Google Agenda', fn: filled(() => Gcal.noteSheet(n, render)) },
    ...(!secured ? [{ icon: '📄', label: 'PDF', fn: filled(() => printKeys(['n:' + n.id])) }] : []),
    ...((n.type === 'divers' || n.type === 'ecritures') && !secured ? [{ icon: '⭐', label: n.type === 'ecritures' ? 'Définir comme modèle' : 'Définir comme note type', fn: filled(() => defineTemplate(n)) }] : []),
    { icon: '⧉', label: 'Dupliquer', fn: filled(() => { const c = cloneNote(n); save(); toast('Note dupliquée.'); nav(noteHref(c.id, r.binder)); }) },
    secured ? { icon: '🔐', label: 'Protection', fn: () => protectionSheet(n) } : { icon: '🔐', label: 'Protéger par mot de passe', fn: filled(() => protectNote(n)) },
    { icon: '🗑', label: 'Supprimer', fn: delNote, cls: 'danger' },
  ]);
  (n.lock ? bodyLocked : BODY[n.type] || bodyItems)($('#n-body'), n, refreshTags);
};

/* ---------- Mémo divers et écriture : un texte mis en forme ---------- */
/** Ce qui défile dans la page (comme clavier.js) : le texte en plein écran (#app), le corps de la page, ou la fenêtre. */
const pageScroller = () => (document.body.classList.contains('note-full') ? $('#app') : document.body.scrollHeight > document.body.clientHeight + 1 || document.body.classList.contains('kb-on') ? document.body : document.scrollingElement);
/** Bouton d'extrémité d'un texte long : « Bas de page » au début (à droite), « Haut de page » à la fin. */
const jumpBtn = to => `<button type="button" class="jump jump-${to}" hidden>${to === 'dn' ? '⤓ Bas de page' : '⤒ Haut de page'}</button>`;
function bodyDivers(box, n, refreshTags) {
  box.innerHTML = jumpBtn('dn') + Rich.editor(n.data.html, n.data.text, 'Écris ici… (#thème pour classer)', 'big') + jumpBtn('up');
  const t = debounce(refreshTags, 500), ed = $('.rte', box);
  ed.oninput = e => { Rich.bind(n.data, 'text', 'html', e.target); touch(n); save(); t(); };
  // un texte plus long que l'écran : un bouton à chaque bout pour sauter à l'autre (le clavier, s'il est ouvert, reste ouvert)
  const dn = $('.jump-dn', box), up = $('.jump-up', box);
  const room = () => window.innerHeight - ($('.topbar').offsetHeight || 60) - 24;   // place disponible pour le texte, sous la barre du haut
  const sync = () => { if (!ed.isConnected) return window.removeEventListener('resize', sync); const long = ed.offsetHeight > room(); dn.hidden = up.hidden = !long; };
  [dn, up].forEach(b => { b.onmousedown = e => e.preventDefault(); b.onclick = () => { const s = pageScroller(); s.scrollTo({ top: b === dn ? s.scrollHeight : 0, behavior: 'smooth' }); }; });
  if (window.ResizeObserver) new ResizeObserver(sync).observe(ed);
  window.addEventListener('resize', sync); sync();
}
