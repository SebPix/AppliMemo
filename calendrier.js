/* Page Calendrier (#/calendrier) : les évènements de l'agenda Google choisi dans les Préférences, ou de plusieurs agendas
 * (option « Affichage par calendrier » : agendas et organisateurs cochés, tout si rien ne l'est). Chaque évènement garde son agenda (amCal) et un repère unique (amKey).
 * Appui d'1 s sur un évènement (ou glissement vers la gauche en liste) : couleur, #, clignotement, date, suppression.
 * Tout est écrit dans Google Agenda : la couleur est la sienne (colorId) ; les # et le clignotement, des propriétés privées (amTags, amBlink).
 * Périodes : voir cal-core.js. Vues : bouton « Affichage » (affichage.js, clé « calendrier »).
 * Rien n'est enregistré : seule la période affichée est gardée en mémoire, le temps que l'appli reste ouverte. */
'use strict';

const CAL_MODES = [['today', 'Jour en cours'], ['date', 'Une date donnée'], ['period', 'Une période donnée'], ['week', 'La semaine en cours'],
  ['weekOf', 'Une semaine donnée'], ['next7', 'La semaine à venir'], ['month', 'Le mois en cours'], ['monthOf', 'Un mois donné'], ['nextMonth', 'Le mois à venir']];
const CAL_MOVED = { today: 'Jour', week: 'Semaine', next7: '7 jours', month: 'Mois', nextMonth: 'Mois glissant' };   // nom après avoir défilé
/* les onze couleurs d'évènement de Google Agenda : [colorId, nom, teinte] */
const CAL_COLORS = [['11', 'Tomate', '#d50000'], ['4', 'Flamant', '#e67c73'], ['6', 'Mandarine', '#f4511e'], ['5', 'Banane', '#f6bf26'], ['2', 'Sauge', '#33b679'],
  ['10', 'Basilic', '#0b8043'], ['7', 'Paon', '#039be5'], ['9', 'Myrtille', '#3f51b5'], ['1', 'Lavande', '#7986cb'], ['3', 'Raisin', '#8e24aa'], ['8', 'Graphite', '#616161']];
const CAL_PICKS = ['date', 'period', 'weekOf', 'monthOf'];   // choix qui ouvrent un petit calendrier (icône devant eux)
let calSel = { mode: 'today' };   // période demandée (date, month, a, b selon le mode ; step : défilement)
let calData = null;               // { key, events, more, at } : ce qui a été lu chez Google
let calFail = null;               // { key, msg } : dernière lecture en échec (pas de nouvel essai sans « Actualiser »)
let calBusy = '';                 // clé de la période en cours de lecture
let calLinking = false;           // connexion à Google en cours (le bouton reste utilisable : la fenêtre peut avoir été bloquée)
let calSeq = 0;                   // une lecture dépassée par une plus récente est ignorée
let calShown = [];                // évènements à l'écran, pour retrouver celui qu'on touche
let calCals = null;               // agendas du compte, lus une fois par ouverture ; null : pas lus (seul l'agenda des Préférences est affiché)

const calRange = () => CalCore.range(calSel, todayISO());
const calKey = ({ from, to }) => `${Gcal.calId()}|${prefs.gList ? 'liste:' + (prefs.calShow || []).join() + '/' + (prefs.calWho || []).join() : ''}|${from}|${to}`;
/** Depuis le Menu : la journée en cours, relue chez Google. */
function calReset() { calSel = { mode: 'today' }; calData = null; calFail = null; calCals = null; }

/* ---------- Lecture ---------- */
const calError = e => (e instanceof TypeError ? 'Google Agenda est injoignable : vérifie la connexion internet.' : e.message);
/** Est-ce l'agenda des Préférences (celui où partent les dates de notes) ? */
const calIsTarget = id => id === Gcal.calId() || (Gcal.calId() === 'primary' && !!(calCals || []).find(c => c.id === id && c.primary));
/** Les agendas à lire : tous ceux du compte (le tri se fait ensuite, voir calFilter) ; sans accès à leur liste, celui des Préférences seul. */
async function calTargets(fresh) {
  if (!Gcal.listReady()) return [{ id: Gcal.calId() }];
  if (!calCals || fresh) calCals = (await Gcal.listCalendars()).filter(c => c.access !== 'freeBusyReader');   // « occupé / libre » seulement : illisible
  return calCals.slice().sort((a, b) => calIsTarget(b.id) - calIsTarget(a.id));   // le sien d'abord : en cas de doublon, c'est lui qu'on garde
}
/** Ce qui est coché : un évènement est montré s'il est dans un agenda coché, ou si son organisateur l'est (un agenda coché compte aussi
 *  comme organisateur : une invitation venue de lui se trouve dans son propre agenda). Rien de coché : tout. */
