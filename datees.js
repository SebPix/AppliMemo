/* Notes datées (jour, semaine, mois, saison, année), « Note calendrier » et archives. Périodes : voir periodes.js.
 * Une seule note par période. Chacune a son texte et reprend, en bas de page, les notes plus courtes de sa période et ses notes rapides.
 * Archivée = gardée, mais montrée seulement dans la Bibliothèque, la Note calendrier et les notes qui la reprennent. */
'use strict';

const PER_META = {
  day:    { icon: '☀️', one: 'Jour', many: 'Jours' },
  week:   { icon: '🗓️', one: 'Semaine', many: 'Semaines' },
  month:  { icon: '🌙', one: 'Mois', many: 'Mois' },
  season: { icon: '🍂', one: 'Saison', many: 'Saisons' },
  year:   { icon: '🌍', one: 'Année', many: 'Années' },
};
const SEASON_ICONS = ['🌱', '🌻', '🍂', '❄️'];
const perIcon = (per, on) => (per === 'season' && on ? SEASON_ICONS[+on.slice(6) - 1] : PER_META[per].icon);
const CALNOTE_ICON = '📚';

/* ---------- Genre d'une note ---------- */
/** Née comme note rapide : elle figure dans les notes datées de son jour tant qu'elle existe, même si sa conservation a été changée. */
const isQuick = n => n.type === 'divers' && !n.per && (!!n.quick || isEph(n));
/** Son jour. Une note éphémère d'avant cette version ne le porte pas : il est lu dans son identifiant, qui commence par l'instant de création. */
function quickDay(n) {
  if (n.quick) return n.quick;
  const t = parseInt(n.id.slice(0, -3), 36);
  return isoOf(new Date(t > 15e11 && t < Date.now() + 864e5 ? t : n.updatedAt));
}
/** Rubrique dans la page Notes : 'quick' (tant qu'elle est éphémère) · 'dated' · 'note'. */
const noteKind = n => (n.per ? 'dated' : isQuick(n) && isEph(n) ? 'quick' : 'note');
/** Une éphémère n'est jamais archivée. Sinon : sa date d'archivage est passée, ou sa période est terminée. */
function isArchived(n, t = Date.now()) {
  if (isEph(n)) return false;
  if (keepOf(n) === 'arch' && t >= n.until) return true;
  return !!n.per && Periodes.range(n.per, n.on).to < isoOf(new Date(t));
}
/** Les notes des pages courantes (Notes, Mémos, Accès rapide, Classeurs) : sans les archives. */
const activeNotes = () => liveNotes().filter(n => !isArchived(n));

/* ---------- Ouvrir ou créer ---------- */
const datedNote = (per, on) => liveNotes().find(n => n.per === per && n.on === on);
/** La note de cette période : celle qui existe, sinon une nouvelle (enregistrée à son premier contenu, comme toute note). */
function openDated(per, on) {
  closeSheet();
  const found = datedNote(per, on);
  if (found) return nav('#/note/' + found.id);
  const pre = presetBinder(), n = draftNote('divers', Periodes.label(per, on), pre ? [pre] : []);
  Object.assign(n, { per, on });
  nav('#/note/' + n.id);
}
/** « Note datée » : la date (aujourd'hui par défaut), puis le genre de période ; calendar : avec l'accès à la Note calendrier. */
function datedSheet({ date = todayISO(), calendar = true } = {}) {
  const rows = day => Periodes.KINDS.map(per => {
    const on = Periodes.keyOf(per, day), n = datedNote(per, on);
    return `<button type="button" class="keepopt" data-per="${per}"><span class="ko-ic">${perIcon(per, on)}</span>
      <span class="grow"><strong>${PER_META[per].one}</strong><br><span class="meta">${esc(Periodes.label(per, on))}</span></span><span class="meta dt-state">${n ? 'ouvrir' : 'créer'}</span></button>`;
  }).join('');
  openSheet(`<h3>Note datée</h3><label class="dt-date">Pour le<input type="date" value="${date}"></label>
    <div class="btn-list" data-rows>${rows(date)}</div>
    ${calendar ? `<div class="btn-list dt-cal"><button type="button" class="keepopt" data-calnote><span class="ko-ic">${CALNOTE_ICON}</span><span class="grow"><strong>Note calendrier</strong><br><span class="meta">Toutes les notes datées, à filtrer par date</span></span></button></div>` : ''}`, c => {
    const input = $('input', c), day = () => (/^\d{4}-\d{2}-\d{2}$/.test(input.value) ? input.value : date);
    input.onchange = input.oninput = () => { $('[data-rows]', c).innerHTML = rows(day()); };
    c.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.per) openDated(b.dataset.per, Periodes.keyOf(b.dataset.per, day()));
      else if (b.dataset.calnote !== undefined) { closeSheet(); nav('#/calnote'); }
    });
  });
}

