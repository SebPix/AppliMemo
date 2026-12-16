/* Durée de conservation d'une note. Par défaut, tout est conservé. Trois choix :
 *   sans limitation de durée · éphémère (supprimée dans 24 heures) · archivage donné (passé une date choisie, elle part dans les archives).
 * Seules les éphémères sont supprimées, à l'ouverture de l'appli (ou à son retour au premier plan). Les archives : voir datees.js. */
'use strict';

const KEEP = {
  never: { icon: '♾️', label: 'Sans limitation de durée', desc: 'La note est conservée' },
  eph:   { icon: '⏳', label: 'Éphémère', desc: 'Supprimée dans 24 heures' },
  arch:  { icon: '🗄️', label: 'Archivage donné', desc: 'Après la date que tu choisis, elle part dans les archives (Bibliothèque)' },
};
const keepOf = n => (n && n.until && KEEP[n.keep] ? n.keep : 'never');
/** Liseré coloré à gauche d'une ligne (aucun pour une note conservée sans limite). */
const keepClass = n => (keepOf(n) === 'never' ? '' : 'kc k-' + keepOf(n));

/** Temps restant d'une note éphémère : « 23 h », « moins d’1 h ». */
function hoursLeft(n) {
  const h = Math.ceil((n.until - Date.now()) / 36e5);
  return h <= 1 ? 'moins d’1 h' : `${h} h`;
}
const isEph = n => keepOf(n) === 'eph';
const hoursShort = n => hoursLeft(n).replace('moins d’', '<').replace(' h', 'h');
/** Sablier clignotant : repère d'un document éphémère (son nom est en rouge, voir styles.css « .eph »). */
const ephGlass = '<span class="eph-glass" role="img" aria-label="Éphémère" title="Éphémère">⏳</span>';
/** Résumé court ('' pour une note sans limite). */
const keepShort = n => ({ never: '', eph: keepOf(n) === 'eph' ? `éphémère · ${hoursLeft(n)}` : '', arch: keepOf(n) === 'arch' ? (Date.now() < n.until ? `jusqu’au ${dateFR(n.until)}` : 'archivée') : '' }[keepOf(n)]);
/** Phrase affichée dans la note ('' pour une note sans limite). */
const keepSentence = n => (keepOf(n) === 'eph' ? `Éphémère : supprimée dans ${hoursLeft(n)}.`
  : keepOf(n) === 'arch' ? (Date.now() < n.until ? `Sera archivée dans la Bibliothèque après le ${dateFR(n.until)}.` : `Archivée depuis le ${dateFR(n.until)} : elle se trouve dans la Bibliothèque.`) : '');

/** k : 'never' | 'eph' | 'arch' ; until : instant (ms) de suppression (eph) ou d'archivage (arch). */
function setKeep(n, k, until) {
  if (k === 'never') { delete n.keep; delete n.until; }
  else { n.keep = k; n.until = k === 'eph' ? Date.now() + Core.EPH_MS : until; }
  if (k === 'eph') n.fav = false;   // un document éphémère ne peut pas être favori
  touch(n); save();
}

/** Bouton « +24h » d'un document éphémère : sa suppression est repoussée d'un jour. */
function addDay(n) {
  if (!isEph(n)) return;
  n.until += Core.EPH_MS; touch(n); save();
}

/** Fenêtre de choix de la durée ; after() est appelé une fois le choix fait. */
function keepSheet(n, after) {
  const cur = keepOf(n);
  openSheet(`<h3>Durée de conservation</h3><div class="btn-list">${Core.KEEPS.map(k => `<button class="keepopt" data-k="${k}"><span class="ko-ic">${KEEP[k].icon}</span>
    <span class="grow"><strong>${KEEP[k].label}</strong><br><span class="meta">${k === 'arch' && cur === 'arch' ? esc(keepShort(n)) : KEEP[k].desc}</span></span>${k === cur ? '<b>✓</b>' : ''}</button>`).join('')}</div>`, c =>
    $$('[data-k]', c).forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'arch') return untilSheet(n, after);
      closeSheet(); setKeep(n, k); toast(k === 'eph' ? 'Éphémère : supprimée dans 24 heures.' : 'Conservée sans limitation de durée.'); after && after();
    })));
}

