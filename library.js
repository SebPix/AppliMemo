/* Bibliothèque : classeurs, mémos par type, recherche plein texte, thèmes (#) et sélection pour export.
 * Page 2/2 : « Accès rapide » (favoris, récents, liste complète filtrable). */
'use strict';

let libQuery = '';
let libSelect = false;
const libSel = new Set();                                   // clés : 'n:<id>'
const libOpen = new Set(['binders', 'coffres', 'memos', 'themes']);

/* ---------- Index de tout le contenu ---------- */
function buildIndex() {
  return liveNotes().map(n => {
    const e = { key: 'n:' + n.id, kind: TYPE_META[n.type].label, icon: noteIcon(n), cls: keepClass(n), title: noteTitle(n),
      href: '#/note/' + n.id, text: noteText(n), meta: [noteMeta(n), isArchived(n) ? '🗄️ archivée' : ''].filter(Boolean).join(' · '), type: n.type, note: n };
    const bs = bindersOf(n);
    e.binders = bs.map(b => b.id);
    e.tags = Core.extractTags(e.title + '\n' + e.text); e.hay = norm([e.title, e.text, ...bs.map(binderPath)].join('\n'));   // la recherche trouve aussi par classeur
    return e;
  });
}
function allTags(E) {
  const m = new Map();
  for (const e of E) for (const t of e.tags) {
    const x = m.get(t.key) || m.set(t.key, { key: t.key, label: t.label, count: 0 }).get(t.key);
    x.count++;
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
function snippet(e, words, tagKeys) {
  const text = e.text.replace(/\s+/g, ' ');
  const nt = norm(text);
  let i = -1;
  for (const w of words) { i = nt.indexOf(w); if (i > -1) break; }
  if (i < 0) for (const k of tagKeys) { i = nt.indexOf('#' + k); if (i > -1) break; }
  if (i < 0) return text.slice(0, 90);
  const s = Math.max(0, i - 25);
  return (s > 0 ? '…' : '') + text.slice(s, s + 100) + (text.length > s + 100 ? '…' : '');
}
function parseQuery(q) {
  const terms = q.trim().split(/\s+/).filter(Boolean);
  return { words: terms.filter(t => t[0] !== '#').map(norm), tagKeys: terms.filter(t => t[0] === '#' && t.length > 1).map(t => Core.tagKey(t.slice(1))) };
}
function runSearch(E, q) {
  const { words, tagKeys } = parseQuery(q);
  return E.filter(e => tagKeys.every(k => e.tags.some(t => t.key.startsWith(k))) && words.every(w => e.hay.includes(w)));
}

/* ---------- Vue Bibliothèque ---------- */
const row = (e, snip, inBinder) => {
  const color = docColor(e.note, inBinder), eph = (isEph(e.note) ? 'eph' : '') + (color ? ' bcol' : '');
  const inner = `<span>${eph ? ephGlass : e.icon}</span><span class="grow"><strong class="nm">${esc(e.title)}</strong>${binderLabels(e.note, inBinder)}${snip ? `<div class="meta">${esc(snip)}</div>` : ''}</span><span class="meta">${esc(e.meta || '')}</span>${lockBadge(e.note)}`;
  return libSelect
    ? `<label class="lrow item ${e.cls} ${eph} s-memos" style="${colorVars(color)}"><input type="checkbox" data-sel="${e.key}" ${libSel.has(e.key) ? 'checked' : ''}> ${inner}</label>`
    : rowWrap(e.note, `<a class="lrow item ${e.cls} ${eph} s-memos" style="${colorVars(color)}" href="${e.href}">${inner}${rowHandle}</a>`);
};
/** Des fichiers : en lignes (par défaut) ou en tuiles (2, 3 ou 4 par ligne). */
function entries(list, snip = () => '', inBinder) {
  const cols = COLS[libView()];
  if (!cols || !list.length) return list.map(e => row(e, snip(e), inBinder)).join('');
  return `<div class="tiles cols-${cols}">${list.map(e => {
    const color = docColor(e.note, inBinder);
    return libSelect
      ? `<label class="gtile ${e.cls} ${color ? 'bcol' : ''} ${isEph(e.note) ? 'eph' : ''}" style="${colorVars(color)}"><input type="checkbox" data-sel="${e.key}" ${libSel.has(e.key) ? 'checked' : ''}>${gtileInner(e.note)}</label>`
      : noteTile(e.note, { href: e.href, from: inBinder });
  }).join('')}</div>`;
}
const section = (k, icon, title, count, body, keys, cls = '', style = '') => `<details data-k="${k}" ${libOpen.has(k) ? 'open' : ''} class="tree ${cls}" style="${style}">
  <summary><span>${icon} ${esc(title)}</span><span class="meta">${count}</span>${libSelect && keys && keys.length ? `<button class="mini" data-all="${esc(keys.join(','))}">tout</button>` : ''}</summary>${body}</details>`;

function drawLibrary() {
  const E = buildIndex(), body = $('#lib-body');
  if (libQuery.trim()) {
    const { words, tagKeys } = parseQuery(libQuery);
    const last = libQuery.trim().split(/\s+/).pop();
    const sugg = last[0] === '#' ? allTags(E).filter(t => t.key.startsWith(Core.tagKey(last.slice(1)))).slice(0, 8) : [];
    const res = runSearch(E, libQuery).slice(0, 150);
    const groups = new Map();
    res.forEach(e => { if (!groups.has(e.kind)) groups.set(e.kind, []); groups.get(e.kind).push(e); });
    body.innerHTML = `${sugg.length ? `<div class="tags">${sugg.map(t => `<button class="chip" data-tag="${esc(t.label)}">#${esc(t.label)} <span class="meta">${t.count}</span></button>`).join('')}</div>` : ''}
      <div class="meta" style="margin:6px 4px">${res.length} résultat${res.length > 1 ? 's' : ''}</div>
      ${[...groups].map(([k, list]) => `<div class="h2">${esc(k)}</div>${entries(list, e => snippet(e, words, tagKeys))}`).join('')}`;
    $$('[data-tag]', body).forEach(b => (b.onclick = () => {
      const parts = libQuery.trim().split(/\s+/); parts[parts.length - 1] = '#' + b.dataset.tag; libQuery = parts.join(' ') + ' ';
      const i = $('#lib-q'); i.value = libQuery; i.focus(); drawLibrary();
    }));
  } else {
    const tags = allTags(E), binders = liveBinders();
    // un classeur : ses sous-classeurs puis ses notes ; le compteur et « tout » portent sur l'ensemble
    const folder = b => {
      const ids = new Set(subtreeIds(b.id)), all = E.filter(e => e.binders.some(id => ids.has(id)));
      const inside = childrenOf(b.id).map(folder).join('') + entries(E.filter(e => e.binders.includes(b.id)), undefined, b.id);
      return section('binder:' + b.id, binderIcon(b), b.name, all.length, inside || '<p class="empty small">Vide.</p>', all.map(e => e.key), b.color ? 'colored' : '', colorVars(b.color));
    };
    const loose = E.filter(e => !e.binders.length), archived = E.filter(e => isArchived(e.note));
    const unfiled = section('binder:' + UNFILED, '📄', 'Non classé', loose.length, entries(loose, undefined, UNFILED) || '<p class="empty small">Vide.</p>', loose.map(e => e.key));
    body.innerHTML = [
      section('binders', FAN_ICON, 'Classeurs', binders.length, childrenOf('').map(folder).join('') + unfiled, null, 's-classeurs'),
      section('archives', '🗄️', 'Archives', archived.length, `<a class="lrow item" href="#/calnote"><span>${CALNOTE_ICON}</span><span class="grow"><strong>Note calendrier</strong></span><span class="meta">›</span></a>` + (entries(archived) || '<p class="empty small">Rien d’archivé pour l’instant.</p>'), archived.map(e => e.key)),
      coffresSection(E),
      section('memos', '🧾', 'Par type', E.length, MEMO_CATS.filter(t => t !== 'password').map(t => {
        const l = E.filter(e => inCat(e.note, t));
        return section('type:' + t, TYPE_META[t].icon, TYPE_META[t].label, l.length, l.length ? entries(l) : '<p class="empty small">Vide.</p>', l.map(e => e.key));
      }).join(''), E.map(e => e.key), 's-memos'),
      section('themes', '#', 'Thèmes', tags.length, tags.length ? `<div class="tags" style="padding:6px 10px">${tags.map(t =>
        `<a class="chip" href="#/tag/${encodeURIComponent(t.key)}">#${esc(t.label)} <span class="meta">${t.count}</span></a>`).join('')}</div>`
        : '<p class="empty small">Écris <b>#mot</b> dans n’importe quelle note : il apparaîtra ici.</p>'),
    ].join('');
  }
  $$('[data-sel]', body).forEach(c => (c.onchange = () => {
    c.checked ? libSel.add(c.dataset.sel) : libSel.delete(c.dataset.sel);
    $$(`[data-sel="${c.dataset.sel}"]`, body).forEach(x => (x.checked = c.checked));   // une note apparaît à plusieurs endroits
    drawSelBar();
  }));
  $$('[data-all]', body).forEach(b => (b.onclick = e => {
    e.preventDefault(); const keys = b.dataset.all.split(',');
    const all = keys.every(k => libSel.has(k)); keys.forEach(k => (all ? libSel.delete(k) : libSel.add(k))); drawLibrary(); drawSelBar();
  }));
}
/** Rubrique « Coffres-forts » de la Bibliothèque : les documents protégés (seuls ou par coffre) et l'accès à « Mes mots de passe ». */
function coffresSection(E) {
  const docs = E.filter(e => e.note.lock);
  const folder = c => { const mine = docs.filter(e => coffreOf(e.note) === c); return section('coffre:' + c.id, '🔒', c.name, mine.length, entries(mine) || '<p class="empty small">Vide.</p>', mine.map(e => e.key)); };
  const alone = docs.filter(e => !coffreOf(e.note));
  const perso = libSelect ? '' : '<a class="lrow item" href="#/mdp"><span>🔑</span><span class="grow"><strong>Mes mots de passe</strong></span><span class="meta">›</span></a>';
  return section('coffres', '🔐', 'Coffres-forts', docs.length, perso + entries(alone) + coffres().map(folder).join(''), docs.map(e => e.key));
}
function drawSelBar() {
  const bar = $('#sel-bar'); if (!bar) return;
  bar.hidden = !libSelect;
  $('#sel-n', bar).textContent = `${libSel.size} sélectionné${libSel.size > 1 ? 's' : ''}`;
  $$('button[data-x]', bar).forEach(b => (b.disabled = !libSel.size));
}

/* Deux pages dans l'onglet : 1/2 « Bibliothèque » (arborescence) et 2/2 « Accès rapide ».
 * Un 2e appui sur l'onglet (déjà ouvert) passe à l'autre page ; depuis un autre onglet, on retrouve la dernière page vue. */
const LIBPAGE_KEY = 'applimemo2.libpage';
let libOverview = false, libFull = false, libFullQ = '';   // libOverview : dernière page vue (mémorisée, y compris entre deux lancements)
try { libOverview = localStorage.getItem(LIBPAGE_KEY) === 'quick'; } catch (e) { /* ignoré */ }
// Phase de capture : on note si on était DÉJÀ dans l'onglet avant que le gestionnaire de navigation ne change l'adresse.
let wasInBiblio = false;
$('#tabbar').addEventListener('click', () => { wasInBiblio = parseRoute().name === 'biblio'; }, true);
$('#tabbar').addEventListener('click', e => {
  if (e.target.closest('button[data-view=biblio]') && wasInBiblio) { libOverview = !libOverview; render(); }
});
/** Appelé par render() avant chaque page : mémorise la page et dessine l'onglet (nom, icône, « 1/2 » ou « 2/2 »). */
function libChrome() {
  try { localStorage.setItem(LIBPAGE_KEY, libOverview ? 'quick' : 'lib'); } catch (e) { /* ignoré */ }
  const html = `<span class="ic">${libOverview ? STAR_ICON : LIB_ICON}<sup class="pg">${libOverview ? '2/2' : '1/2'}</sup></span>${libOverview ? 'Accès rapide' : 'Bibliothèque'}`, tb = $('#tabbar [data-view=biblio]');
  tb.dataset.pg = libOverview ? 'quick' : 'lib';
  if (tb.dataset.h !== html) { tb.dataset.h = html; tb.innerHTML = html; }   // ne réécrit que si ça change : sinon la cible d'un clic sur l'icône disparaît entre appui et relâchement
}

/* ---------- Accès rapide ---------- */
const quickRow = n => noteRow(n, TYPE_META[n.type].one, 's-memos', { under: binderLabels(n) });
/** Toutes les notes avec de quoi filtrer : classeur, catégorie, durée de conservation, thèmes (#). */
function fullItems() {
  return activeNotes().map(n => {
    const text = noteTitle(n) + '\n' + noteText(n), bs = bindersOf(n);
    return { at: n.updatedAt, name: noteTitle(n), cat: TYPE_META[n.type].label, keep: keepOf(n), themes: Core.extractTags(text).map(t => t.label),
      binders: bs.length ? [...new Set(bs.flatMap(b => lineage(b).map(x => x.id)))] : [UNFILED], hay: norm([text, ...bs.map(binderPath)].join('\n')), note: n };   // filtrer un classeur inclut ses sous-classeurs
  });
}
/* Filtres de la liste complète : les rubriques sont les boutons de la page ; chacune déploie ses propositions sous la barre (plusieurs choix possibles). */
const libFilt = { bd: new Set(), cat: new Set(), keep: new Set(), th: new Set(), sort: 'mod' };
const libFiltOpen = new Set();
const SORTS = { mod: 'Date de modification', name: 'Nom (A → Z)', cat: 'Catégorie' };
function drawFullList(box, useFilters = false) {
  const words = norm(libFullQ).split(/\s+/).filter(Boolean);
  const F = useFilters ? libFilt : { bd: new Set(), cat: new Set(), keep: new Set(), th: new Set(), sort: 'mod' };
  const thSet = new Set([...F.th].map(norm));
  const items = fullItems()
    .filter(x => words.every(w => x.hay.includes(w)) && (!F.bd.size || x.binders.some(b => F.bd.has(b))) && (!F.cat.size || F.cat.has(x.cat)) && (!F.keep.size || F.keep.has(x.keep)) && (!thSet.size || x.themes.some(t => thSet.has(norm(t)))))
    .sort((x, y) => F.sort === 'name' ? x.name.localeCompare(y.name, 'fr') : F.sort === 'cat' ? x.cat.localeCompare(y.cat, 'fr') || y.at - x.at : y.at - x.at);
  box.innerHTML = items.length ? docList(items.map(x => x.note), viewOf('quick'), quickRow) : '<p class="empty small">Rien ne correspond.</p>';
}
function fullFilterBar() {
  const E = fullItems();
  [...libFilt.bd].forEach(id => { if (!binderExists(id)) libFilt.bd.delete(id); });
  const dims = [
    { k: 'bd', label: 'Classeur', opts: [...binderTree().map(({ b }) => [b.id, binderPath(b)]), [UNFILED, 'Non classé']] },
    { k: 'cat', label: 'Catégorie', opts: [...new Set(E.map(x => x.cat))].sort((x, y) => x.localeCompare(y, 'fr')).map(c => [c, c]) },
    { k: 'keep', label: 'Conservation', opts: Core.KEEPS.filter(k => E.some(x => x.keep === k)).map(k => [k, KEEP[k].label]) },
    { k: 'th', label: 'Thème (#)', opts: [...new Map(E.flatMap(x => x.themes).map(t => [norm(t), t])).values()].sort((x, y) => x.localeCompare(y, 'fr')).map(t => [t, t]) },
    { k: 'sort', label: 'Tri', opts: Object.entries(SORTS), single: true },
  ];
  setActions([
    ...dims.map(d => ({ icon: '', label: d.label + (d.single ? '' : libFilt[d.k].size ? ` (${libFilt[d.k].size})` : ''), cls: libFiltOpen.has(d.k) ? 'on' : '',
      fn: () => { libFiltOpen.has(d.k) ? libFiltOpen.delete(d.k) : libFiltOpen.add(d.k); render(); } })),
    { icon: '↺', label: 'Réinitialiser', fn: () => { libFilt.bd.clear(); libFilt.cat.clear(); libFilt.keep.clear(); libFilt.th.clear(); libFilt.sort = 'mod'; libFiltOpen.clear(); render(); } },
  ]);
  const rows = $('#filter-rows');
  rows.innerHTML = dims.filter(d => libFiltOpen.has(d.k)).map(d => `<div class="frow" data-d="${d.k}"><span class="flab">${d.label}</span><div class="fchips">${
    d.opts.length ? d.opts.map(([v, lab]) => `<button type="button" class="fchip ${(d.single ? libFilt.sort === v : libFilt[d.k].has(v)) ? 'on' : ''}" data-v="${esc(v)}">${esc(lab)}</button>`).join('') : '<span class="meta">Aucune proposition</span>'}</div></div>`).join('');
  rows.hidden = !libFiltOpen.size;
  $$('.fchip', rows).forEach(b => (b.onclick = () => {
    const k = b.closest('.frow').dataset.d, v = b.dataset.v;
    if (k === 'sort') libFilt.sort = v; else libFilt[k].has(v) ? libFilt[k].delete(v) : libFilt[k].add(v);
    render();
  }));
}
const qMore = { fav: false, rec: false };   // « Afficher plus » déployé ?
function libraryOverview(app) {
  // titre (le toucher : Menu) + deux boutons côte à côte (le mode actif est en surbrillance ; liste complète : le retoucher ouvre les filtres)
  $('#view-title').innerHTML = `ACCÈS RAPIDE<span class="vt-tgl"><button type="button" data-vt="full" class="${libFull ? 'on' : ''}">Liste complète${libFull ? ' ▾' : ''}</button><button type="button" data-vt="short" class="${libFull ? '' : 'on'}">Liste réduite</button></span>`;
  $$('#view-title [data-vt]').forEach(b => (b.onclick = e => {
    e.stopPropagation();
    if (libFull && b.dataset.vt === 'full') return toggleBar(!barOpen);   // « Liste complète ▾ » déjà affichée : ses filtres
    libFull = b.dataset.vt === 'full'; barOpen = false; render();
  }));
  $('.top-row').classList.add('has-tgl');
  if (libFull) {
    fullFilterBar();
    app.innerHTML = `${searchHTML('full-q', 'Rechercher un mot-clé…', libFullQ)}<div id="full-list"></div>`;
    drawFullList($('#full-list'), true);
    $('#full-q').oninput = debounce(e => { libFullQ = e.target.value; drawFullList($('#full-list'), true); }, 120);
    return;
  }
  const byMod = (x, y) => y.updatedAt - x.updatedAt;
  const favs = activeNotes().filter(n => n.fav).sort(byMod), recents = activeNotes().sort(byMod);
  const part = (list, key, empty) => {
    if (!list.length) return `<p class="empty small">${empty}</p>`;
    const more = qMore[key], shown = more ? list : list.slice(0, 5);
    return docList(shown, viewOf('quick'), quickRow) + (list.length > 5 ? `<button type="button" class="more-row" data-more="${key}">${more ? 'Afficher moins ▴' : `Afficher plus (${list.length - 5}) ▾`}</button>` : '');
  };
  app.innerHTML = `${searchHTML('quick-q', 'Rechercher dans tous les mémos…', libFullQ)}<div id="quick-res" hidden></div>
    <div id="quick-body"><div class="h2">★ Favoris</div>${part(favs, 'fav', 'Aucun favori. Touche ☆ dans une note pour en ajouter.')}
    <div class="h2">Récents</div>${part(recents, 'rec', 'Aucune note pour l’instant.')}</div>`;
  const quickSearch = () => {
    const on = !!norm(libFullQ).trim(); $('#quick-res', app).hidden = !on; $('#quick-body', app).hidden = on;
    if (on) drawFullList($('#quick-res', app));
  };
  $('#quick-q', app).oninput = debounce(e => { libFullQ = e.target.value; quickSearch(); }, 120);
  quickSearch();
  $$('[data-more]', app).forEach(b => (b.onclick = () => { qMore[b.dataset.more] = !qMore[b.dataset.more]; render(); }));
}

VIEWS.biblio = app => {
  if (libOverview) return libraryOverview(app);
  app.innerHTML = `<div class="row" style="margin-bottom:10px"><input type="search" id="lib-q" class="grow" placeholder="Rechercher… (#thème, mot)" value="${esc(libQuery)}" autocomplete="off">
      <button id="lib-sel" class="${libSelect ? 'btn-gold' : ''}">${libSelect ? 'Annuler' : 'Sélection'}</button></div>
    <div id="lib-body"></div>
    <div id="sel-bar" class="selbar" hidden><span id="sel-n" class="grow"></span><button data-x="pdf" class="btn-blue">PDF</button><button data-x="json">JSON</button></div>`;
  $('#lib-q').oninput = debounce(e => { libQuery = e.target.value; drawLibrary(); }, 120);
  $('#lib-sel').onclick = () => { libSelect = !libSelect; if (!libSelect) libSel.clear(); render(); };
  $('#sel-bar [data-x=pdf]').onclick = () => printKeys([...libSel]);
  $('#sel-bar [data-x=json]').onclick = () => exportJSON([...libSel]);
  drawLibrary(); drawSelBar();
};
$('#app').addEventListener('toggle', e => {
  const d = e.target.closest && e.target.closest('details[data-k]');
  if (d) d.open ? libOpen.add(d.dataset.k) : libOpen.delete(d.dataset.k);
}, true);

/* ---------- Page d'un thème (#) ---------- */
VIEWS.tag = (app, r) => {
  const E = buildIndex(), tag = allTags(E).find(t => t.key === r.key);
  const res = E.filter(e => e.tags.some(t => t.key === r.key));
  setTitle('#' + (tag ? tag.label : r.key).toUpperCase());
  const groups = new Map();
  res.forEach(e => { if (!groups.has(e.kind)) groups.set(e.kind, []); groups.get(e.kind).push(e); });
  const tagRow = e => rowWrap(e.note, `<a class="lrow item ${isEph(e.note) ? 'eph' : ''} ${docColor(e.note) ? 'bcol' : ''}" style="${colorVars(docColor(e.note))}" href="${e.href}"><span>${isEph(e.note) ? ephGlass : e.icon}</span>
      <span class="grow"><strong class="nm">${esc(e.title)}</strong><div class="meta">${esc(snippet(e, [], [r.key]))}</div></span>${lockBadge(e.note)}${rowHandle}</a>`);
  const cols = COLS[viewOf('tag')];
  app.innerHTML = res.length ? `<div class="meta" style="margin:0 4px 6px">${res.length} page${res.length > 1 ? 's' : ''} contiennent <strong>#${esc(tag.label)}</strong></div>
    ${[...groups].map(([k, list]) => `<div class="h2">${esc(k)}</div>${cols ? `<div class="tiles cols-${cols}">${list.map(e => noteTile(e.note, { href: e.href })).join('')}</div>` : list.map(tagRow).join('')}`).join('')}`
    : '<p class="empty">Plus aucune note ne contient ce thème.</p>';
};