/* ---------- Une note reprise : une ligne qui se déroule sur son contenu ---------- */
const rcOpen = new Set();   // ce qui est déroulé, gardé d'un affichage à l'autre
function rcItem(n) {
  const body = n.lock ? '<p class="meta">🔒 Document protégé : ouvre la note pour le lire.</p>'
    : written(n.data.text, n.data.html) ? Rich.view(n.data.html, n.data.text) : '<p class="meta">Pas de texte.</p>';
  const badge = isArchived(n) ? 'archivée' : isEph(n) ? hoursLeft(n) : '';
  return `<details class="rc-item ${isEph(n) ? 'eph' : ''}" data-rc="${n.id}" ${rcOpen.has(n.id) ? 'open' : ''}>
    <summary><span class="rc-ic">${isEph(n) ? ephGlass : noteIcon(n)}</span><span class="grow nm">${titleHTML(noteTitle(n))}</span>${badge ? `<span class="meta">${esc(badge)}</span>` : ''}${lockBadge(n)}</summary>
    <div class="rc-body">${body}<a class="rc-open" href="#/note/${n.id}">Ouvrir la note ›</a></div></details>`;
}
$('#app').addEventListener('toggle', e => {
  const d = e.target.closest && e.target.closest('details[data-rc]');
  if (d) d.open ? rcOpen.add(d.dataset.rc) : rcOpen.delete(d.dataset.rc);
}, true);
const firstDay = n => (n.per ? Periodes.range(n.per, n.on).from : quickDay(n));
const byTime = (a, b) => firstDay(a).localeCompare(firstDay(b)) || (a.id < b.id ? -1 : 1);

/** Menu déroulant au bas d'une note datée : les notes plus courtes de sa période, par genre, puis ses notes rapides. */
function recapHTML(n) {
  const span = Periodes.range(n.per, n.on), all = liveNotes();
  const shorter = Periodes.KINDS.slice(0, Periodes.KINDS.indexOf(n.per)).reverse();
  const groups = [...shorter.map(per => [PER_META[per].many, all.filter(x => x.per === per && Periodes.includes(n.per, n.on, per, x.on))]),
    ['Notes rapides', all.filter(x => isQuick(x) && Periodes.overlap(span, { from: quickDay(x), to: quickDay(x) }))]].filter(g => g[1].length);
  const count = groups.reduce((s, g) => s + g[1].length, 0);
  return `<details class="rc" data-rc="recap:${n.id}" ${rcOpen.has('recap:' + n.id) ? 'open' : ''}>
    <summary><span class="grow">📚 Notes incluses</span><span class="meta">${count}</span></summary>
    <div class="rc-list">${groups.map(([title, list]) => `<div class="h2">${title} (${list.length})</div>${list.sort(byTime).map(rcItem).join('')}`).join('')
      || `<p class="empty small">${n.per === 'day' ? 'Aucune note rapide ce jour-là.' : 'Aucune note plus courte sur cette période pour l’instant.'}</p>`}</div></details>`;
}

