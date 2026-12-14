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
  /** sel : { mode, date, month, a, b } → { from, to }. */
  function range(sel, today) {
    switch (sel.mode) {
      case 'date': return { from: sel.date, to: sel.date };
      case 'period': return sel.a <= sel.b ? { from: sel.a, to: sel.b } : { from: sel.b, to: sel.a };
      case 'week': return weekOf(today);
      case 'weekOf': return weekOf(sel.date);
      case 'next7': return { from: today, to: addDays(today, 6) };
      case 'month': return monthOf(today.slice(0, 7));
      case 'monthOf': return monthOf(sel.month);
      case 'nextMonth': return monthAhead(today);
      default: return { from: today, to: today };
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

  return { iso, dayOf, addDays, weekOf, monthOf, monthAhead, range, span, timeLabel, byDay };
})();
if (typeof module !== 'undefined') module.exports = CalCore;