function calFilter() {
  const cals = new Set((calCals || []).filter(c => (prefs.calShow || []).includes(c.id)).map(c => c.id)), who = new Set(prefs.calWho || []);
  if (!Gcal.listReady() || (!cals.size && !who.size)) return () => true;
  cals.forEach(id => who.add(id.toLowerCase()));
  return (ev, cal) => cals.has(cal) || who.has((calOrganizer(ev) || {}).key);
}
const calTag = (ev, cal) => Object.assign(ev, { amCal: cal, amKey: `${cal}|${ev.id}` });
/** Lit les évènements de ces agendas. Un agenda illisible n'empêche pas les autres (son nom est signalé). */
async function calRead(cals, params, keep = () => true) {
  const got = await Promise.allSettled(cals.map(c => Gcal.listEvents(params, c.id)));
  const bad = got.find(r => r.status === 'rejected' && r.reason.auth) || (got.every(r => r.status === 'rejected') && got[0]);
  if (bad) throw bad.reason;
  const events = [], seen = new Set(), lost = [];
  let more = false;
  got.forEach((r, i) => {
    if (r.status === 'rejected') return lost.push(cals[i].name);
    more = more || r.value.more;
    for (const ev of r.value.items) {   // une invitation présente dans deux agendas n'est montrée qu'une fois
      const mark = `${ev.iCalUID || ev.id}|${(ev.start || {}).dateTime || (ev.start || {}).date}`;
      if (keep(ev, cals[i].id) && !seen.has(mark)) { seen.add(mark); events.push(calTag(ev, cals[i].id)); }
    }
  });
  return { events, more, lost };
}
async function calLoad(fresh) {
  if (!Gcal.connected()) return calPaint();
  const range = calRange(), key = calKey(range), seq = ++calSeq;
  calBusy = key; calFail = null; calPaint();
  try {
    const cals = await calTargets(fresh);
    const read = await calRead(cals, { timeMin: CalCore.dayOf(range.from).toISOString(), timeMax: CalCore.dayOf(CalCore.addDays(range.to, 1)).toISOString(), orderBy: 'startTime' }, calFilter());
    if (seq !== calSeq) return;
    calData = { key, ...read, at: Date.now() };
  } catch (e) {
    if (seq !== calSeq) return;
    calFail = { key, msg: calError(e) };
  }
  calBusy = ''; calPaint();
}
/** Affiche la période demandée ; la lit chez Google si elle ne l'a pas encore été. */
function calShow() {
  const key = calKey(calRange());
  if (Gcal.connected() && calBusy !== key && (!calData || calData.key !== key) && (!calFail || calFail.key !== key)) return calLoad();
  calPaint();
}
/** À appeler dans un clic (fenêtre Google). Les dates de notes en attente partent d'abord, comme depuis les Préférences.
 *  quiet : connexion automatique ; si elle échoue, le bouton « Se connecter » reste là, sans message. */
function calConnect(quiet) {
  calLinking = true;
  Gcal.connect().then(() => Gcal.syncAll()).then(() => { calLinking = false; return calLoad(); })
    .catch(e => { calLinking = false; calPaint(); if (!quiet) toast(e.message); });
  calPaint();
}
/** Toucher « Calendrier » au Menu : se connecte tout seul (voir Gcal.autoReady). */
function calAutoConnect() { if (Gcal.autoReady() && !Gcal.connected() && navigator.onLine) calConnect(true); }