/* ---------- Note calendrier (#/calnote) : toutes les notes datées et les notes rapides, filtrées par genre et par date ---------- */
const calnote = { kind: '', sel: null, asc: false };   // sel : { from, to } ou null (toutes les dates)
const CALNOTE_KINDS = [['', 'Tout'], ...Periodes.KINDS.map(k => [k, PER_META[k].many]), ['quick', 'Rapides']];
const dayFR = s => s.split('-').reverse().join('/');
function calnotePicker(period) {
  let month = ((calnote.sel && calnote.sel.from) || todayISO()).slice(0, 7), start = '';
  const card = openSheet('');
  const draw = () => {
    const [y, m] = month.split('-').map(Number), first = CalCore.weekOf(`${month}-01`).from, today = todayISO();
    const sel = start ? { from: start, to: start } : calnote.sel;
    const days = Array.from({ length: 42 }, (_, i) => CalCore.addDays(first, i));
    card.innerHTML = `<h3>${period ? 'Une période' : 'Une date'}</h3>
      <p class="meta">${!period ? 'Touche la date : les notes qui la couvrent s’affichent.' : start ? `Début : ${dayFR(start)}. Touche la date de fin.` : 'Touche la date de début, puis la date de fin.'}</p>
      <div class="cal-nav"><button type="button" data-move="-12" aria-label="Année précédente">«</button><button type="button" data-move="-1" aria-label="Mois précédent">‹</button><strong>${MOIS[m - 1]} ${y}</strong><button type="button" data-move="1" aria-label="Mois suivant">›</button><button type="button" data-move="12" aria-label="Année suivante">»</button></div>
      <div class="cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('')}${days.map(d =>
        `<button type="button" data-day="${d}" aria-label="${dayFR(d)}" class="${d.slice(0, 7) === month ? '' : 'other'} ${d === today ? 'today' : ''} ${sel && d >= sel.from && d <= sel.to ? 'on' : ''}">${+d.slice(8)}</button>`).join('')}</div>
      <div class="btn-list" style="margin-top:10px"><button type="button" data-no>Annuler</button></div>`;
  };
  const pick = (from, to) => { calnote.sel = { from, to }; closeSheet(); render(); };
  card.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.no !== undefined) return closeSheet();
    if (b.dataset.move) { const [y, m] = month.split('-').map(Number); month = CalCore.iso(new Date(y, m - 1 + +b.dataset.move, 1)).slice(0, 7); return draw(); }
    const d = b.dataset.day;
    if (!period) return pick(d, d);
    if (!start) { start = d; return draw(); }
    if (start <= d) pick(start, d); else pick(d, start);
  };
  draw();
}
VIEWS.calnote = app => {
  const s = calnote.sel;
  const items = liveNotes().filter(n => (n.per || isQuick(n))
    && (!calnote.kind || (calnote.kind === 'quick' ? isQuick(n) : n.per === calnote.kind))
    && (!s || Periodes.overlap(s, n.per ? Periodes.range(n.per, n.on) : { from: quickDay(n), to: quickDay(n) })))
    .sort((a, b) => (calnote.asc ? byTime(a, b) : byTime(b, a)));
  const years = new Map();
  items.forEach(n => { const y = firstDay(n).slice(0, 4); if (!years.has(y)) years.set(y, []); years.get(y).push(n); });
  app.innerHTML = `<button type="button" class="btn-gold new-memo" id="cn-new">＋ Nouvelle note datée</button>
    <div class="kind-row" role="group" aria-label="Filtrer par genre">${CALNOTE_KINDS.map(([k, label]) => `<button type="button" data-kind="${k}" class="${k === calnote.kind ? 'on' : ''}" aria-pressed="${k === calnote.kind}">${label}</button>`).join('')}</div>
    <div class="cn-when"><button type="button" data-when="date" class="${s && s.from === s.to ? 'on' : ''}">📅 Une date</button><button type="button" data-when="period" class="${s && s.from !== s.to ? 'on' : ''}">↔️ Une période</button><button type="button" data-when="sort">${calnote.asc ? '↑ Plus anciennes' : '↓ Plus récentes'}</button></div>
    ${s ? `<button type="button" class="cn-sel" data-when="all">${s.from === s.to ? esc(Periodes.label('day', s.from)) : `Du ${dayFR(s.from)} au ${dayFR(s.to)}`} <b aria-label="Retirer">✕</b></button>` : ''}
    ${[...years].map(([y, list]) => `<div class="h2">${y}</div>${list.map(rcItem).join('')}`).join('')
      || `<p class="empty">${s || calnote.kind ? 'Aucune note ne correspond à ces filtres.' : 'Aucune note datée pour l’instant.'}</p>`}`;
  $('#cn-new', app).onclick = () => datedSheet({ date: s ? s.from : todayISO(), calendar: false });
  $$('[data-kind]', app).forEach(b => (b.onclick = () => { calnote.kind = b.dataset.kind; render(); }));
  $$('[data-when]', app).forEach(b => (b.onclick = () => {
    const k = b.dataset.when;
    if (k === 'date' || k === 'period') return calnotePicker(k === 'period');
    if (k === 'sort') calnote.asc = !calnote.asc; else calnote.sel = null;
    render();
  }));
};
