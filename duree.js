/* Durée de conservation d'une note. Par défaut, tout est conservé. Trois choix :
 *   sans limitation de durée · éphémère (supprimée dans 24 heures) · archivage donné (passé une date choisie, elle part dans les archives).
 * Une éphémère arrivée à échéance n'est jamais supprimée d'office : une fenêtre la propose à l'ouverture de l'appli (voir echeances.js). Les archives : voir datees.js. */
'use strict';

const KEEP = {
  never: { icon: '♾️', label: 'Sans limitation de durée', desc: 'La note est conservée' },
  eph:   { icon: '⏳', label: 'Éphémère', desc: 'À supprimer dans 24 heures (avec ton accord)' },
  arch:  { icon: '🗄️', label: 'Archivage donné', desc: 'Après la date que tu choisis, elle part dans les archives (Bibliothèque)' },
};
const keepOf = n => (n && n.until && KEEP[n.keep] ? n.keep : 'never');
/** Liseré coloré à gauche d'une ligne (aucun pour une note conservée sans limite). */
const keepClass = n => (keepOf(n) === 'never' ? '' : 'kc k-' + keepOf(n));

/** Temps restant d'une note éphémère : « 23 h », « moins d’1 h ». */
function hoursLeft(n) {
  const h = Math.ceil((n.until - Date.now()) / 36e5);
  return h <= 1 ? 'moins d’1 h' : h < 24 ? `${h} h` : `${Math.floor(h / 24)} j${h % 24 ? ` ${h % 24} h` : ''}`;   // chaque tranche de 24 h compte un jour
}
const isEph = n => keepOf(n) === 'eph';
const hoursShort = n => hoursLeft(n).replace('moins d’', '<').replace(/ h/g, 'h');
/** Sablier clignotant : repère d'un document éphémère (son nom est en rouge, voir styles.css « .eph »). */
const ephGlass = '<span class="eph-glass" role="img" aria-label="Éphémère" title="Éphémère">⏳</span>';
/** Résumé court ('' pour une note sans limite). */
const keepShort = n => ({ never: '', eph: keepOf(n) === 'eph' ? `éphémère · ${hoursLeft(n)}` : '', arch: keepOf(n) === 'arch' ? (Date.now() < n.until ? `jusqu’au ${dateFR(n.until)}` : 'archivée') : '' }[keepOf(n)]);
/** Phrase affichée dans la note ('' pour une note sans limite). */
const keepSentence = n => (keepOf(n) === 'eph' ? `Éphémère : échéance dans ${hoursLeft(n)}.`
  : keepOf(n) === 'arch' ? (Date.now() < n.until ? `Sera archivée dans la Bibliothèque après le ${dateFR(n.until)}.` : `Archivée depuis le ${dateFR(n.until)} : elle se trouve dans la Bibliothèque.`) : '');

/** k : 'never' | 'eph' | 'arch' ; until : instant (ms) de suppression (eph : 24 h par défaut) ou d'archivage (arch). */
function setKeep(n, k, until) {
  if (k === 'never') { delete n.keep; delete n.until; }
  else { n.keep = k; n.until = k === 'eph' ? until || Date.now() + Core.EPH_MS : until; }
  if (k === 'eph') n.fav = false;   // un document éphémère ne peut pas être favori
  touch(n); save();
}

/** Bouton « +24h » d'un document éphémère : sa suppression est repoussée d'un jour. */
function addDay(n) {
  if (!isEph(n)) return;
  n.until += Core.EPH_MS; touch(n); save();
}

