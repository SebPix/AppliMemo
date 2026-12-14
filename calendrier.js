/* Page Calendrier (#/calendrier) : les évènements de l'agenda Google choisi dans les Préférences, en consultation seule.
 * Périodes : voir cal-core.js. Vues : bouton « Affichage » (affichage.js, clé « calendrier »).
 * Rien n'est enregistré : seule la période affichée est gardée en mémoire, le temps que l'appli reste ouverte. */
'use strict';

const CAL_MODES = [['today', 'Jour en cours'], ['date', 'Une date donnée'], ['period', 'Une période donnée'], ['week', 'La semaine en cours'],
  ['weekOf', 'Une semaine donnée'], ['next7', 'La semaine à venir'], ['month', 'Le mois en cours'], ['monthOf', 'Un mois donné'], ['nextMonth', 'Le mois à venir']];
let calSel = { mode: 'today' };   // période demandée (date, month, a, b selon le mode)
let calData = null;               // { key, events, more, at } : ce qui a été lu chez Google
let calFail = null;               // { key, msg } : dernière lecture en échec (pas de nouvel essai sans « Actualiser »)
let calBusy = '';                 // clé de la période en cours de lecture
let calSeq = 0;                   // une lecture dépassée par une plus récente est ignorée
let calShown = [];                // évènements à l'écran, pour retrouver celui qu'on touche

const calRange = () => CalCore.range(calSel, todayISO());
const calKey = ({ from, to }) => `${Gcal.calId()}|${from}|${to}`;
/** Depuis le Menu : la journée en cours, relue chez Google. */
function calReset() { calSel = { mode: 'today' }; calData = null; calFail = null; }

/* ---------- Lecture ---------- */
async function calLoad() {
  if (!Gcal.connected()) return calPaint();
  const range = calRange(), key = calKey(range), seq = ++calSeq;
  calBusy = key; calFail = null; calPaint();
  try {
    const { items, more } = await Gcal.listEvents(CalCore.dayOf(range.from).toISOString(), CalCore.dayOf(CalCore.addDays(range.to, 1)).toISOString());
    if (seq !== calSeq) return;
    calData = { key, events: items, more, at: Date.now() };
  } catch (e) {
    if (seq !== calSeq) return;
    calFail = { key, msg: e instanceof TypeError ? 'Google Agenda est injoignable : vérifie la connexion internet.' : e.message };
  }
  calBusy = ''; calPaint();
}
/** Affiche la période demandée ; la lit chez Google si elle ne l'a pas encore été. */
function calShow() {
  const key = calKey(calRange());
  if (Gcal.connected() && calBusy !== key && (!calData || calData.key !== key) && (!calFail || calFail.key !== key)) return calLoad();
  calPaint();
}
/** À appeler dans un clic (fenêtre Google). Les dates de notes en attente partent d'abord, comme depuis les Préférences. */
function calConnect() {
  Gcal.connect().then(() => Gcal.syncAll()).then(calLoad).catch(e => toast(e.message));
}