/** Durée de conservation de plusieurs documents à la fois (un seul : la fenêtre habituelle). */
function keepManySheet(list, after) {
  if (list.length === 1) return keepSheet(list[0], after);
  openSheet(`<h3>Durée de conservation (${list.length} éléments)</h3><div class="btn-list">${Core.KEEPS.map(k => `<button class="keepopt" data-k="${k}"><span class="ko-ic">${KEEP[k].icon}</span>
    <span class="grow"><strong>${KEEP[k].label}</strong><br><span class="meta">${KEEP[k].desc}</span></span></button>`).join('')}</div>`, c =>
    $$('[data-k]', c).forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'arch') { const first = list[0]; return untilSheet(first, () => { list.slice(1).forEach(x => setKeep(x, 'arch', first.until)); after && after(); }); }
      closeSheet(); list.forEach(x => setKeep(x, k)); toast(k === 'eph' ? 'Éphémères : supprimés dans 24 heures.' : 'Conservés sans limitation de durée.'); after && after();
    })));
}

/** « Archivage donné » : choix de la date jusqu'à laquelle la note est conservée (journée entière comprise). */
function untilSheet(n, after) {
  const PRESETS = [['1 semaine', d => d.setDate(d.getDate() + 7)], ['1 mois', d => d.setMonth(d.getMonth() + 1)],
    ['6 mois', d => d.setMonth(d.getMonth() + 6)], ['1 an', d => d.setFullYear(d.getFullYear() + 1)]];
  const from = shift => { const d = new Date(); shift(d); return isoOf(d); };
  openSheet(`<h3>Archivage donné</h3><form class="form"><label>Garder dans Notes jusqu’au (inclus)<input type="date" name="d" min="${todayISO()}" value="${keepOf(n) === 'arch' && n.until > Date.now() ? isoOf(new Date(n.until)) : from(PRESETS[1][1])}" required></label>
    <div class="row wrap">${PRESETS.map(([l], i) => `<button type="button" class="mini" data-p="${i}">${l}</button>`).join('')}</div>
    <p class="meta">Après cette date, la note part dans les archives (Bibliothèque). Elle n’est pas supprimée.</p>
    <div class="row"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Valider</button></div></form>`, c => {
    $$('[data-p]', c).forEach(b => (b.onclick = () => { $('input', c).value = from(PRESETS[+b.dataset.p][1]); }));
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => {
      e.preventDefault();
      const v = e.target.elements.d.value;
      if (!v || v < todayISO()) return toast('Choisis une date à partir d’aujourd’hui.');
      const [y, m, d] = v.split('-').map(Number);
      const until = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
      closeSheet(); setKeep(n, 'arch', until); toast(`Sera archivée après le ${dateFR(until)}.`); after && after();
    };
  });
}

/** Bouton « Conservation » d'une page de note. */
const keepAction = (n, after) => ({ icon: KEEP[keepOf(n)].icon, label: `Conservation : ${keepShort(n) || 'sans limite'}`, fn: () => keepSheet(n, after) });

/** Supprime les notes arrivées à échéance. Renvoie leur nombre. */
function purgeExpired(t = Date.now()) {
  const due = liveNotes().filter(n => Core.isExpired(n, t));
  due.forEach(Core.expireNote);
  if (due.length) save();
  return due.length;
}
const purgedMessage = n => `${n} note${n > 1 ? 's' : ''} arrivée${n > 1 ? 's' : ''} à échéance ${n > 1 ? 'ont été supprimées' : 'a été supprimée'}.`;
