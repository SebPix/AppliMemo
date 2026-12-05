/* Préférences ⚙︎ : apparence, sauvegarde .json, export PDF, mots de passe, Google Agenda, mise à jour, synchronisation. */
'use strict';

/* ===================== Export JSON =====================
 * Complet : tout l'état (notes, listes types et versions, classeurs, coffres-forts), les sons, les notes Améliorations et les réglages.
 * Sélection : les notes choisies avec leurs versions archivées, classeurs, coffres-forts, sons et notes Améliorations.
 * Jamais exportés : les mots de passe, les clés mémorisées, la connexion à la synchro et à Google. */
const BACKUP_PREFS = ['theme', 'autoLock', 'gmail', 'gClient', 'gCal', 'gTitleOnly'];
function subsetState(keys) {
  const s = Core.emptyState();
  for (const k of keys) {
    const n = k.startsWith('n:') && noteById(k.slice(2));
    if (n) s.notes.push(JSON.parse(JSON.stringify(n)));
  }
  s.binders = exportBinders(s.notes);
  s.lists = JSON.parse(JSON.stringify(live(state.lists).filter(l => l.kind === 'version' && s.notes.some(n => n.id === l.ref))));
  s.vaults = JSON.parse(JSON.stringify(state.vaults.filter(c => s.notes.some(n => isSecured(n) && coffreOf(n) === c))));
  return s;
}
/** Contenu d'un fichier de sauvegarde → { data, locked : sons non inclus faute de mot de passe, absent : sons introuvables ici }. */
async function backupData(only) {
  flush();
  const data = only ? subsetState(only) : JSON.parse(JSON.stringify(state));
  data.local = { amelio: ameliExport(only), ...(only ? { selection: true } : { prefs: Object.fromEntries(BACKUP_PREFS.map(k => [k, prefs[k]])) }) };
  const kids = soundIndex(), sons = {};
  let locked = 0, absent = 0;
  for (const id of soundIndex(data.notes.filter(n => !n.deletedAt)).keys()) {
    let p = null;
    try { p = await packSound(id, kids.get(id) || ''); } catch (e) { /* illisible */ }
    if (!p) absent++; else if (p.locked) locked++; else sons[id] = { mime: p.mime, ...(p.kid ? { kid: p.kid, iv: p.iv } : {}), b64: toB64(p.data) };
  }
  data.sons = sons;
  return { data, locked, absent };
}
async function exportJSON(only) {
  const { data, locked, absent } = await backupData(only);
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `applimemo${only ? '-selection' : ''}-${todayISO()}.json`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  if (locked || absent) toast([locked && `⚠️ ${locked} son(s) de documents verrouillés NON inclus : ouvre-les puis réexporte.`, absent && `${absent} son(s) absent(s) de cet appareil.`].filter(Boolean).join(' '));
}