/* ---------- Affichage ---------- */
const calFmt = (day, opts) => CalCore.dayOf(day).toLocaleDateString('fr-FR', opts);
const calLong = day => calFmt(day, { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) === todayISO().slice(0, 4) ? {} : { year: 'numeric' }) });
function calRangeText({ from, to }) {
  if (from === to) return calFmt(from, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const full = { day: 'numeric', month: 'short', year: 'numeric' };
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
const calPrivate = ev => (ev.extendedProperties && ev.extendedProperties.private) || {};
/** Note d'AppliMémo à l'origine de l'évènement, si elle existe encore ici. */
function calNote(ev) {
  const key = calPrivate(ev).applimemo || '';
  return key.startsWith('n:') ? noteById(key.slice(2)) : null;
}
/** La même, seulement si l'évènement est bien celui que la note envoie (pas une copie faite dans Google) : sa date le suit. */
const calOwnNote = ev => { const n = calNote(ev); return n && ev.id === Gcal.evId('n:' + n.id) ? n : null; };
const calBlinks = ev => calPrivate(ev).amBlink === '1';
/** Teinte à l'écran : celle choisie ; à défaut, un évènement qui clignote est rouge (« Tomate »), le temps qu'il clignote. */
const calHex = id => (CAL_COLORS.find(c => c[0] === id) || [])[2] || '';
const calColor = ev => calHex(ev.colorId || (calBlinks(ev) ? '11' : ''));
/** Organisateur d'un évènement : l'adresse sert de repère, le nom est celui que donne Google. */
function calOrganizer(ev) {
  const o = ev.organizer || {}, mail = o.email || '', key = (mail || o.displayName || '').toLowerCase();
  return key ? { key, mail, name: o.displayName || (o.self ? 'Moi' : mail) } : null;
}
const calOwnTags = ev => (calPrivate(ev).amTags || '').split(' ').filter(Boolean);
/** Les # donnés ici, et ceux déjà écrits dans le titre ou la description. */
const calTags = ev => Core.extractTags([calTitle(ev), calText(ev.description), ...calOwnTags(ev).map(t => '#' + t)].join('\n'));
const calTagsHTML = ev => calTags(ev).map(t => `<span class="chip cal-tag">#${esc(t.label)}</span>`).join('');
/** Classes et couleur d'un évènement à l'écran. */
function calLook(ev) {
  const color = calColor(ev), who = calOrganizer(ev), edge = who ? calHex((prefs.calOrg || {})[who.key]) : '';   // fond : l'évènement ; contour : son organisateur
  return { cls: `${color ? 'colored' : ''} ${edge ? 'org' : ''} ${calBlinks(ev) ? 'blink' : ''}`,
    style: color || edge ? `style="${color ? `--ec:${color};--et:${color}33;` : ''}${edge ? `--oc:${edge}` : ''}"` : '' };
}
const calInfo = id => (calCals || []).find(c => c.id === id);
function calBody(ev) {
  const from = !calIsTarget(ev.amCal) && calInfo(ev.amCal);
  const sp = CalCore.span(ev), desc = calText(ev.description), n = calNote(ev), tags = calTagsHTML(ev), web = /^https:\/\//.test(ev.htmlLink || '') ? ev.htmlLink : '';
  return `${sp.first !== sp.last ? `<div class="meta">Du ${esc(calLong(sp.first))}${sp.allDay ? '' : ` à ${sp.start}`} au ${esc(calLong(sp.last))}${sp.allDay ? '' : ` à ${sp.end}`}</div>` : ''}
    ${from ? `<div class="meta">🗓 ${esc(from.name)}</div>` : ''}${ev.location ? `<div>📍 ${esc(ev.location)}</div>` : ''}${desc ? `<div class="cal-desc">${esc(desc)}</div>` : ''}${tags ? `<div class="cal-tags">${tags}</div>` : ''}
    <div class="cal-links">${n ? `<a class="btn" href="#/note/${n.id}">📝 Ouvrir la note</a>` : ''}${web ? `<a class="btn" href="${esc(web)}" target="_blank" rel="noopener">Ouvrir dans Google Agenda</a>` : ''}</div>`;
}
/** Une ligne dépliable (vues Liste et Évènements entiers) ou une tuile. Les deux dans un .rsw : appui d'1 s, et glissement pour les lignes. */
function calItem({ ev, day, time }, i, view) {
  const { cls, style } = calLook(ev);
  if (!COLS[view]) return `<div class="rsw" data-ev="${esc(ev.amKey)}"><details class="cal-ev ${cls}" ${style} ${view === 'full' ? 'open' : ''}><summary><time>${esc(time)}</time><b>${esc(calTitle(ev))}</b>${calTags(ev).length ? `<small>${calTags(ev).map(t => '#' + esc(t.label)).join(' ')}</small>` : ''}</summary><div class="cal-body">${calBody(ev)}</div></details></div>`;
  const desc = view === 'lg' ? calText(ev.description) : '', tags = view !== 'sm' && calTags(ev).map(t => '#' + t.label).join(' ');
  return `<div class="rsw noswipe" data-ev="${esc(ev.amKey)}"><button type="button" class="cal-tile ${cls}" ${style} data-i="${i}"><time>${view === 'lg' ? `${esc(calFmt(day, { weekday: 'short', day: 'numeric', month: 'short' }))} · ` : ''}${esc(time)}</time><b>${esc(calTitle(ev))}</b>
    ${view !== 'sm' && ev.location ? `<span class="meta">📍 ${esc(ev.location)}</span>` : ''}${desc ? `<span class="meta cal-excerpt">${esc(desc)}</span>` : ''}${tags ? `<span class="meta">${esc(tags)}</span>` : ''}</button></div>`;
}
function calListHTML(range, key) {
  const connected = Gcal.connected(), data = calData && calData.key === key ? calData : null, fail = calFail && calFail.key === key ? calFail : null;
  let out = '';
  if (!connected) out += `<div class="card"><p class="meta">${data ? 'La connexion à Google a expiré : reconnecte-toi pour actualiser.' : 'Connecte-toi à Google pour afficher les évènements de ton agenda (la connexion dure environ 1 h).'}</p>
    <div class="btn-list"><button type="button" class="btn-gold" data-connect>${calLinking ? 'Connexion en cours…' : 'Se connecter à Google'}</button></div></div>`;
  if (fail) out += `<div class="card">⚠ ${esc(fail.msg)}</div>`;
  if (!data) return out + (connected && !fail ? '<div class="empty">Chargement…</div>' : '');
  const view = viewOf('calendrier'), days = CalCore.byDay(data.events, range), today = todayISO();
  calShown = [];
  out += days.map(({ day, items }) => {
    const html = items.map(it => { calShown.push({ ...it, day }); return calItem(calShown[calShown.length - 1], calShown.length - 1, view); }).join('');
    return `<h2 class="cal-day ${day === today ? 'today' : ''}">${esc(calLong(day))}${day === today ? ' · aujourd’hui' : ''}</h2>${COLS[view] ? `<div class="tiles cols-${COLS[view]}">${html}</div>` : html}`;
  }).join('') || '<div class="empty">Aucun évènement sur cette période.</div>';
  if (data.lost.length) out += `<div class="card">⚠ Agenda non lu : ${esc(data.lost.join(', '))}</div>`;
  if (data.more) out += '<div class="card">⚠ Trop d’évènements : seuls les 2 500 premiers sont affichés. Choisis une période plus courte.</div>';
  return out + `<div class="empty small">${calBusy === key ? 'Actualisation…' : `À jour à ${new Date(data.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`}</div>`;
}
/** Sous le titre : une pastille par agenda ou organisateur coché, à la couleur de l'organisateur ; sans couleur donnée, à celle de l'agenda dans Google. */
function calDotsHTML() {
  const known = new Map(calWhoCache().map(o => [o.key, o.name]));
  const shown = [...(calCals || []).filter(c => (prefs.calShow || []).includes(c.id)).map(c => ({ key: c.id.toLowerCase(), name: c.name, color: c.color })),
    ...(prefs.gList ? prefs.calWho || [] : []).map(key => ({ key, name: known.get(key) || key, color: '' }))];
  if (!shown.length) return '';
  return `<div class="cal-shown" role="img" aria-label="Affichés : ${esc(shown.map(o => o.name).join(', '))}">${shown.map(o => {
    const col = calHex((prefs.calOrg || {})[o.key]) || o.color;
    return `<i class="cal-dot" title="${esc(o.name)}" ${col ? `style="background:${col}"` : ''}></i>`;
  }).join('')}</div>`;
}
function calPaint() {
  const list = $('#cal-list'); if (!list) return;   // une autre page est affichée
  const range = calRange(), key = calKey(range), label = (calSel.step && CAL_MOVED[calSel.mode]) || CAL_MODES.find(m => m[0] === calSel.mode)[1];
  const when = calRangeText(range), title = $('#view-title');
  title.textContent = when; title.setAttribute('aria-label', `${when} : options du calendrier`);
  $('#cal-bar').innerHTML = `${calDotsHTML()}<button type="button" class="cal-mode" aria-label="Choisir la période"><strong>${label}&nbsp;▾</strong></button>
    <div class="cal-steps"><button type="button" class="cal-arrow" data-step="-1" aria-label="Période précédente" title="Période précédente">‹</button><button type="button" class="cal-today">Aujourd’hui</button><button type="button" class="cal-arrow" data-step="1" aria-label="Période suivante" title="Période suivante">›</button></div>
    <button type="button" class="cal-refresh" aria-label="Actualiser" title="Actualiser" ${calBusy === key ? 'disabled' : ''}>⟳</button>`;
  list.innerHTML = calListHTML(range, key);
}
function calDetail({ ev, day, time }) {
  openSheet(`<h3>${esc(calTitle(ev))}</h3><p class="meta">${esc(calLong(day))} · ${esc(time)}</p><div class="cal-body">${calBody(ev)}</div>
    <div class="btn-list" style="margin-top:12px"><button type="button" class="btn-gold" data-no>Fermer</button></div>`, c => { $('[data-no]', c).onclick = closeSheet; });
}

/* ---------- Modifier un évènement ---------- */
const calFind = key => calData && calData.events.find(e => e.amKey === key);
const CAL_WRITERS = ['owner', 'writer', 'writerWithoutPrivateAccess'];
const calWritable = c => !c || !c.access || CAL_WRITERS.includes(c.access);
/** À appeler dans un clic : se reconnecte au besoin, puis écrit dans Google Agenda. */
function calWrite(job) {
  return (Gcal.connected() ? Promise.resolve() : Gcal.connect()).then(job).catch(e => toast(calError(e)));
}
/** Écrit les changements et redessine avec la réponse de Google. */
async function calPatch(ev, body) {
  const next = calTag(await Gcal.patchEvent(ev.id, body, ev.amCal), ev.amCal);
  if (calData) calData.events = calData.events.map(x => (x.amKey === next.amKey ? next : x));
  calPaint();
}
const calSetPrivate = (ev, props) => calPatch(ev, { extendedProperties: { private: props } });

const CAL_ACTS = ev => (!calWritable(calInfo(ev.amCal)) ? [] : [['color', '🎨', 'Couleur'], ['tag', '#️⃣', 'Raccourcis (#)'], ['blink', calBlinks(ev) ? '⏹' : '✨', calBlinks(ev) ? 'Ne plus clignoter' : 'Faire clignoter'],
  ['date', '📆', 'Changer la date'], ['del', '🗑', 'Supprimer']]);
/** Sous la ligne glissée (voir rowswipe.js). */
const calRowActs = key => { const ev = calFind(key), acts = ev ? CAL_ACTS(ev) : []; return acts.length ? acts : null; };
/** Appui d'1 s sur un évènement. */
function calMenu(id) {
  const ev = calFind(id); if (!ev) return;
  const cal = calInfo(ev.amCal);
  if (!calWritable(cal)) return toast(`Consultation seule : tu n’as pas le droit de modifier « ${cal.name} ».`);
  const notes = [ev.recurringEventId && 'Évènement répété : seule cette date est modifiée.', cal && cal.access !== 'owner' && `Agenda partagé « ${cal.name} » : tout changement est visible des autres.`].filter(Boolean);
  openSheet(`<h3>${esc(calTitle(ev))}</h3>${notes.map(t => `<p class="meta">${esc(t)}</p>`).join('')}<div class="btn-list">${CAL_ACTS(ev).map(([a, ic, label]) =>
    `<button type="button" class="keepopt" data-a="${a}" ${a === 'del' ? 'style="color:var(--red)"' : ''}><span class="ko-ic">${ic}</span><span class="grow"><strong>${label}</strong></span></button>`).join('')}</div>`, c =>
    $$('[data-a]', c).forEach(b => (b.onclick = () => { closeSheet(); calAction(b.dataset.a, id); })));
}
function calAction(a, id) {
  const ev = calFind(id); if (!ev) return;
  if (a === 'color') calColorSheet(ev);
  else if (a === 'tag') calTagSheet(ev);
  else if (a === 'blink') calWrite(() => calSetPrivate(ev, { amBlink: calBlinks(ev) ? null : '1' }));
  else if (a === 'date') calDateSheet(ev);
  else if (a === 'del') calDelete(ev);
}
function calColorSheet(ev) {
  openSheet(`<h3>🎨 Couleur</h3><p class="meta">${esc(calTitle(ev))} — visible aussi dans Google Agenda.</p>
    <div class="swatches">${[['', 'Sans couleur (celle de l’agenda)', ''], ...CAL_COLORS].map(([v, name, col]) => `<button type="button" class="swatch ${v === (ev.colorId || '') ? 'on' : ''}" data-v="${v}" style="background:${col || 'transparent'}" aria-label="${name}" title="${name}">${v ? '' : '∅'}</button>`).join('')}</div>
    <div class="btn-list" style="margin-top:12px"><button type="button" data-no>Annuler</button></div>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $$('[data-v]', c).forEach(b => (b.onclick = () => { closeSheet(); calWrite(() => calPatch(ev, { colorId: b.dataset.v || null })); }));
  });
}
/** Les # de l'évènement : on en coche, décoche ou écrit. */
function calTagSheet(ev) {
  const chosen = new Map(calOwnTags(ev).map(t => [Core.tagKey(t), t]));
  const known = new Map([...allTags(buildIndex()), ...(calData ? calData.events.flatMap(calTags) : [])].map(t => [t.key, t.label]));
  chosen.forEach((label, key) => known.set(key, label));
  openSheet(`<h3>#️⃣ Raccourcis</h3><p class="meta">${esc(calTitle(ev))}</p>
    ${known.size ? `<div class="aj-tags tgpick">${[...known].map(([key, label]) => `<button type="button" class="tgchip ${chosen.has(key) ? 'on' : ''}" data-k="${key}">#${esc(label)}</button>`).join('')}</div>` : '<p class="meta">Aucun # pour l’instant : crée le premier ci-dessous.</p>'}
    <label>Nouveau # (plusieurs possibles, séparés par un espace)<input id="tg-new" autocomplete="off" autocapitalize="off" placeholder="#idée #voyage"></label>
    <div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Enregistrer</button></div>`, c => {
    $$('[data-k]', c).forEach(b => (b.onclick = () => { const k = b.dataset.k; if (chosen.has(k)) chosen.delete(k); else chosen.set(k, known.get(k)); b.classList.toggle('on', chosen.has(k)); }));
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      $('#tg-new', c).value.split(/\s+/).map(w => w.replace(/^#+/, '')).filter(w => /^\p{L}[\p{L}\p{N}_-]{0,39}$/u.test(w)).forEach(w => chosen.set(Core.tagKey(w), w));
      closeSheet(); calWrite(() => calSetPrivate(ev, { amTags: [...chosen.values()].join(' ') || null }));
    };
  });
}
function calDateSheet(ev) {
  const sp = CalCore.span(ev), n = calOwnNote(ev);
  openSheet(`<h3>📆 Changer la date</h3><p class="meta">${esc(calTitle(ev))}${ev.recurringEventId ? ' — évènement répété : seule cette date est déplacée.' : ''}${n ? ' La date de la note suit.' : ''}</p>
    <form class="form"><label>Nouvelle date<input type="date" name="d" value="${sp.first}" required></label>
      <label>Heure de début (vide : toute la journée)<input type="time" name="t" value="${sp.allDay ? '' : sp.start}"></label>
      <div class="row"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Déplacer</button></div></form>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => {
      e.preventDefault();
      const d = e.target.elements.d.value, t = e.target.elements.t.value;
      const zone = ev.start.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      closeSheet();
      calWrite(async () => {
        await calPatch(ev, CalCore.moved(ev, d, t, zone, n ? 60 : 0));
        if (n) { n.cal = d; if (t) n.calTime = t; else delete n.calTime; touch(n); save(); }   // sinon la note remettrait l'ancienne date
        toast(`Déplacé au ${calLong(d)} ✓`);
      });
    };
  });
}
function calDelete(ev) {
  const n = calOwnNote(ev);
  confirmSheet(`Supprimer « ${calTitle(ev)} » de Google Agenda ?${n ? ' La note est gardée, sans sa date.' : ''}`, 'Supprimer', () => calWrite(async () => {
    await Gcal.deleteEvent(ev.id, ev.amCal);
    if (n) { delete n.cal; delete n.calTime; touch(n); save(); }
    if (calData) calData.events = calData.events.filter(x => x.amKey !== ev.amKey);
    calPaint(); toast('Supprimé de Google Agenda ✓');
  }));
}
/** Fenêtre « Affichage » : plus aucun évènement ne clignote, quelle que soit sa date. */
function calStopBlink() {
  calWrite(async () => {
    await calTargets();   // lit la liste des agendas s'il le faut
    const cals = (Gcal.listReady() ? calCals : [{ id: Gcal.calId() }]).filter(calWritable);   // tous, cochés ou non
    const { events: items } = await calRead(cals, { privateExtendedProperty: 'amBlink=1' });
    if (!items.length) return toast('Aucun évènement clignotant.');
    const set = async v => { for (const e of items) await calSetPrivate(e, { amBlink: v }); };
    await set(null);
    toast(items.length > 1 ? `${items.length} évènements ne clignotent plus` : '1 évènement ne clignote plus', 'Annuler', () => calWrite(() => set('1')));
  });
}
VIEW_EXTRA.calendrier = { label: '⏹ Stopper les évènements clignotants', fn: calStopBlink };

/* ---------- Options de la page (toucher le titre) ---------- */
function calOptions() {
  openSheet(`<h3>Options du calendrier</h3><div class="btn-list">
    <button type="button" class="keepopt" data-org><span class="ko-ic">🖍</span><span class="grow"><strong>Couleur d’un organisateur</strong></span></button>
    <button type="button" class="keepopt" data-cals><span class="ko-ic">🗓</span><span class="grow"><strong>Affichage par calendrier</strong></span></button>
    <button type="button" data-no>Fermer</button></div>`, c => {
    $('[data-org]', c).onclick = calOrganizers;
    $('[data-cals]', c).onclick = calCalendars;
    $('[data-no]', c).onclick = closeSheet;
  });
}
/** Les organisateurs des évènements de la période affichée, chacun avec sa couleur. */
function calOrganizers() {
  const range = calRange();
  if (!calData || calData.key !== calKey(range)) { closeSheet(); return toast('Affiche d’abord les évènements (connexion à Google).'); }
  const seen = new Map(), counted = new Set();
  CalCore.byDay(calData.events, range).forEach(d => d.items.forEach(({ ev }) => {
    const who = !counted.has(ev.amKey) && calOrganizer(ev); counted.add(ev.amKey);
    if (who) seen.set(who.key, { ...who, count: ((seen.get(who.key) || {}).count || 0) + 1 });
  }));
  const list = [...seen.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  openSheet(`<h3>🖍 Couleur d’un organisateur</h3><p class="meta">Organisateurs de la période affichée. La couleur entoure leurs évènements.</p>
    <div class="btn-list">${list.map((o, i) => { const col = calHex((prefs.calOrg || {})[o.key]); return `<button type="button" class="keepopt cal-org" data-i="${i}"><i class="cal-dot" ${col ? `style="background:${col};border-color:${col}"` : ''}></i>
      <span class="grow"><strong>${esc(o.name)}</strong>${o.mail && o.mail !== o.name ? `<span class="meta">${esc(o.mail)}</span>` : ''}</span><span class="meta">${o.count}</span></button>`; }).join('') || '<p class="empty small">Aucun évènement sur cette période.</p>'}
    <button type="button" data-no>Fermer</button></div>`, c => {
    $$('[data-i]', c).forEach(b => (b.onclick = () => calOrganizerColor(list[+b.dataset.i])));
    $('[data-no]', c).onclick = closeSheet;
  });
}
function calOrganizerColor(who) {
  const cur = (prefs.calOrg || {})[who.key] || '';
  openSheet(`<h3>🖍 ${esc(who.name)}</h3><p class="meta">Contour de tous ses évènements. La couleur de fond de chaque évènement reste à part.</p>
    <div class="swatches">${[['', 'Sans contour', ''], ...CAL_COLORS].map(([v, name, col]) => `<button type="button" class="swatch ${v === cur ? 'on' : ''}" data-v="${v}" style="background:${col || 'transparent'}" aria-label="${name}" title="${name}">${v ? '' : '∅'}</button>`).join('')}</div>
    <div class="btn-list" style="margin-top:12px"><button type="button" data-no>Retour</button></div>`, c => {
    $('[data-no]', c).onclick = calOrganizers;
    $$('[data-v]', c).forEach(b => (b.onclick = () => {
      prefs.calOrg = { ...prefs.calOrg, [who.key]: b.dataset.v };   // '' : retirée (gardée ainsi pour que les autres appareils la retirent aussi)
      savePrefs(); calPaint(); calOrganizers();
    }));
  });
}

/** Affichage par calendrier : à appeler dans un clic (Google peut demander l'autorisation de lire la liste des agendas). */
function calCalendars() {
  const ask = Gcal.listReady() ? Promise.resolve() : Gcal.connect(false, true).then(() => { Gcal.syncAll(); });
  openSheet('<h3>🗓 Affichage par calendrier</h3><p class="meta">Chargement de tes agendas…</p>');
  ask.then(async () => {
    if (!Gcal.listReady()) throw new Error('Autorisation refusée : coche l’accès à la liste de tes agendas.');
    await calTargets(true); calCalendarsSheet();
  }).catch(e => { closeSheet(); toast(calError(e)); });
}
/* Organisateurs : ceux de tous les évènements, toutes années confondues. Seul le champ « organisateur » est demandé à Google ; le résultat
 * est gardé sur l'appareil pour que la liste s'ouvre tout de suite, puis relu à chaque ouverture. */
const CAL_WHO_KEY = 'applimemo2.calwho';
const calAccount = () => ((calCals || []).find(c => c.primary) || {}).id || '';
function calWhoCache() {
  try { const o = JSON.parse(localStorage.getItem(CAL_WHO_KEY)); return o && (!calCals || o.account === calAccount()) && Array.isArray(o.list) ? o.list : []; } catch (e) { return []; }
}
async function calScanWho() {
  const got = await Promise.allSettled(calCals.map(c => Gcal.listEvents({ singleEvents: 'false', maxResults: '2500', fields: 'items(organizer),nextPageToken' }, c.id, 40)));
  if (got.every(r => r.status === 'rejected')) throw got[0].reason;
  const seen = new Map();
  got.forEach(r => r.status === 'fulfilled' && r.value.items.forEach(ev => {
    const who = calOrganizer(ev);
    if (who) seen.set(who.key, { ...who, count: ((seen.get(who.key) || {}).count || 0) + 1 });
  }));
  const list = [...seen.values()];
  try { localStorage.setItem(CAL_WHO_KEY, JSON.stringify({ account: calAccount(), list })); } catch (e) { /* ignoré */ }
  return list;
}
function calCalendarsSheet() {
  if ($('#sheet').hidden || !$('#cal-list')) return;   // fenêtre refermée pendant le chargement
  const chosen = new Set(prefs.calShow || []), who = new Set(prefs.calWho || []), ids = new Set(calCals.map(c => c.id.toLowerCase()));
  const list = calCals.slice().sort((a, b) => calIsTarget(b.id) - calIsTarget(a.id) || a.name.localeCompare(b.name, 'fr'));
  const dot = col => `<i class="cal-dot" ${col ? `style="background:${col};border-color:${col}"` : ''}></i>`;
  const card = openSheet(`<h3>🗓 Affichage par calendrier</h3><p class="meta">Coche ce que tu veux voir : des agendas, des organisateurs, ou les deux. Rien de coché : tout est affiché.</p>
    <h4 class="cal-head">Agendas</h4>
    <div class="btn-list">${list.map((o, i) => `<label class="cal-pick"><input type="checkbox" data-i="${i}" ${chosen.has(o.id) ? 'checked' : ''}>${dot(o.color)}
      <span class="grow"><strong>${esc(o.name)}</strong><span class="meta">${[calIsTarget(o.id) && 'agenda des Préférences', !calWritable(o) && 'consultation seule'].filter(Boolean).join(' · ')}</span></span></label>`).join('')}</div>
    <h4 class="cal-head">Organisateurs</h4>
    <input type="search" class="cal-find" placeholder="Chercher un organisateur" autocomplete="off">
    <div class="btn-list cal-who"></div><p class="meta cal-scan" role="status">Recherche dans tous tes évènements…</p>
    <div class="row sheet-foot"><button type="button" class="grow" data-none>Tout décocher</button><button type="button" class="grow btn-gold" data-ok>Afficher</button></div>`);
  const box = $('.cal-who', card), find = $('.cal-find', card), note = $('.cal-scan', card);
  const sieve = () => { const q = norm(find.value); $$('.cal-pick', box).forEach(l => { l.hidden = !!q && !norm(l.textContent).includes(q); }); };
  /** Les agendas, déjà listés au-dessus, ne sont pas répétés ; un organisateur coché reste listé même s'il n'est plus trouvé. */
  const draw = found => {
    const all = new Map(found.filter(o => !ids.has(o.key)).map(o => [o.key, o]));
    who.forEach(key => { if (!all.has(key) && !ids.has(key)) all.set(key, { key, name: key, mail: '', count: 0 }); });
    box.innerHTML = [...all.values()].sort((a, b) => a.name.localeCompare(b.name, 'fr')).map(o => `<label class="cal-pick"><input type="checkbox" data-who="${esc(o.key)}" ${who.has(o.key) ? 'checked' : ''}>${dot(calHex((prefs.calOrg || {})[o.key]))}
      <span class="grow"><strong>${esc(o.name)}</strong><span class="meta">${esc(o.mail !== o.name ? o.mail : '')}</span></span></label>`).join('');
    find.hidden = all.size < 8;
    sieve();
    return all.size;
  };
  const cached = calWhoCache();
  draw(cached);
  find.oninput = sieve;
  box.onchange = e => { const k = e.target.dataset.who; if (e.target.checked) who.add(k); else who.delete(k); };
  calScanWho().then(found => { if (card.isConnected) note.textContent = draw(found) ? '' : 'Aucun autre organisateur que tes agendas.'; })
    .catch(e => { if (card.isConnected) note.textContent = '⚠ Recherche impossible : ' + calError(e); });
  $('[data-none]', card).onclick = () => { who.clear(); $$('input[type=checkbox]', card).forEach(b => (b.checked = false)); };
  $('[data-ok]', card).onclick = () => {
    prefs.calShow = $$('[data-i]', card).filter(b => b.checked).map(b => list[+b.dataset.i].id);
    prefs.calWho = [...who];
    savePrefs(); closeSheet(); calData = null; calFail = null; calShow();
  };
}

/* ---------- Choix de la période ---------- */
function calPick(sel) { calSel = sel; closeSheet(); calData = null; calFail = null; calShow(); }
function calModeSheet() {
  openSheet(`<h3>Afficher</h3><div class="btn-list">${CAL_MODES.map(([m, label]) => `<button type="button" data-m="${m}" class="cal-opt ${m === calSel.mode ? 'btn-gold' : ''}">${CAL_PICKS.includes(m) ? CAL_ICON : ''}${label}</button>`).join('')}</div>`, c => {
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
  if (e.target.closest('.cal-today')) return calPick({ mode: 'today' });
  const arrow = e.target.closest('[data-step]');
  if (arrow) return calPick(CalCore.shift(calSel, +arrow.dataset.step));
  if (e.target.closest('.cal-refresh')) return Gcal.connected() ? calLoad(true) : calConnect();
});
$('#app').addEventListener('click', e => {
  if (!e.target.closest('#cal-list')) return;
  if (e.target.closest('[data-connect]')) return calConnect();
  const t = e.target.closest('.cal-tile');
  if (t) calDetail(calShown[+t.dataset.i]);
});
// l'appli restée ouverte : au retour au premier plan, « aujourd'hui » a pu changer
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#cal-list')) calShow(); });
