/* Calendrier : calcul des périodes et répartition des évènements par jour. Sans accès à la page (testé par tests/cal.test.js).
 * Les jours sont des textes 'AAAA-MM-JJ' à l'heure de l'appareil ; une période { from, to } les comprend tous les deux. */
'use strict';

const CalCore = (() => {
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = dayOf(s); d.setDate(d.getDate() + n); return iso(d); };

  /** Du lundi au dimanche de la semaine qui contient ce jour. */
  function weekOf(s) {
    const from = addDays(s, -((dayOf(s).getDay() + 6) % 7));
    return { from, to: addDays(from, 6) };
  }
  /** month : 'AAAA-MM'. */
  function monthOf(month) {
    const [y, m] = month.split('-').map(Number);
    return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)) };
  }
  /** Un mois glissant : du jour à la veille du même quantième le mois suivant (14/12 → 13/01). Quantième absent (31/01) : fin de ce mois-là. */
  function monthAhead(s) {
    const d = dayOf(s), same = new Date(d.getFullYear(), d.getMonth() + 1, d.getDate());
    const to = same.getDate() === d.getDate() ? addDays(iso(same), -1) : iso(new Date(d.getFullYear(), d.getMonth() + 2, 0));
    return { from: s, to };
  }
  /** Le même quantième n mois plus tard (ou tôt) ; s’il n’existe pas, le dernier jour de ce mois-là. */
  function addMonths(s, n) {
    const d = dayOf(s), last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0);
    return iso(new Date(last.getFullYear(), last.getMonth(), Math.min(d.getDate(), last.getDate())));
  }
  const daysBetween = (a, b) => Math.round((dayOf(b) - dayOf(a)) / 86400000);
  /** Flèches : n crans avant (n < 0) ou après, au pas de la période affichée (jour, semaine, mois, ou sa propre longueur).
   *  Les périodes « en cours » et « à venir » comptent leurs crans (step) à partir d’aujourd’hui ; les périodes données déplacent leurs dates. */
  function shift(sel, n) {
    switch (sel.mode) {
      case 'date': case 'weekOf': return { ...sel, date: addDays(sel.date, sel.mode === 'date' ? n : 7 * n) };
      case 'monthOf': return { ...sel, month: addMonths(`${sel.month}-01`, n).slice(0, 7) };
      case 'period': { const by = (Math.abs(daysBetween(sel.a, sel.b)) + 1) * n; return { ...sel, a: addDays(sel.a, by), b: addDays(sel.b, by) }; }
      default: return { ...sel, step: (sel.step || 0) + n };
    }
  }
  /** sel : { mode, date, month, a, b, step } → { from, to }. */
  function range(sel, today) {
    const k = sel.step || 0;
    switch (sel.mode) {
      case 'date': return { from: sel.date, to: sel.date };
      case 'period': return sel.a <= sel.b ? { from: sel.a, to: sel.b } : { from: sel.b, to: sel.a };
      case 'week': return weekOf(addDays(today, 7 * k));
      case 'weekOf': return weekOf(sel.date);
      case 'next7': return { from: addDays(today, 7 * k), to: addDays(today, 7 * k + 6) };
      case 'month': return monthOf(addMonths(today, k).slice(0, 7));
      case 'monthOf': return monthOf(sel.month);
      case 'nextMonth': return monthAhead(addMonths(today, k));
      default: return { from: addDays(today, k), to: addDays(today, k) };
    }
  }

  const hm = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  /** Premier et dernier jour d'un évènement de Google (la fin « journée entière » est exclue ; finir à minuit ne compte pas pour le lendemain). */
  function span(ev) {
    if (ev.start.date) { const last = addDays(ev.end.date, -1); return { allDay: true, first: ev.start.date, last: last < ev.start.date ? ev.start.date : last }; }
    const s = new Date(ev.start.dateTime), e = new Date(ev.end.dateTime);
    return { allDay: false, first: iso(s), last: iso(e > s ? new Date(e.getTime() - 1) : s), start: hm(s), end: hm(e) };
  }
  /** Heure à afficher pour cet évènement, ce jour-là. */
  function timeLabel(sp, day) {
    if (sp.allDay || (day > sp.first && day < sp.last)) return 'Journée';
    if (sp.first !== sp.last) return day === sp.first ? `dès ${sp.start}` : `jusqu’à ${sp.end}`;
    return sp.start === sp.end ? sp.start : `${sp.start}–${sp.end}`;
  }
  /** Nouveaux début et fin d’un évènement déplacé, pour Google. Avec une heure : même durée (1 h s’il prenait la journée), ou celle imposée
   *  (minutes). Sans heure : journée(s) entière(s), sur le même nombre de jours. Les champs à null effacent l’ancienne forme. */
  function moved(ev, date, time, timeZone, minutes) {
    const sp = span(ev);
    if (!time) {
      const end = addDays(date, daysBetween(sp.first, sp.last) + 1);
      return { start: { date, dateTime: null, timeZone: null }, end: { date: end, dateTime: null, timeZone: null } };
    }
    const [h, m] = time.split(':').map(Number), s = dayOf(date);
    s.setHours(h, m, 0, 0);
    const ms = minutes ? minutes * 60000 : sp.allDay ? 3600000 : new Date(ev.end.dateTime) - new Date(ev.start.dateTime);
    const at = t => ({ dateTime: t.toISOString(), timeZone, date: null });
    return { start: at(s), end: at(new Date(s.getTime() + ms)) };
  }
  /** Évènements répartis par jour dans la période : [{ day, items: [{ ev, time }] }], sans les jours vides. */
  function byDay(events, { from, to }) {
    const days = new Map();
    for (const ev of events) {
      if (!ev.start || !ev.end) continue;
      const sp = span(ev), end = sp.last < to ? sp.last : to;
      for (let day = sp.first > from ? sp.first : from; day <= end; day = addDays(day, 1)) {
        if (!days.has(day)) days.set(day, []);
        days.get(day).push({ ev, time: timeLabel(sp, day), order: sp.allDay || day > sp.first ? '' : sp.start });
      }
    }
    return [...days.keys()].sort().map(day => ({ day, items: days.get(day).sort((a, b) => a.order.localeCompare(b.order)) }));
  }

  return { iso, dayOf, addDays, addMonths, weekOf, monthOf, monthAhead, shift, range, span, timeLabel, moved, byDay };
})();
if (typeof module !== 'undefined') module.exports = CalCore;