/* ===================== Import (sauvegardes 1.2 et 1.1.7) ===================== */
async function importSounds(sons) {
  let failed = 0;
  for (const [id, s] of Object.entries(sons && typeof sons === 'object' ? sons : {})) {
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(id) || !s || typeof s.b64 !== 'string') continue;
    try {
      const have = await AudioStore.raw(id);
      if (!have || isSealed(have)) await unpackSound(id, { mime: s.mime, kid: s.kid || '', iv: s.iv || '', data: fromB64(s.b64) });
    } catch (e) { failed++; }
  }
  if (failed) toast(`${failed} son(s) n’ont pas pu être enregistrés (espace insuffisant ?).`);
}
/** Réglages d'un fichier. Remplacer : tous ; fusionner : seulement les réglages Google encore vides ici. */
function importPrefs(p, replace) {
  if (!p || typeof p !== 'object') return;
  const g = SyncCore.cleanSettings(p), mine = SyncCore.cleanSettings(prefs);
  if (replace) {
    Object.assign(prefs, g);
    if (['auto', 'light', 'dark'].includes(p.theme)) prefs.theme = p.theme;
    if ([-1, 0, 1, 2, 5, 15, 30].includes(p.autoLock)) prefs.autoLock = p.autoLock;
  } else Object.assign(prefs, SyncCore.mergeSettings(undefined, mine, g, true));
  savePrefs(); persistKeys(); armLock();
}
/** Éléments présents dans le fichier mais supprimés sur cet appareil depuis : [élément du fichier]. */
const deletedHere = incoming => ['notes', 'lists', 'binders', 'vaults', 'secrets'].flatMap(f => {
  const gone = new Set(state[f].filter(x => x.deletedAt).map(x => x.id));
  return incoming[f].filter(x => !x.deletedAt && gone.has(x.id));
});
function importSheet(name, data) {
  const incoming = Core.migrate(data), out = Core.leftOut(data), local = data.local || {};
  const count = (k, one, many) => k && `${k} ${k > 1 ? many : one}`;
  const skipped = [count(out.days, 'journée', 'journées'), count(out.todos, 'élément « À faire »', 'éléments « À faire »'), count(out.photos, 'mémo « Photos »', 'mémos « Photos »')].filter(Boolean).join(', ');
  const back = deletedHere(incoming);
  openSheet(`<h3>Importer « ${esc(name)} »</h3>${skipped ? `<p class="meta">⚠️ Non repris dans cette version : ${esc(skipped)}. Ils restent dans le fichier et dans la 1.1.7.</p>` : ''}
    ${back.length ? `<label class="row" style="gap:8px;margin-bottom:10px"><input type="checkbox" id="imp-back" style="width:auto;flex:none"><span>En fusionnant, faire aussi revenir les ${back.length} élément(s) du fichier supprimés ici depuis</span></label>` : ''}
    <div class="btn-list"><button class="btn-gold" data-a="merge">Fusionner avec mes données (recommandé)</button>
      ${local.selection ? '<p class="meta">Ce fichier ne contient qu’une sélection : il ne peut qu’être fusionné.</p>' : '<button class="btn-red" data-a="replace">Remplacer toutes mes données</button>'}
      <button data-a="no">Annuler</button>
      <p class="meta" style="margin:6px 0 0">Fusionner garde la version la plus récente de chaque élément.</p></div>`, c => {
    $$('[data-a]', c).forEach(b => (b.onclick = async () => {
      const a = b.dataset.a, revive = !!($('#imp-back', c) && $('#imp-back', c).checked);
      closeSheet(); if (a === 'no') return;
      await importSounds(data.sons);
      const before = { amelio: ameliExport(), prefs: { ...prefs } };
      withUndo(a === 'merge' ? 'Sauvegarde fusionnée' : 'Sauvegarde importée', () => {
        if (a === 'merge' && revive) back.forEach(x => (x.updatedAt = now()));
        // synchronisé : « remplacer » doit dater les changements et marquer les suppressions, sinon le serveur rétablirait tout
        state = a === 'merge' ? Core.merge(state, incoming) : Sync.enabled() ? Core.restoreFrom(incoming, state, now()) : incoming;
        ameliImport(local.amelio, a === 'merge'); importPrefs(local.prefs, a === 'replace'); lockAll(true); Hist.clear(); render();
      }, () => { ameliImport(before.amelio, false); Object.assign(prefs, before.prefs); savePrefs(); persistKeys(); });
    }));
  });
}
$('#file-import').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (!data || typeof data !== 'object' || !Array.isArray(data.notes)) throw 0;
    importSheet(f.name, data);
  } catch { toast('Fichier invalide.'); }
};

/* ===================== Mise à jour de l'appli =====================
 * L'appli est servie « cache d'abord » par le service worker (sw.js) : une nouvelle version n'apparaît qu'après un relancement,
 * et un iPhone peut rester bloqué sur l'ancienne. « Forcer » : recharge chaque fichier depuis le serveur (en contournant le cache
 * HTTP), désinscrit le service worker de l'appli, vide ses caches (pas ceux des autres applis de la même adresse), puis recharge l'appli. Les données (localStorage, IndexedDB) ne sont pas touchées. */
