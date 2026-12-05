/* Mémos : accueil, pages « Mémos » et « Liste » (check-listes et listes), liste d'un autre type, page d'une note.
 * Le contenu de chaque type est ailleurs : checklist.js, liste.js, fiches.js, coffre.js, voice.js. */
'use strict';

/* ---------- Données ---------- */
const defaultData = type => Core.emptyData(type);   // liste : le premier morceau de texte est ajouté à l'ouverture (normalizeParts)
function newNote(type, title, binders = []) {
  const n = touch({ id: uid(), type, title, fav: false, data: defaultData(type), ...(binders.length ? { binders } : {}) });
  state.notes.push(n); save();
  return n;
}
/** Texte brut d'une note (recherche, hashtags). Le coffre n'est jamais indexé. */
function noteText(n) {
  const d = n.data;
  if (n.type === 'divers' || n.type === 'ecritures') return d.text;
  if (n.type === 'liste') return d.parts.map(p => (p.k === 'cl' ? [p.title, ...p.items.map(i => i.t)] : p.k === 'blk' ? [p.title, p.text] : [p.text]).filter(Boolean).join('\n')).filter(Boolean).join('\n');
  if (n.type === 'voice') return d.items.map(i => [i.titre, i.note].filter(Boolean).join(' ')).join('\n');
  return d.items.map(it => Object.entries(it).filter(([k, v]) => k !== 'id' && k !== 'done' && v !== null && v !== '').map(([, v]) => v).join(' ')).join('\n');
}
function noteMeta(n) {
  const d = n.data, ratio = its => `${its.filter(i => i.done).length}/${its.length}`;
  if (n.lock) return '';   // protégé : le cadenas suffit (voir lockBadge)
  if (n.type === 'checklist') return ratio(clReal(d.items));
  if (n.type === 'liste') { const its = d.parts.filter(p => p.k === 'cl').flatMap(p => clReal(p.items)); return its.length ? ratio(its) : ''; }
  if (n.type === 'divers' || n.type === 'ecritures') return '';   // le nom seulement, pas le début du texte
  if (n.type === 'voice') return `${d.items.length} enregistrement${d.items.length > 1 ? 's' : ''}`;
  return `${d.items.length} élément${d.items.length > 1 ? 's' : ''}`;
}
const noteTitle = n => n.title || TYPE_META[n.type].one;
const noteIcon = n => TYPE_META[n.type].icon;
const tagChips = (text, max = 6) => Core.extractTags(text).slice(0, max).map(t => `<a class="chip" href="#/tag/${encodeURIComponent(t.key)}">#${esc(t.label)}</a>`).join('');
/** Titre en HTML : l'heure finale d'un nom automatique (« … 14:35 ») est réduite. */
const titleHTML = t => esc(t).replace(/\s(\d{2}:\d{2})$/, ' <small class="t-hm">$1</small>');
/** Nom d'une note éphémère créée d'un clic : « Liste du 02/12 14:35 ». */
const ephName = type => { const d = new Date(); return `${TYPE_META[type].one} du ${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Ligne d'une note dans une liste : meta = texte à droite ; under = HTML sous le titre. */
const noteRow = (n, meta = '', cls = '', { href = '#/note/' + n.id, under = '' } = {}) => `<a class="card item lrow ${keepClass(n)} ${cls}" href="${href}"><span>${n.fav ? '★' : keepOf(n) === 'eph' ? '⏳' : noteIcon(n)}</span>
  <span class="grow">${titleHTML(noteTitle(n))}${under}</span>${meta ? `<span class="meta">${esc(meta)}</span>` : ''}${lockBadge(n)}</a>`;

function createNoteFlow(type, { eph = false } = {}) {
  const m = TYPE_META[type], divers = type === 'divers', here = currentBinder(), pre = presetBinder(), loose = parseRoute().id === UNFILED;
  // la note s'ouvre dans le classeur d'où on l'a créée (ou dans « Non classé »), si elle y est
  const open = n => nav(noteHref(n.id, loose && !n.binders ? UNFILED : (n.binders || []).includes(here) ? here : ''));
  if (eph) {   // éphémère : option rapide, aucun nom demandé ; on arrive directement dans la note
    const n = newNote(type, ephName(type), pre ? [pre] : []);
    setKeep(n, 'eph');
    toast('Éphémère : supprimée dans 24 heures.');
    return open(n);
  }
  promptSheet(divers ? 'Nom du mémo' : `Nouveau : ${m.one}`,
    { label: divers ? 'Mémo …' : 'Nom', value: divers ? '' : m.def, okLabel: 'Créer', prefix: divers ? 'Mémo' : '', extra: binderChecks(pre) }, (v, fields) => {
      v = v.trim();
      open(newNote(type, divers ? 'Mémo' + (v ? ' ' + v : '') : v || m.def, fields.getAll('b')));
    });
}
/** Copie d'une note (sans sa date Google Agenda : pas de second événement sans le demander). */
function cloneNote(src) {
  const c = JSON.parse(JSON.stringify(src));
  Object.assign(c, { id: uid(), title: noteTitle(src) + ' (copie)', fav: false, updatedAt: now() });
  delete c.deletedAt; delete c.cal; delete c.calTime;
  const renew = (items, audio) => items.forEach(it => { const old = it.id; it.id = uid(); if (audio) copyAudio(old, it.id); });
  if (c.data.parts) c.data.parts.forEach(p => { p.id = uid(); if (p.items) renew(p.items); });
  else if (c.data.items) renew(c.data.items, c.type === 'voice');
  state.notes.push(c); return c;
}

/** Rubrique « Mots de passe » : tout document protégé par mot de passe (il reste aussi dans sa rubrique). */
const inCat = (n, t) => catOf(n.type) === t || (t === 'password' && !!n.lock);

/* ---------- Accueil Mémos ---------- */
let mmQ = '';
VIEWS.memos = app => {
  const notes = liveNotes();
  const favs = notes.filter(n => n.fav), recents = [...notes].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const list = arr => arr.map(n => noteRow(n)).join('');   // favoris et récents : le titre seulement
  app.innerHTML = `
    <div class="tiles">${MEMO_CATS.map(t => `<a class="tile" href="#/memos/type/${t}"><span class="ti">${TYPE_META[t].icon}</span>
      <strong>${TYPE_META[t].label}</strong><span class="meta">${notes.filter(n => inCat(n, t)).length}</span></a>`).join('')}</div>
    ${searchHTML('mm-q', 'Rechercher un mémo…', mmQ)}<div id="mm-res" hidden></div>
    <div id="mm-body">${favs.length ? `<div class="h2">★ Favoris</div>${list(favs)}` : ''}
    ${recents.length ? `<div class="h2">Récents</div>${list(recents)}` : '<p class="empty">Aucun mémo pour l’instant.<br>Choisis un type ci-dessus pour commencer.</p>'}</div>`;
  const search = () => {
    const words = norm(mmQ).split(/\s+/).filter(Boolean), res = $('#mm-res', app);
    res.hidden = !words.length; $('#mm-body', app).hidden = !!words.length;
    if (!words.length) return;
    const hits = notes.filter(n => words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w))).sort((x, y) => y.updatedAt - x.updatedAt);
    res.innerHTML = hits.length ? hits.map(n => noteRow(n, TYPE_META[n.type].one)).join('') : '<p class="empty small">Aucun mémo ne correspond.</p>';
  };
  $('#mm-q', app).oninput = debounce(e => { mmQ = e.target.value; search(); }, 120);
  search();
};

/* ---------- Pages « Mémos » et « Liste » : création, affichage par classeur, recherche, sélection ---------- */
const pageSel = { divers: new Set(), listes: new Set() };   // notes cochées
const pageQ = { divers: '', listes: '' };
function notesPage(app, key) {
  const lists = key === 'listes', sel = pageSel[key];
  setTitle(TYPE_META[key].label.toUpperCase());
  const all = liveNotes().filter(n => catOf(n.type) === key).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  const bar = binderFilterHTML(key), shownBinder = pageFilter[key];   // (binderFilterHTML écarte un classeur disparu)
  const notes = all.filter(n => inBinder(n, shownBinder));
  [...sel].forEach(id => { if (!notes.some(n => n.id === id)) sel.delete(id); });
  const sq = (id, ic, label, cls = '') => `<button type="button" class="sq ${cls}" id="${id}"><span class="sq-ic">${ic}</span><span>${label}</span></button>`;
  const create = lists ? `<div class="cl-top">${sq('cl-new', '＋', 'Nouvelle Check-liste')}${sq('li-new', '＋', 'Nouvelle Liste')}
      ${sq('cl-neweph', '⏳', 'Check-liste éphémère')}${sq('li-neweph', '⏳', 'Liste éphémère')}${sq('cl-tpl', '📑', 'Listes types', 'sq-wide')}</div>`
    : '<button type="button" class="btn-gold new-memo" id="dv-new">＋ Nouveau Mémo</button>';
  const empty = shownBinder ? (lists ? 'Aucune liste dans ce classeur.' : 'Aucun mémo dans ce classeur.')
    : lists ? 'Aucune liste.<br>Crées-en une, ou pars d’une liste type.' : 'Aucun mémo pour l’instant.';
  app.innerHTML = `${create}${bar}
    ${searchHTML('pg-q', lists ? 'Rechercher une liste…' : 'Rechercher un mémo…', pageQ[key])}
    ${notes.length ? `<div class="cl-sel"><label class="cl-all"><input type="checkbox" id="pg-all" aria-label="Tout sélectionner"> <span class="meta" id="pg-cnt"></span></label>
      <div class="cl-acts"><button class="mini" data-act="file">📁 Classer</button><button class="mini" data-act="rename">✎ Renommer</button><button class="mini" data-act="dup">⧉ Dupliquer</button><button class="mini danger" data-act="del">🗑 Supprimer</button>
        ${lists ? '<button class="mini" data-act="save">💾 Archiver</button><button class="mini" data-act="ver">🕘 Bibliothèque</button>' : ''}</div></div>` : ''}
    <div id="pg-list">${notes.length ? notes.map(n => `<div class="cl-li" data-id="${n.id}"><input type="checkbox" data-sel aria-label="Sélectionner" ${sel.has(n.id) ? 'checked' : ''}>
      ${noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '), 'grow', { under: binderLabels(n, shownBinder) })}</div>`).join('')
      : `<p class="empty">${empty}</p>`}</div>`;
  const visible = () => {
    const words = norm(pageQ[key]).split(/\s+/).filter(Boolean);
    return notes.filter(n => words.every(w => norm(noteTitle(n) + ' ' + noteText(n)).includes(w)));
  };
  const sync = () => {
    const vis = visible(), ids = new Set(vis.map(n => n.id));
    $$('#pg-list .cl-li', app).forEach(el => { el.hidden = !ids.has(el.dataset.id); $('[data-sel]', el).checked = sel.has(el.dataset.id); });
    const picked = vis.filter(n => sel.has(n.id)), box = $('#pg-all', app);
    if (!box) return;
    box.checked = vis.length > 0 && picked.length === vis.length;
    $('#pg-cnt', app).textContent = picked.length ? `${picked.length} sélectionné${lists ? 'e' : ''}${picked.length > 1 ? 's' : ''}` : 'Tout sélectionner';
    $$('[data-act]', app).forEach(b => {
      const a = b.dataset.act;
      b.disabled = a === 'file' || a === 'dup' || a === 'del' ? !picked.length : picked.length !== 1 || ((a === 'save' || a === 'ver') && (picked[0].type !== 'checklist' || !!picked[0].lock));   // archives : check-listes non protégées
    });
  };
  $('#pg-q', app).oninput = debounce(e => { pageQ[key] = e.target.value; sync(); }, 120);
  $$('#pg-list [data-sel]', app).forEach(cb => (cb.onchange = () => { const id = cb.closest('.cl-li').dataset.id; cb.checked ? sel.add(id) : sel.delete(id); sync(); }));
  const box = $('#pg-all', app);
  if (box) box.onchange = () => { visible().forEach(n => (box.checked ? sel.add(n.id) : sel.delete(n.id))); sync(); };
  $$('[data-act]', app).forEach(b => (b.onclick = () => {
    const ps = visible().filter(n => sel.has(n.id)), one = ps[0], a = b.dataset.act;
    if (a === 'file') fileSheet(ps, () => { sel.clear(); toast('Classement enregistré ✓'); render(); });
    else if (a === 'rename') promptSheet('Renommer', { label: 'Nom', value: one.title, okLabel: 'Renommer' }, v => { one.title = v.trim() || TYPE_META[one.type].def; touch(one); save(); render(); });
    else if (a === 'dup') { ps.forEach(cloneNote); save(); sel.clear(); toast(ps.length > 1 ? `${ps.length} éléments dupliqués.` : 'Élément dupliqué.'); render(); }
    else if (a === 'del') confirmSheet(ps.length > 1 ? `Supprimer ces ${ps.length} éléments ?` : `Supprimer « ${noteTitle(one)} » ?`, 'Supprimer',
      () => { withUndo('Supprimé', () => ps.forEach(kill)); sel.clear(); render(); });
    else if (a === 'save') saveVersion(one);
    else if (a === 'ver') versionsSheet(one);
  }));
  sync();
  const on = (id, fn) => { const el = $(id, app); if (el) el.onclick = fn; };
  bindBinderFilter(app, key, all);
  on('#dv-new', () => createNoteFlow('divers'));
  on('#cl-new', () => createNoteFlow('checklist'));
  on('#cl-neweph', () => createNoteFlow('checklist', { eph: true }));
  on('#li-new', () => createNoteFlow('liste'));
  on('#li-neweph', () => createNoteFlow('liste', { eph: true }));
  on('#cl-tpl', checklistTemplates);
  if (lists && tplReturn) { tplReturn = false; checklistTemplates(); }
}

/* ---------- Liste d'un type ---------- */
VIEWS.type = (app, r) => {
  const t = r.type;
  if (t === 'divers' || t === 'listes') return notesPage(app, t);
  if (t === 'password') return coffresPage(app);
  if (!TYPE_META[t] || isListType(t)) return nav(isListType(t) ? '#/memos/type/listes' : '#/memos');
  setTitle(TYPE_META[t].label.toUpperCase());
  const notes = liveNotes().filter(n => n.type === t).sort((a, b) => (b.fav - a.fav) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  app.innerHTML = `<button class="btn-gold" id="t-new" style="width:100%;margin-bottom:12px">＋ Nouveau : ${esc(TYPE_META[t].one)}</button>
    ${notes.length ? notes.map(n => noteRow(n, [noteMeta(n), keepShort(n)].filter(Boolean).join(' · '))).join('') : '<p class="empty">Rien ici pour l’instant.</p>'}`;
  $('#t-new', app).onclick = () => createNoteFlow(t);
};

/* ---------- Page d'une note ---------- */
const favStar = on => `<svg viewBox="0 0 24 24" width="21" height="21" aria-hidden="true"><path d="M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.4 6.3 20.5l1.2-6.4L2.8 9.6l6.4-.9z" fill="${on ? '#fff' : 'none'}" stroke="#fff" stroke-width="1" stroke-linejoin="round"/></svg>`;
const BODY = { checklist: (...a) => bodyChecklist(...a), liste: (...a) => bodyListe(...a), divers: bodyDivers, ecritures: bodyDivers, voice: (...a) => bodyVoice(...a) };

VIEWS.note = (app, r) => {
  const n = noteById(r.id);
  if (!n) { app.innerHTML = '<p class="empty">Ce mémo n’existe plus.<br><a href="#/memos">Retour aux mémos</a></p>'; return; }
  const isCL = isListType(n.type), expiry = keepSentence(n);
  const expiryHTML = expiry ? `<button type="button" class="keep-line ${keepClass(n)}" id="n-keep">${KEEP[keepOf(n)].icon} ${esc(expiry)}</button>` : '';
  const bs = bindersOf(n);
  app.innerHTML = `<div id="n-tags" class="tags"></div>
    <div class="binder-line">${bs.map(b => binderChip(b, '#/classeur/' + b.id)).join('')}
      <button type="button" class="bname bname-edit" id="n-file">${bs.length ? '✎ Classeurs' : '📄 Non classée · Classer'}</button></div>${expiryHTML}<div id="n-body"></div>`;
  const file = () => fileSheet([n], render);
  $('#n-file', app).onclick = file;
  const keepBtn = $('#n-keep', app); if (keepBtn) keepBtn.onclick = () => keepSheet(n, render);
  const refreshTags = () => { const el = $('#n-tags'); if (el) el.innerHTML = tagChips(n.title + ' ' + noteText(n), 12); };   // différé : la page a pu changer entre-temps
  refreshTags();
  const rename = () => promptSheet('Renommer', { label: 'Nom', value: n.title || '', okLabel: 'OK' }, v => { n.title = v.trim() || TYPE_META[n.type].def; touch(n); save(); render(); });
  const fav = `<button type="button" id="n-fav" class="title-fav" aria-label="Favori">${favStar(n.fav)}</button>`;
  if (isCL) {
    // check-liste et liste : le nom dans une pastille, à la couleur de la durée de conservation
    $('#view-title').innerHTML = `<span class="cl-tabic" title="${TYPE_META[n.type].one}">${noteIcon(n)}</span><span class="title-pill cl-pill k-${keepOf(n)}"><span class="cl-pname">${keepOf(n) === 'eph' ? '⏳ ' : ''}${titleHTML(noteTitle(n))}</span></span>${lockBadge(n)}${fav}`;
    titleEdit = { name: noteTitle(n), fn: rename };
  } else {
    setNoteTitle({ icon: noteIcon(n), name: noteTitle(n), sub: n.title ? TYPE_META[n.type].one : '', onEdit: rename, extra: lockBadge(n) + fav });
  }
  const star = $('#n-fav');
  star.onclick = e => { e.stopPropagation(); n.fav = !n.fav; touch(n); save(); star.innerHTML = favStar(n.fav); };
  // boutons de la page (lucarne : clic sur le titre). Check-listes et listes : renommer / dupliquer / supprimer sont aussi sur la page « Liste ».
  const delNote = () => confirmSheet(`Supprimer « ${noteTitle(n)} » ?`, 'Supprimer', () => { const up = parentHash(r); withUndo('Supprimé', () => kill(n)); nav(r.binder ? up : '#/memos/type/' + catOf(n.type)); });
  const secured = !!n.lock;
  setActions([
    keepAction(n, render),
    { icon: '📁', label: 'Classeurs', fn: file },
    { icon: n.cal ? '📆✓' : '📆', label: 'Google Agenda', fn: () => Gcal.noteSheet(n, render) },
    ...(!secured ? [{ icon: '📄', label: 'PDF', fn: () => printKeys(['n:' + n.id]) }] : []),
    ...(n.type === 'checklist' && !n.lock ? [{ icon: '⭐', label: 'Définir comme type', fn: () => defineTemplate(n) }] : []),
    ...(!isCL ? [{ icon: '⧉', label: 'Dupliquer', fn: () => { const c = cloneNote(n); save(); toast('Note dupliquée.'); nav(noteHref(c.id, r.binder)); } }] : []),
    secured ? { icon: '🔐', label: 'Protection', fn: () => protectionSheet(n) } : { icon: '🔐', label: 'Protéger par mot de passe', fn: () => protectNote(n) },
    { icon: '🗑', label: 'Supprimer', fn: delNote, cls: 'danger' },
  ]);
  (n.lock ? bodyLocked : BODY[n.type] || bodyItems)($('#n-body'), n, refreshTags);
};

/* ---------- Mémo divers et écriture : un texte mis en forme ---------- */
function bodyDivers(box, n, refreshTags) {
  box.innerHTML = Rich.editor(n.data.html, n.data.text, 'Écris ici… (#thème pour classer)', 'big');
  const t = debounce(refreshTags, 500);
  $('.rte', box).oninput = e => { Rich.bind(n.data, 'text', 'html', e.target); touch(n); save(); t(); };
}
