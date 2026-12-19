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
const EPH_MAX_H = 24 * 366;   // un an
/** « 5 h », « 1 jour », « 2 jours et 3 h » : chaque tranche de 24 h compte un jour. */
const hoursLabel = h => (h < 24 ? `${h} h` : `${Math.floor(h / 24)} jour${h >= 48 ? 's' : ''}${h % 24 ? ` et ${h % 24} h` : ''}`);
/** Ligne d'un choix de durée ; celle d'une éphémère est glissable (réglage des heures dans la partie qui apparaît à droite). */
function keepRow(k, desc, mark) {
  const front = `<button class="keepopt${k === 'eph' ? ' ko-front' : ''}" data-k="${k}"><span class="ko-ic">${KEEP[k].icon}</span>
    <span class="grow"><strong>${KEEP[k].label}</strong><br><span class="meta">${desc}</span></span>${mark || ''}${k === 'eph' ? '<span class="ko-hint" aria-hidden="true">‹</span>' : ''}</button>`;
  return k !== 'eph' ? front : `<div class="ko-swipe"><div class="ko-back"><button type="button" class="ko-calbtn" aria-label="Choisir une date" title="Choisir une date">📅</button>
    <div class="ko-val" title="Touche pour saisir les heures, ou glisse vers le haut ou le bas"><b>24h</b><input class="ko-in" type="number" inputmode="numeric" min="1" max="${EPH_MAX_H}" hidden aria-label="Durée en heures"><small></small></div>
    <div class="ko-arrows"><button type="button" class="ko-up" aria-label="Une heure de plus">▲</button><button type="button" class="ko-dn" aria-label="Une heure de moins">▼</button></div></div>${front}</div><div class="ko-cal" hidden></div>`;
}
/** Branche le réglage : renvoie { hours(), swiped() } (swiped : le toucher venait d'un balayage, pas d'un choix). */
function bindEphSwipe(c) {
  const sw = $('.ko-swipe', c); if (!sw) return { hours: () => 24, swiped: () => false };
  const front = $('.ko-front', sw), val = $('.ko-val', sw), num = $('b', val), inp = $('.ko-in', val), cap = $('small', val), cal = $('.ko-cal', c);
  let h = 24, moved = false;
  const hh = d => String(d).padStart(2, '0');
  const set = v => {
    h = Math.max(1, Math.min(EPH_MAX_H, Math.round(v) || 24)); num.textContent = h + 'h';
    const end = new Date(ephUntil(h));
    cap.innerHTML = (h < 24 ? '' : `${hoursLabel(h)}<br>`) + `jusqu’au ${hh(end.getDate())}/${hh(end.getMonth() + 1)} ${hh(end.getHours())}:${hh(end.getMinutes())}`;
  };
  set(24);
  const desc = $('.meta', front), text0 = desc.textContent;
  const open = o => { front.style.width = o ? `calc(100% - ${$('.ko-back', sw).offsetWidth}px)` : ''; front.classList.toggle('ko-open', o); desc.textContent = o ? 'Toucher pour valider' : text0; if (!o) cal.hidden = true; };   // la ligne se rétrécit : le réglage apparaît à droite
  let sx = 0, sy = 0, on = false;
  front.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; on = true; moved = false; });
  front.addEventListener('pointermove', e => {
    if (!on) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy) * 1.5) { moved = true; on = false; open(dx < 0); }
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => front.addEventListener(t, () => { on = false; }));
  // molette : glisser vers le haut (ou défiler vers le bas) = plus d'heures ; un simple toucher = saisir les heures au clavier
  let py = 0, acc = 0, drag = false, travel = 0;
  const edit = () => { num.hidden = true; inp.hidden = false; inp.value = h; setTimeout(() => { inp.focus(); inp.select(); }, 0); };
  const done = () => { if (inp.hidden) return; const v = parseInt(inp.value, 10); inp.hidden = true; num.hidden = false; if (v > 0) set(v); };
  inp.addEventListener('blur', done);
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
  val.addEventListener('pointerdown', e => { if (e.target === inp) return; drag = true; travel = 0; py = e.clientY; acc = 0; try { val.setPointerCapture(e.pointerId); } catch (x) { /* ignoré */ } });
  val.addEventListener('pointermove', e => {
    if (!drag) return;
    travel += Math.abs(py - e.clientY); acc += py - e.clientY; py = e.clientY;
    const steps = Math.trunc(acc / 12);
    if (steps) { set(h + steps); acc -= steps * 12; }
  });
  val.addEventListener('pointerup', () => { if (drag && travel < 6) edit(); drag = false; });
  val.addEventListener('pointercancel', () => { drag = false; });
  val.addEventListener('wheel', e => { e.preventDefault(); set(h + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
  // flèches : un toucher = une heure ; maintenues, elles répètent
  [['.ko-up', 1], ['.ko-dn', -1]].forEach(([sel, d]) => {
    const b = $(sel, sw); let t = 0, rep = 0;
    const stop = () => { clearTimeout(t); clearInterval(rep); };
    b.addEventListener('pointerdown', () => { set(h + d); stop(); t = setTimeout(() => { rep = setInterval(() => set(h + d), 80); }, 400); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => b.addEventListener(ev, stop));
  });
  // calendrier : le jour choisi, à l'heure de la saisie, donne le nombre d'heures de la roue
  $('.ko-calbtn', sw).addEventListener('click', () => {
    if (!cal.hidden) { cal.hidden = true; return; }
    const now = new Date(); let y = now.getFullYear(), m = now.getMonth();
    const draw = () => {
      const lead = (new Date(y, m, 1).getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate(), t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
      let cells = '<span></span>'.repeat(lead);
      for (let d = 1; d <= days; d++) {
        const past = new Date(y, m, d).getTime() <= t0;   // au moins demain : la durée est d'une heure minimum
        const isToday = y === now.getFullYear() && m === now.getMonth() && d === now.getDate();
        cells += `<button type="button" data-d="${d}"${past ? ' disabled' : ''}${isToday ? ' class="today"' : ''}>${d}</button>`;
      }
      cal.innerHTML = `<div class="aj-cal-head"><button type="button" data-mv="-1" aria-label="Mois précédent">‹</button><b>${MOIS[m]} ${y}</b><button type="button" data-mv="1" aria-label="Mois suivant">›</button></div>
        <div class="aj-cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<i>${d}</i>`).join('')}${cells}</div>`;
    };
    cal.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.mv) { m += +b.dataset.mv; if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(); return; }
      if (!b.dataset.d) return;
      const target = new Date(y, m, +b.dataset.d, now.getHours(), now.getMinutes());
      set((target - Date.now()) / 36e5); cal.hidden = true;
    };
    draw(); cal.hidden = false;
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
