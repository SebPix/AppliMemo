/* Tests du calendrier (périodes et jours) : node tests/cal.test.js */
'use strict';
const assert = require('assert');
const Cal = require('../cal-core.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };
const TODAY = '2026-12-17';   // un jeudi
const r = (sel, today = TODAY) => Cal.range(sel, today);

test('jour en cours et date donnée', () => {
  assert.deepStrictEqual(r({ mode: 'today' }), { from: TODAY, to: TODAY });
  assert.deepStrictEqual(r({ mode: 'date', date: '2027-03-02' }), { from: '2027-03-02', to: '2027-03-02' });
});
test('période : les deux dates dans n’importe quel ordre', () => {
  assert.deepStrictEqual(r({ mode: 'period', a: '2026-12-20', b: '2026-12-18' }), { from: '2026-12-18', to: '2026-12-20' });
});
test('semaine : du lundi au dimanche, même un jeudi ou un dimanche', () => {
  assert.deepStrictEqual(r({ mode: 'week' }), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepStrictEqual(r({ mode: 'week' }, '2026-12-20'), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepStrictEqual(r({ mode: 'weekOf', date: '2027-01-01' }), { from: '2026-12-28', to: '2027-01-03' });
});
test('semaine à venir : aujourd’hui et les 6 jours suivants', () => {
  assert.deepStrictEqual(r({ mode: 'next7' }), { from: '2026-12-17', to: '2026-12-23' });
});
test('mois en cours et mois donné', () => {
  assert.deepStrictEqual(r({ mode: 'month' }), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepStrictEqual(r({ mode: 'monthOf', month: '2028-02' }), { from: '2028-02-01', to: '2028-02-29' });
});
test('mois à venir : jusqu’à la veille du même quantième, ou fin du mois suivant', () => {
  assert.deepStrictEqual(r({ mode: 'nextMonth' }, '2026-12-14'), { from: '2026-12-14', to: '2027-01-13' });
  assert.deepStrictEqual(r({ mode: 'nextMonth' }, '2027-01-31'), { from: '2027-01-31', to: '2027-02-28' });
});

const allDay = (a, b) => ({ start: { date: a }, end: { date: b } });
const timed = (a, b) => ({ start: { dateTime: a }, end: { dateTime: b } });   // sans décalage : heure de l'appareil
test('journée entière : la date de fin de Google est exclue', () => {
  const d = Cal.byDay([allDay('2026-12-15', '2026-12-17')], { from: '2026-12-01', to: '2026-12-31' });
  assert.deepStrictEqual(d.map(x => x.day), ['2026-12-15', '2026-12-16']);
});
test('évènement commencé avant la période : seuls les jours demandés', () => {
  const d = Cal.byDay([timed('2026-12-15T22:00:00', '2026-12-18T09:00:00')], { from: '2026-12-17', to: '2026-12-31' });
  assert.deepStrictEqual(d.map(x => [x.day, x.items[0].time]), [['2026-12-17', 'Journée'], ['2026-12-18', 'jusqu’à 09:00']]);
});
test('finir à minuit ne déborde pas sur le lendemain ; la journée entière vient en premier', () => {
  const d = Cal.byDay([timed('2026-12-17T23:00:00', '2026-12-18T00:00:00'), timed('2026-12-17T08:00:00', '2026-12-17T09:30:00'), allDay('2026-12-17', '2026-12-18')],
    { from: '2026-12-17', to: '2026-12-31' });
  assert.deepStrictEqual(d.map(x => x.day), ['2026-12-17']);
  assert.deepStrictEqual(d[0].items.map(i => i.time), ['Journée', '08:00–09:30', '23:00–00:00']);
});

console.log(`\n${n} tests réussis`);
