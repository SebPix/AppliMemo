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

const go = (sel, n, today = TODAY) => Cal.range(Cal.shift(sel, n), today);
test('flèches : au pas de la période', () => {
  assert.deepStrictEqual(go({ mode: 'today' }, -1), { from: '2026-12-16', to: '2026-12-16' });
  assert.deepStrictEqual(go({ mode: 'date', date: '2026-12-31' }, 1), { from: '2027-01-01', to: '2027-01-01' });
  assert.deepStrictEqual(go({ mode: 'week' }, 1), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepStrictEqual(go({ mode: 'weekOf', date: '2027-01-01' }, -1), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepStrictEqual(go({ mode: 'month' }, 2), { from: '2027-02-01', to: '2027-02-28' });
  assert.deepStrictEqual(go({ mode: 'monthOf', month: '2027-01' }, -1), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepStrictEqual(go({ mode: 'next7' }, 1), { from: '2026-12-24', to: '2026-12-30' });
  assert.deepStrictEqual(go({ mode: 'nextMonth' }, -1), { from: '2026-11-17', to: '2026-12-16' });
  assert.deepStrictEqual(go({ mode: 'period', a: '2026-12-20', b: '2026-12-18' }, 1), { from: '2026-12-21', to: '2026-12-23' });
});
test('flèches : aller puis revenir ramène au même endroit', () => {
  const s = Cal.shift(Cal.shift({ mode: 'month' }, 1), -1);
  assert.deepStrictEqual(r(s), r({ mode: 'month' }));
  assert.strictEqual(s.step, 0);
  assert.strictEqual(Cal.addMonths('2027-01-31', 1), '2027-02-28');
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

test('déplacer : même durée, ou mêmes jours entiers', () => {
  const t = Cal.moved(timed('2026-12-17T08:00:00', '2026-12-17T09:30:00'), '2026-12-20', '14:00', 'Europe/Paris');
  assert.strictEqual(new Date(t.end.dateTime) - new Date(t.start.dateTime), 90 * 60000);
  assert.strictEqual(Cal.iso(new Date(t.start.dateTime)), '2026-12-20');
  assert.strictEqual(t.start.date, null);
  const d = Cal.moved(allDay('2026-12-15', '2026-12-18'), '2026-12-30', '', 'Europe/Paris');
  assert.deepStrictEqual([d.start.date, d.end.date, d.start.dateTime], ['2026-12-30', '2027-01-02', null]);
});

console.log(`\n${n} tests réussis`);
