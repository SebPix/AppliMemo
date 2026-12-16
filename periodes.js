/* Notes datées : calcul des périodes (jour, semaine, mois, saison, année). Sans accès à la page (testé par tests/periodes.test.js).
 * Une période = per ('day' …) + on, sa clé : jour 'AAAA-MM-JJ' · semaine : son lundi 'AAAA-MM-JJ' · mois 'AAAA-MM' ·
 * saison 'AAAA-S1' … 'AAAA-S4' (printemps, été, automne, hiver ; AAAA = l'année où elle commence) · année 'AAAA'. */
'use strict';

const Periodes = (() => {
  const Cal = typeof module !== 'undefined' && module.exports ? require('./cal-core.js') : CalCore;
  const { dayOf, addDays, weekOf, monthOf } = Cal;
  const KINDS = ['day', 'week', 'month', 'season', 'year'];   // de la plus courte à la plus longue
  const pad = n => String(n).padStart(2, '0');

  /* ---------- Saisons astronomiques (équinoxes et solstices, Meeus, « Astronomical Algorithms », ch. 27) ---------- */
  const MEAN = [[2451623.80984, 365242.37404, .05169, -.00411, -.00057], [2451716.56767, 365241.62603, .00325, .00888, -.0003],
    [2451810.21715, 365242.01767, -.11575, .00337, .00078], [2451900.05952, 365242.74049, -.06223, -.00823, .00032]];
  const TERMS = [[485, 324.96, 1934.136], [203, 337.23, 32964.467], [199, 342.08, 20.186], [182, 27.85, 445267.112], [156, 73.14, 45036.886], [136, 171.52, 22518.443],
    [77, 222.54, 65928.934], [74, 296.72, 3034.906], [70, 243.58, 9037.513], [58, 119.81, 33718.147], [52, 297.17, 150.678], [50, 21.02, 2281.226],
    [45, 247.54, 29929.562], [44, 325.15, 31555.956], [29, 60.93, 4443.417], [18, 155.12, 67555.328], [17, 288.79, 4562.452], [16, 198.04, 62894.029],
    [14, 199.76, 31436.921], [12, 95.39, 14577.848], [12, 287.11, 31931.756], [12, 320.81, 34777.259], [9, 227.73, 1222.114], [8, 15.45, 16859.074]];
  const cos = deg => Math.cos(deg * Math.PI / 180);
  const PARIS = [1, 2, 2, 1];   // heure de Paris à ces dates (le 20 mars précède l'heure d'été) : mêmes jours sur tous les appareils
  const starts = new Map();
  /** Premiers jours du printemps, de l'été, de l'automne et de l'hiver qui commencent cette année-là. */
  function seasonStarts(year) {
    if (starts.has(year)) return starts.get(year);
    const y = (year - 2000) / 1000;
    const out = MEAN.map((c, i) => {
      const mean = c[0] + c[1] * y + c[2] * y ** 2 + c[3] * y ** 3 + c[4] * y ** 4, t = (mean - 2451545) / 36525, w = 35999.373 * t - 2.47;
      const s = TERMS.reduce((sum, [a, b, k]) => sum + a * cos(b + k * t), 0);
      const jde = mean + .00001 * s / (1 + .0334 * cos(w) + .0007 * cos(2 * w));
      const d = new Date((jde - 2440587.5) * 864e5 - 69e3 + PARIS[i] * 36e5);
      return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    });
    starts.set(year, out);
    return out;
  }

  /** La clé de la période de ce genre qui contient ce jour ('AAAA-MM-JJ'). */
  function keyOf(per, day) {
    switch (per) {
      case 'day': return day;
      case 'week': return weekOf(day).from;
      case 'month': return day.slice(0, 7);
      case 'year': return day.slice(0, 4);
      default: {
        const y = +day.slice(0, 4), i = seasonStarts(y).filter(s => s <= day).length;
        return i ? `${y}-S${i}` : `${y - 1}-S4`;
      }
    }
  }
  /** Premier et dernier jour de la période, compris tous les deux. */
  function range(per, on) {
    switch (per) {
      case 'day': return { from: on, to: on };
      case 'week': return { from: on, to: addDays(on, 6) };
      case 'month': return monthOf(on);
      case 'year': return { from: `${on}-01-01`, to: `${on}-12-31` };
      default: {
        const y = +on.slice(0, 4), i = +on.slice(6) - 1;
        return { from: seasonStarts(y)[i], to: addDays(i < 3 ? seasonStarts(y)[i + 1] : seasonStarts(y + 1)[0], -1) };
      }
    }
  }
  const overlap = (a, b) => a.from <= b.to && b.from <= a.to;
  /** La note (per, on) est-elle reprise dans la note (inPer, inOn) ? Oui si elle est plus courte et que les deux périodes se touchent. */
  const includes = (inPer, inOn, per, on) => KINDS.indexOf(per) < KINDS.indexOf(inPer) && overlap(range(inPer, inOn), range(per, on));

  /* ---------- Noms ---------- */
  const DAYS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  const SHORT = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  const SEASONS = ['Printemps', 'Été', 'Automne', 'Hiver'];
  const dayNum = d => (d === 1 ? '1er' : String(d));
  /** Numéro ISO de la semaine qui commence ce lundi (la semaine 1 est celle du premier jeudi de l'année). */
  function weekNumber(monday) {
    const thu = addDays(monday, 3), y = thu.slice(0, 4);
    return 1 + Math.floor(Math.round((dayOf(thu) - dayOf(`${y}-01-01`)) / 864e5) / 7);
  }
  function label(per, on) {
    switch (per) {
      case 'day': { const d = dayOf(on); return `${DAYS[d.getDay()]} ${dayNum(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`; }
      case 'week': {
        const a = dayOf(on), b = dayOf(addDays(on, 6)), sm = a.getMonth() === b.getMonth();
        return `Semaine ${weekNumber(on)} · ${dayNum(a.getDate())}${sm ? '' : ' ' + SHORT[a.getMonth()]}–${dayNum(b.getDate())} ${SHORT[b.getMonth()]} ${b.getFullYear()}`;
      }
      case 'month': { const m = MONTHS[+on.slice(5) - 1]; return `${m[0].toUpperCase()}${m.slice(1)} ${on.slice(0, 4)}`; }
      case 'year': return `Année ${on}`;
      default: { const y = +on.slice(0, 4), i = +on.slice(6) - 1; return `${SEASONS[i]} ${i === 3 ? `${y}-${y + 1}` : y}`; }
    }
  }

  return { KINDS, seasonStarts, keyOf, range, overlap, includes, weekNumber, label };
})();
if (typeof module !== 'undefined') module.exports = Periodes;