async function onlineVersion() {
  const r = await fetch('app.js?v=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('http ' + r.status);
  const m = (await r.text()).match(/APP_VERSION\s*=\s*'([^']+)'/);
  if (!m) throw new Error('version introuvable');
  return m[1];
}
async function forceUpdate(setMsg) {
  flush();
  try {
    setMsg('Téléchargement des fichiers…');
    let files = [];
    try {
      const sw = await (await fetch('sw.js?v=' + Date.now(), { cache: 'reload' })).text();
      const m = sw.match(/ASSETS\s*=\s*(\[[^\]]*\])/);
      if (m) files = JSON.parse(m[1].replace(/'/g, '"'));
    } catch (e) { /* repli ci-dessous */ }
    if (!files.length) files = ['./', 'index.html', 'styles.css', ...[...document.scripts].map(s => s.getAttribute('src')).filter(Boolean)];
    const res = await Promise.all(files.map(f => fetch(f, { cache: 'reload' }).then(r => r.ok).catch(() => false)));
    if (!res.some(Boolean)) throw new Error('hors ligne');
    setMsg('Nettoyage…');
    // seulement ce qui appartient à cette appli : d'autres (dont la 1.1.7) peuvent partager la même adresse
    if ('serviceWorker' in navigator) { const reg = await navigator.serviceWorker.getRegistration(); if (reg) await reg.unregister(); }
    if (window.caches) await Promise.all((await caches.keys()).filter(k => k.startsWith('am121')).map(k => caches.delete(k)));
    setMsg('Rechargement…');
    location.replace(location.pathname + '?maj=' + Date.now() + (location.hash || ''));
  } catch (e) { setMsg('Impossible : vérifie ta connexion internet, puis réessaie.'); }
}

/* ===================== Export PDF (impression) =====================
 * Pas de bibliothèque : on compose une version imprimable dans #print-root puis window.print().
 * Dans la fenêtre d'impression, choisir « Enregistrer au format PDF » (sur iPhone : Partager → Enregistrer dans Fichiers). */
const ul = items => `<ul class="pl">${items.join('')}</ul>`;
function groupedList(items, key, rowFn) {
  const g = new Map();
  items.forEach(it => { const k = it[key] || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(it); });
  return [...g].sort((a, b) => (a[0] === '') - (b[0] === '') || a[0].localeCompare(b[0], 'fr'))
    .map(([k, l]) => `${k || g.size > 1 ? `<h3>${esc(k || 'Sans catégorie')}</h3>` : ''}${ul(l.map(rowFn))}`).join('');
}
function printNote(n) {
  const d = n.data; let body = '';
  const clPrint = (items, cols) => `<div style="column-count:${cols || 2};column-gap:24px">${ul(items.map(i => i.blk ? `<li style="list-style:none;column-span:all;white-space:pre-wrap">${i.done ? '☑' : '☐'} ${i.done ? `<s>${esc(i.t)}</s>` : esc(i.t)}</li>` : `<li>${i.done ? '☑' : '☐'} ${esc(i.t)}</li>`))}</div>`;
  if (n.type === 'checklist') body = clPrint(d.items, d.cols);
  else if (n.type === 'liste') body = d.parts.map(p => (p.k === 'cl' ? `<h3>☑️ ${esc(p.title || 'Check-liste')}</h3>${clPrint(p.items, p.cols)}` : p.k === 'blk' ? `<h3>${esc(p.title)}</h3>${Rich.view(p.html, p.text)}` : Rich.view(p.html, p.text))).join('');
  else if (n.type === 'divers' || n.type === 'ecritures') body = Rich.view(d.html, d.text);
  else if (n.type === 'birthdays') body = `<table>${[...d.items].sort((a, b) => nextBday(a).days - nextBday(b).days).map(i =>
    `<tr><td>${i.j} ${MOIS[i.m - 1]}${i.a ? ' ' + i.a : ''}</td><td><b>${esc(i.nom)}</b></td><td>${esc(i.note)}</td></tr>`).join('')}</table>`;
  else if (n.type === 'links') body = groupedList(d.items, 'cat', i => `<li><b>${esc(i.titre || hostOf(i.url))}</b><br><small>${esc(i.url)}</small>${i.note ? `<br>${esc(i.note)}` : ''}</li>`);
  else if (n.type === 'emails') body = groupedList(d.items, 'cat', i => `<li><b>${esc(i.nom)}</b> — ${esc(i.email)}${i.note ? `<br>${esc(i.note)}` : ''}</li>`);
  else if (n.type === 'places') body = groupedList(d.items, 'cat', i => `<li><b>${esc(i.nom)}</b> — ${esc(i.adresse)}${i.note ? `<br>${esc(i.note)}` : ''}</li>`);
  else if (n.type === 'voice') body = ul(d.items.map(i => `<li>🎙️ <b>${esc(i.titre || 'Vocal')}</b> — ${esc(dateFR(i.at || 0))} · ${fmtDur(i.dur || 0)}${i.note ? `<br>${esc(i.note)}` : ''}</li>`));
  return `<section class="pj"><h2>${noteIcon(n)} ${esc(noteTitle(n))}</h2>${body}</section>`;
}
function printKeys(keys) {
  let skipped = 0;
  const notes = keys.filter(k => k.startsWith('n:')).map(k => noteById(k.slice(2))).filter(Boolean)
    .filter(n => (n.lock ? (skipped++, false) : true)).sort((a, b) => Core.TYPES.indexOf(a.type) - Core.TYPES.indexOf(b.type) || noteTitle(a).localeCompare(noteTitle(b), 'fr'));
  if (!notes.length) return toast(skipped ? 'Les documents protégés ne s’exportent pas en PDF.' : 'Rien à exporter.');
  $('#print-root').innerHTML = notes.map(printNote).join('');
  if (skipped) toast('Documents protégés exclus du PDF.');
  setTimeout(() => window.print(), 150);
}
window.addEventListener('afterprint', () => { $('#print-root').innerHTML = ''; });

/* ===================== Vue Préférences ===================== */
VIEWS.reglages = app => {
  const nc = coffres().length, nd = liveNotes().filter(isSecured).length;
  app.innerHTML = `
    <div class="card"><h3>🎨 Apparence</h3>
      <select id="p-theme"><option value="auto">Automatique (selon l’appareil)</option><option value="light">Clair</option><option value="dark">Sombre</option></select></div>

    <div class="card"><h3>💾 Sauvegarde (.json)</h3>
      <p class="meta">Un fichier .json contient tout : documents, listes types et versions, classeurs, coffres-forts, « Mes mots de passe », sons, notes Améliorations et réglages. Les documents protégés et vos mots de passe y restent chiffrés. L’import accepte aussi les sauvegardes de la 1.1.7 (mémos et listes).</p>
      <div class="btn-list"><button id="p-exp">⬇︎ Exporter tout (JSON)</button><button id="p-exp-sel">⬇︎ Exporter une sélection (JSON)…</button><button id="p-imp">⬆︎ Importer un fichier…</button></div></div>

    <div class="card"><h3>📄 Export PDF</h3>
      <p class="meta">Choisis un ou plusieurs mémos. Les documents protégés ne sont jamais exportés en PDF.</p>
      <div class="btn-list"><button id="p-pdf-sel">Choisir les pages à exporter…</button><button id="p-pdf-all">Tout exporter</button></div></div>

    <div class="card"><h3>🔐 Coffres-forts et mots de passe</h3>
      <p class="meta">${nd} document${nd > 1 ? 's' : ''} protégé${nd > 1 ? 's' : ''} · ${nc} coffre${nc > 1 ? 's' : ''}-fort${nc > 1 ? 's' : ''}. ${keys.size ? 'Au moins un mot de passe est mémorisé.' : 'Tout est verrouillé.'}</p>
      <div class="btn-list">
        <button id="p-vman">🔐 Ouvrir les coffres-forts</button>${keys.size ? '<button id="p-vlock">🔒 Tout verrouiller maintenant</button>' : ''}
        <label>Verrouillage automatique<select id="p-lock">
          <option value="-1">Jamais : saisi une seule fois sur cet appareil</option><option value="0">Quand l’app passe en arrière-plan</option><option value="1">Après 1 min d’inactivité</option><option value="2">Après 2 min</option>
          <option value="5">Après 5 min</option><option value="15">Après 15 min</option><option value="30">Après 30 min</option></select></label></div></div>

    ${Gcal.settingsCard()}

    <div class="card"><h3>🔄 Mise à jour de l’appli</h3>
      <p class="meta">Version installée : <b>${esc(APP_VERSION)}</b>. Si une nouvelle version n’apparaît pas (iPhone, appli ajoutée à l’écran d’accueil…), « Forcer la mise à jour » retélécharge tout depuis internet. <b>Tes données ne sont pas touchées.</b></p>
      <div class="btn-list"><button id="p-upd-chk">Vérifier la version en ligne</button><button class="btn-gold" id="p-upd-force">Forcer la mise à jour</button></div>
      <p class="meta" id="p-upd-msg" role="status"></p></div>

    ${Sync.card()}

    <p class="meta" style="text-align:center">AppliMémo ${APP_VERSION} · données ${Sync.enabled() ? 'synchronisées avec ton compte' : 'stockées sur cet appareil'}</p>`;
  $('#p-theme').value = prefs.theme; $('#p-theme').onchange = e => { prefs.theme = e.target.value; savePrefs(); };
  $('#p-lock').value = String(prefs.autoLock); $('#p-lock').onchange = e => { prefs.autoLock = +e.target.value; savePrefs(); armLock(); persistKeys(); };
  const pick = what => { libSelect = true; libOverview = false; nav('#/biblio'); toast(`Coche les pages puis touche « ${what} ».`); };
  $('#p-exp').onclick = () => exportJSON();
  $('#p-exp-sel').onclick = () => pick('JSON');
  $('#p-imp').onclick = () => $('#file-import').click();
  $('#p-pdf-sel').onclick = () => pick('PDF');
  $('#p-pdf-all').onclick = () => printKeys(buildIndex().map(e => e.key));
  $('#p-vman').onclick = () => nav('#/memos/type/password');
  const vl = $('#p-vlock'); if (vl) vl.onclick = () => lockAll();
  Gcal.bindSettings(app);
  Sync.bind();
  const updMsg = t => { $('#p-upd-msg').textContent = t; };
  $('#p-upd-chk').onclick = async () => {
    updMsg('Vérification…');
    try {
      const v = await onlineVersion();
      updMsg(v === APP_VERSION ? `✓ À jour (version ${v}).` : `Version ${v} disponible (installée : ${APP_VERSION}). Touche « Forcer la mise à jour ».`);
    } catch (e) { updMsg('Impossible de joindre le serveur (hors ligne ?).'); }
  };
  $('#p-upd-force').onclick = () => confirmSheet('Retélécharger l’appli et la recharger ? Tes données sont conservées.', 'Mettre à jour', () => forceUpdate(updMsg));
};
