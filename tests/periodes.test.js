/* Tests des périodes des notes datées : node tests/periodes.test.js */
'use strict';
const assert = require('assert');
const P = require('../periodes.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };

test('saisons astronomiques : les vraies dates, qui changent selon les années', () => {
  assert.deepStrictEqual(P.seasonStarts(2024), ['2024-03-20', '2024-06-20', '2024-09-22', '2024-12-21']);
  assert.deepStrictEqual(P.seasonStarts(2025), ['2025-03-20', '2025-06-21', '2025-09-22', '2025-12-21']);
  assert.deepStrictEqual(P.seasonStarts(2026), ['2026-03-20', '2026-06-21', '2026-09-23', '2026-12-21']);
});
test('la saison d’un jour : veille et jour du changement, hiver à cheval sur deux années', () => {
  assert.strictEqual(P.keyOf('season', '2026-12-20'), '2026-S3');
  assert.strictEqual(P.keyOf('season', '2026-12-21'), '2026-S4');
  assert.strictEqual(P.keyOf('season', '2027-01-15'), '2026-S4');
  assert.strictEqual(P.keyOf('season', '2026-03-19'), '2025-S4');
  assert.strictEqual(P.keyOf('season', '2026-03-20'), '2026-S1');
});
test('les saisons se suivent sans trou ni chevauchement', () => {
  assert.deepStrictEqual(P.range('season', '2026-S3'), { from: '2026-09-23', to: '2026-12-20' });
  assert.deepStrictEqual(P.range('season', '2026-S4'), { from: '2026-12-21', to: '2027-03-19' });
  assert.deepStrictEqual(P.range('season', '2027-S1').from, '2027-03-20');
});
test('clés et bornes : jour, semaine, mois, année', () => {
  assert.deepStrictEqual(['day', 'week', 'month', 'year'].map(k => P.keyOf(k, '2026-12-16')), ['2026-12-16', '2026-12-14', '2026-12', '2026']);
  assert.deepStrictEqual(P.range('week', '2026-12-28'), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepStrictEqual(P.range('month', '2028-02'), { from: '2028-02-01', to: '2028-02-29' });
  assert.deepStrictEqual(P.range('year', '2026'), { from: '2026-01-01', to: '2026-12-31' });
});
test('une note reprend les plus courtes qu’elle, jamais ses égales ni les plus longues', () => {
  assert.ok(P.includes('week', '2026-12-14', 'day', '2026-12-16'));
  assert.ok(!P.includes('week', '2026-12-14', 'day', '2026-12-21'));
  assert.ok(!P.includes('week', '2026-12-14', 'month', '2026-12'));
  assert.ok(!P.includes('month', '2026-12', 'month', '2026-12'));
  assert.ok(!P.includes('day', '2026-12-16', 'day', '2026-12-16'));
  ['day:2026-12-16', 'week:2026-12-14', 'month:2026-12', 'season:2026-S3'].forEach(s => assert.ok(P.includes('year', '2026', ...s.split(':')), s));
});
test('à cheval : une semaine est reprise dans ses deux mois, l’hiver dans ses deux années', () => {
  assert.ok(P.includes('month', '2026-11', 'week', '2026-11-30'));
  assert.ok(P.includes('month', '2026-12', 'week', '2026-11-30'));
  assert.ok(P.includes('season', '2026-S3', 'month', '2026-12'));
  assert.ok(P.includes('season', '2026-S4', 'month', '2026-12'));
  assert.ok(P.includes('year', '2026', 'season', '2026-S4'));
  assert.ok(P.includes('year', '2027', 'season', '2026-S4'));
  assert.ok(!P.includes('year', '2028', 'season', '2026-S4'));
});
test('numéros de semaine ISO, y compris en bord d’année', () => {
  assert.strictEqual(P.weekNumber('2026-12-14'), 51);
  assert.strictEqual(P.weekNumber('2026-12-28'), 53);
  assert.strictEqual(P.weekNumber('2027-01-04'), 1);
  assert.strictEqual(P.weekNumber('2025-12-29'), 1);
});
test('noms affichés', () => {
  assert.strictEqual(P.label('day', '2026-12-16'), 'Mercredi 16 décembre 2026');
  assert.strictEqual(P.label('day', '2027-01-01'), 'Vendredi 1er janvier 2027');
  assert.strictEqual(P.label('week', '2026-12-14'), 'Semaine 51 · 14–20 déc. 2026');
  assert.strictEqual(P.label('week', '2026-12-28'), 'Semaine 53 · 28 déc.–3 janv. 2027');
  assert.strictEqual(P.label('month', '2026-12'), 'Décembre 2026');
  assert.strictEqual(P.label('season', '2026-S3'), 'Automne 2026');
  assert.strictEqual(P.label('season', '2026-S4'), 'Hiver 2026-2027');
  assert.strictEqual(P.label('year', '2026'), 'Année 2026');
});

console.log(`\n${n} tests réussis`);