/* ---------- Éphémère : « 24h » par défaut ; glissée vers la gauche, la ligne révèle un réglage heure par heure ---------- */
const EPH_MAX_H = 24 * 30;
/** « 5 h », « 1 jour », « 2 jours et 3 h » : chaque tranche de 24 h compte un jour. */
const hoursLabel = h => (h < 24 ? `${h} h` : `${Math.floor(h / 24)} jour${h >= 48 ? 's' : ''}${h % 24 ? ` et ${h % 24} h` : ''}`);
/** Ligne d'un choix de durée ; celle d'une éphémère est glissable (réglage des heures dans la partie qui apparaît à droite). */
function keepRow(k, desc, mark) {
  const front = `<button class="keepopt${k === 'eph' ? ' ko-front' : ''}" data-k="${k}"><span class="ko-ic">${KEEP[k].icon}</span>
    <span class="grow"><strong>${KEEP[k].label}</strong><br><span class="meta">${desc}</span></span>${mark || ''}${k === 'eph' ? '<span class="ko-hint" aria-hidden="true">‹</span>' : ''}</button>`;
  return k !== 'eph' ? front : `<div class="ko-swipe"><div class="ko-back"><div class="ko-val" title="Glisse vers le haut ou le bas : heure par heure"><b>24h</b><small></small></div>
    <div class="ko-arrows"><button type="button" class="ko-up" aria-label="Une heure de plus">▲</button><button type="button" class="ko-dn" aria-label="Une heure de moins">▼</button></div></div>${front}</div>`;
}
/** Branche le réglage : renvoie { hours(), swiped() } (swiped : le toucher venait d'un balayage, pas d'un choix). */
function bindEphSwipe(c) {
  const sw = $('.ko-swipe', c); if (!sw) return { hours: () => 24, swiped: () => false };
  const front = $('.ko-front', sw), val = $('.ko-val', sw), num = $('b', val), cap = $('small', val);
  let h = 24, moved = false;
  const set = v => { h = Math.max(1, Math.min(EPH_MAX_H, v)); num.textContent = h + 'h'; cap.textContent = h < 24 ? '' : hoursLabel(h); };
  set(24);
  const desc = $('.meta', front), text0 = desc.textContent;
  const open = o => { front.style.width = o ? `calc(100% - ${$('.ko-back', sw).offsetWidth}px)` : ''; front.classList.toggle('ko-open', o); desc.textContent = o ? 'Toucher pour valider' : text0; };   // la ligne se rétrécit : le réglage apparaît à droite
  let sx = 0, sy = 0, on = false;
  front.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; on = true; moved = false; });
  front.addEventListener('pointermove', e => {
    if (!on) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.5) { moved = true; on = false; open(dx < 0); }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => front.addEventListener(t, () => { on = false; }));
  // molette : glisser vers le haut (ou défiler vers le bas) = plus d'heures
  let py = 0, acc = 0, drag = false;
  val.addEventListener('pointerdown', e => { drag = true; py = e.clientY; acc = 0; try { val.setPointerCapture(e.pointerId); } catch (x) { /* ignoré */ } });
  val.addEventListener('pointermove', e => {
    if (!drag) return;
    acc += py - e.clientY; py = e.clientY;
    const steps = Math.trunc(acc / 12);
    if (steps) { set(h + steps); acc -= steps * 12; }
  });
  ['pointerup', 'pointercancel'].forEach(t => val.addEventListener(t, () => { drag = false; }));
  val.addEventListener('wheel', e => { e.preventDefault(); set(h + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
  // flèches : un toucher = une heure ; maintenues, elles répètent
  [['.ko-up', 1], ['.ko-dn', -1]].forEach(([sel, d]) => {
    const b = $(sel, sw); let t = 0, rep = 0;
    const stop = () => { clearTimeout(t); clearInterval(rep); };
    b.addEventListener('pointerdown', () => { set(h + d); stop(); t = setTimeout(() => { rep = setInterval(() => set(h + d), 80); }, 400); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, stop));
  });
  return { hours: () => h, swiped: () => { const m = moved; moved = false; return m; } };
}
/** Fin d'une éphémère de h heures. */
const ephUntil = h => Date.now() + h * 36e5;

/** Fenêtre de choix de la durée ; after() est appelé une fois le choix fait. */
function keepSheet(n, after) {
  const cur = keepOf(n);
  openSheet(`<h3>Durée de conservation</h3><div class="btn-list">${Core.KEEPS.map(k => keepRow(k, k === 'arch' && cur === 'arch' ? esc(keepShort(n)) : KEEP[k].desc, k === cur ? '<b>✓</b>' : '')).join('')}</div>`, c => {
    const eph = bindEphSwipe(c);
    $$('[data-k]', c).forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'eph' && eph.swiped()) return;
      if (k === 'arch') return untilSheet(n, after);
      const h = eph.hours();
      closeSheet(); setKeep(n, k, k === 'eph' ? ephUntil(h) : undefined); toast(k === 'eph' ? `Éphémère : échéance dans ${hoursLabel(h)}.` : 'Conservée sans limitation de durée.'); after && after();
    }));
  });
}

/** Durée de conservation de plusieurs documents à la fois (un seul : la fenêtre habituelle). */
function keepManySheet(list, after) {
  if (list.length === 1) return keepSheet(list[0], after);
  openSheet(`<h3>Durée de conservation (${list.length} éléments)</h3><div class="btn-list">${Core.KEEPS.map(k => keepRow(k, KEEP[k].desc)).join('')}</div>`, c => {
    const eph = bindEphSwipe(c);
    $$('[data-k]', c).forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'eph' && eph.swiped()) return;
      if (k === 'arch') { const first = list[0]; return untilSheet(first, () => { list.slice(1).forEach(x => setKeep(x, 'arch', first.until)); after && after(); }); }
      const h = eph.hours();
      closeSheet(); list.forEach(x => setKeep(x, k, k === 'eph' ? ephUntil(h) : undefined)); toast(k === 'eph' ? `Éphémères : échéance dans ${hoursLabel(h)}.` : 'Conservés sans limitation de durée.'); after && after();
    }));
  });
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