/* ---------- Affichage ---------- */
const calFmt = (day, opts) => CalCore.dayOf(day).toLocaleDateString('fr-FR', opts);
const calLong = day => calFmt(day, { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) === todayISO().slice(0, 4) ? {} : { year: 'numeric' }) });
function calRangeText({ from, to }) {
  if (from === to) return calFmt(from, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const full = { day: 'numeric', month: 'long', year: 'numeric' };
  if (from.slice(0, 7) === to.slice(0, 7)) return `${+from.slice(8)} – ${calFmt(to, full)}`;
  return `${calFmt(from, from.slice(0, 4) === to.slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })} – ${calFmt(to, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}
/** Description en texte seul : Google l'envoie parfois en HTML. Le lien ajouté par AppliMémo est retiré (il a son bouton). */
function calText(raw) {
  let s = String(raw || '');
  if (/<\/?(a|br|p|div|span|b|i|u|strong|em|ul|ol|li|h[1-6]|html|body|font|table)\b[^>]*>/i.test(s))
    s = new DOMParser().parseFromString(s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n'), 'text/html').body.textContent;   // DOMParser : rien n'est exécuté ni chargé
  return s.replace(/↗ Ouvrir dans AppliMémo : \S+/g, '').replace(/\n{3,}/g, '\n\n').trim();
}
const calTitle = ev => ev.summary || '(sans titre)';
/** Note d'AppliMémo à l'origine de l'évènement, si elle existe encore ici. */
function calNote(ev) {
  const key = (ev.extendedProperties && ev.extendedProperties.private || {}).applimemo || '';
  return key.startsWith('n:') ? noteById(key.slice(2)) : null;
}
function calBody(ev) {
  const sp = CalCore.span(ev), desc = calText(ev.description), n = calNote(ev), web = /^https:\/\//.test(ev.htmlLink || '') ? ev.htmlLink : '';
  return `${sp.first !== sp.last ? `<div class="meta">Du ${esc(calLong(sp.first))}${sp.allDay ? '' : ` à ${sp.start}`} au ${esc(calLong(sp.last))}${sp.allDay ? '' : ` à ${sp.end}`}</div>` : ''}
    ${ev.location ? `<div>📍 ${esc(ev.location)}</div>` : ''}${desc ? `<div class="cal-desc">${esc(desc)}</div>` : ''}
    <div class="cal-links">${n ? `<a class="btn" href="#/note/${n.id}">📝 Ouvrir la note</a>` : ''}${web ? `<a class="btn" href="${esc(web)}" target="_blank" rel="noopener">Ouvrir dans Google Agenda</a>` : ''}</div>`;
}
/** Une ligne dépliable (vues Liste et Évènements entiers) ou une tuile. */
function calItem({ ev, day, time }, i, view) {
  if (!COLS[view]) return `<details class="cal-ev" ${view === 'full' ? 'open' : ''}><summary><time>${esc(time)}</time><b>${esc(calTitle(ev))}</b></summary><div class="cal-body">${calBody(ev)}</div></details>`;
  const desc = view === 'lg' ? calText(ev.description) : '';
  return `<button type="button" class="cal-tile" data-ev="${i}"><time>${view === 'lg' ? `${esc(calFmt(day, { weekday: 'short', day: 'numeric', month: 'short' }))} · ` : ''}${esc(time)}</time><b>${esc(calTitle(ev))}</b>
    ${view !== 'sm' && ev.location ? `<span class="meta">📍 ${esc(ev.location)}</span>` : ''}${desc ? `<span class="meta cal-excerpt">${esc(desc)}</span>` : ''}</button>`;
}
function calListHTML(range, key) {
  const connected = Gcal.connected(), data = calData && calData.key === key ? calData : null, fail = calFail && calFail.key === key ? calFail : null;
  let out = '';
  if (!connected) out += `<div class="card"><p class="meta">${data ? 'La connexion à Google a expiré : reconnecte-toi pour actualiser.' : 'Connecte-toi à Google pour afficher les évènements de ton agenda (la connexion dure environ 1 h).'}</p>
    <div class="btn-list"><button type="button" class="btn-gold" data-connect>Se connecter à Google</button></div></div>`;
  if (fail) out += `<div class="card">⚠ ${esc(fail.msg)}</div>`;
  if (!data) return out + (connected && !fail ? '<div class="empty">Chargement…</div>' : '');
  const view = viewOf('calendrier'), days = CalCore.byDay(data.events, range), today = todayISO();
  calShown = [];
  out += days.map(({ day, items }) => {
    const html = items.map(it => { calShown.push({ ...it, day }); return calItem(calShown[calShown.length - 1], calShown.length - 1, view); }).join('');
    return `<h2 class="cal-day ${day === today ? 'today' : ''}">${esc(calLong(day))}${day === today ? ' · aujourd’hui' : ''}</h2>${COLS[view] ? `<div class="tiles cols-${COLS[view]}">${html}</div>` : html}`;
  }).join('') || '<div class="empty">Aucun évènement sur cette période.</div>';
  if (data.more) out += '<div class="card">⚠ Trop d’évènements : seuls les 2 500 premiers sont affichés. Choisis une période plus courte.</div>';
  return out + `<div class="empty small">${calBusy === key ? 'Actualisation…' : `À jour à ${new Date(data.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}</div>`;
}
function calPaint() {
  const list = $('#cal-list'); if (!list) return;   // une autre page est affichée
  const range = calRange(), key = calKey(range), label = CAL_MODES.find(m => m[0] === calSel.mode)[1];
  $('#cal-bar').innerHTML = `<button type="button" class="cal-mode" aria-label="Choisir la période"><strong>${label} ▾</strong><span>${esc(calRangeText(range))}</span></button>
    <button type="button" class="cal-refresh" ${calBusy === key ? 'disabled' : ''}>⟳ Actualiser</button>`;
  list.innerHTML = calListHTML(range, key);
}
function calDetail({ ev, day, time }) {
  openSheet(`<h3>${esc(calTitle(ev))}</h3><p class="meta">${esc(calLong(day))} · ${esc(time)}</p><div class="cal-body">${calBody(ev)}</div>
    <div class="btn-list" style="margin-top:12px"><button type="button" class="btn-gold" data-no>Fermer</button></div>`, c => { $('[data-no]', c).onclick = closeSheet; });
}

/* ---------- Choix de la période ---------- */
function calPick(sel) { calSel = sel; closeSheet(); calData = null; calLoad(); }
function calModeSheet() {
  openSheet(`<h3>Afficher</h3><div class="btn-list">${CAL_MODES.map(([m, label]) => `<button type="button" data-m="${m}" class="${m === calSel.mode ? 'btn-gold' : ''}">${label}</button>`).join('')}</div>`, c => {
    $$('[data-m]', c).forEach(b => (b.onclick = () => {
      const m = b.dataset.m;
      if (m === 'date' || m === 'weekOf' || m === 'period') return calDayPicker(m);
      if (m === 'monthOf') return calMonthPicker();
      calPick({ mode: m });
    }));
  });
}
/** Petit calendrier : une date, une semaine (toucher l'un de ses jours) ou une période (début puis fin). */
function calDayPicker(mode) {
  const chosen = calSel.mode === mode;
  let month = ((chosen && (calSel.a || calSel.date)) || todayISO()).slice(0, 7), start = '';
  const card = openSheet('');
  const marked = () => {
    if (start) return { from: start, to: start };
    return chosen ? CalCore.range(calSel, todayISO()) : null;
  };
  const draw = () => {
    const [y, m] = month.split('-').map(Number), first = CalCore.weekOf(`${month}-01`).from, sel = marked(), today = todayISO();
    const days = Array.from({ length: 42 }, (_, i) => CalCore.addDays(first, i));
    card.innerHTML = `<h3>${CAL_MODES.find(x => x[0] === mode)[1]}</h3>
      <p class="meta">${mode === 'date' ? 'Touche la date.' : mode === 'weekOf' ? 'Touche un jour : sa semaine, du lundi au dimanche, s’affiche.' : start ? `Début : ${esc(calLong(start))}. Touche la date de fin.` : 'Touche la date de début, puis la date de fin.'}</p>
      <div class="cal-nav"><button type="button" data-move="-1" aria-label="Mois précédent">‹</button><strong>${MOIS[m - 1]} ${y}</strong><button type="button" data-move="1" aria-label="Mois suivant">›</button></div>
      <div class="cal-grid">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map(d => `<span>${d}</span>`).join('')}${days.map(d =>
        `<button type="button" data-day="${d}" aria-label="${esc(calLong(d))}" class="${d.slice(0, 7) === month ? '' : 'other'} ${d === today ? 'today' : ''} ${sel && d >= sel.from && d <= sel.to ? 'on' : ''}">${+d.slice(8)}</button>`).join('')}</div>
      <div class="btn-list" style="margin-top:10px"><button type="button" data-no>Annuler</button></div>`;
  };
  card.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.no !== undefined) return closeSheet();
    if (b.dataset.move) { const [y, m] = month.split('-').map(Number); month = CalCore.iso(new Date(y, m - 1 + +b.dataset.move, 1)).slice(0, 7); return draw(); }
    const d = b.dataset.day;
    if (mode !== 'period') return calPick({ mode, date: d });
    if (!start) { start = d; return draw(); }
    calPick(start <= d ? { mode, a: start, b: d } : { mode, a: d, b: start });
  };
  draw();
}
function calMonthPicker() {
  const cur = calSel.mode === 'monthOf' ? calSel.month : todayISO().slice(0, 7);
  let year = +cur.slice(0, 4);
  const card = openSheet('');
  const draw = () => {
    card.innerHTML = `<h3>Un mois donné</h3><div class="cal-nav"><button type="button" data-move="-1" aria-label="Année précédente">‹</button><strong>${year}</strong><button type="button" data-move="1" aria-label="Année suivante">›</button></div>
      <div class="cal-months">${MOIS.map((n, i) => `<button type="button" data-month="${year}-${pad(i + 1)}" class="${cur === `${year}-${pad(i + 1)}` ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="btn-list" style="margin-top:10px"><button type="button" data-no>Annuler</button></div>`;
  };
  card.onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.no !== undefined) return closeSheet();
    if (b.dataset.move) { year += +b.dataset.move; return draw(); }
    calPick({ mode: 'monthOf', month: b.dataset.month });
  };
  draw();
}

/* ---------- La page ---------- */
VIEWS.calendrier = app => {
  if (!prefs.gOnce && !Gcal.connected()) { calData = null; calFail = null; }   // déconnecté dans les Préférences : rien ne reste affiché
  Gcal.preload();   // pour que la fenêtre de connexion s'ouvre dès le premier toucher
  app.innerHTML = '<div id="cal-list"></div>';
  $('#cal-bar').hidden = false;
  calShow();
};
$('#cal-bar').addEventListener('click', e => {
  if (e.target.closest('.cal-mode')) return calModeSheet();
  if (e.target.closest('.cal-refresh')) return Gcal.connected() ? calLoad() : calConnect();
});
$('#app').addEventListener('click', e => {
  if (!e.target.closest('#cal-list')) return;
  if (e.target.closest('[data-connect]')) return calConnect();
  const t = e.target.closest('[data-ev]');
  if (t) calDetail(calShown[+t.dataset.ev]);
});
// l'appli restée ouverte : au retour au premier plan, « aujourd'hui » a pu changer
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#cal-list')) calShow(); });
