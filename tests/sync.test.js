/* Tests de la fusion entre appareils : node tests/sync.test.js */
'use strict';
const assert = require('assert');
const Core = require('../core.js');
const SyncCore = require('../sync-core.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };
const note = (o = {}) => ({ id: 'a1', updatedAt: 10, type: 'divers', title: 'Mémo', data: { text: '' }, ...o });
const state = notes => Core.migrate({ notes });
const remoteOf = notes => new Map(state(notes).notes.map(x => ['n_' + x.id, x]));

test('un élément local seul est envoyé, un élément distant seul est reçu', () => {
  const r = SyncCore.reconcile(state([note()]), remoteOf([note({ id: 'b1' })]));
  assert.deepStrictEqual([...r.push.keys()], ['n_a1']);
  assert.deepStrictEqual([...r.pull.keys()], ['n_b1']);
});
test('la version la plus récente gagne dans les deux sens', () => {
  const s = state([note({ updatedAt: 10, title: 'ici' })]);
  const r = SyncCore.reconcile(s, remoteOf([note({ updatedAt: 12, title: 'là-bas' })]));
  assert.strictEqual(r.push.size, 0);
  SyncCore.apply(s, r.pull);
  assert.strictEqual(s.notes[0].title, 'là-bas');
});
test('un élément reçu est nettoyé ; les clés inconnues sont ignorées', () => {
  assert.strictEqual(SyncCore.decode('d_2026-12-01', '{}'), null);
  assert.strictEqual(SyncCore.decode('n_a1', 'pas du json'), null);
  assert.strictEqual(SyncCore.decode('n_a1', JSON.stringify(note({ intrus: 1 }))).intrus, undefined);
});
test('un classeur est envoyé et reçu', () => {
  const s = Core.migrate({ binders: [{ id: 'b1', updatedAt: 5, name: 'Maison' }] });
  assert.deepStrictEqual([...SyncCore.reconcile(s, new Map()).push.keys()], ['c_b1']);
  const got = SyncCore.decode('c_b2', JSON.stringify({ id: 'b2', updatedAt: 6, name: 'Travail' }));
  SyncCore.apply(s, new Map([['c_b2', got]]));
  assert.deepStrictEqual(s.binders.map(b => b.name), ['Maison', 'Travail']);
});
test('notes Améliorations : deux textes différents sont mis à la suite', () => {
  const e = t => SyncCore.cleanExtras({ notes: { '#/menu': { t, h: '' } } });
  assert.strictEqual(SyncCore.mergeExtras(undefined, e('local'), e('distant')).notes['#/menu'].t, 'distant\n\nlocal');
});
test('deux coffres différents avec des secrets locaux : conflit', () => {
  const v = salt => ({ salt, updatedAt: 1 });
  assert.strictEqual(SyncCore.vaultStep(undefined, v('A'), v('B'), true), 'conflict');
  assert.strictEqual(SyncCore.vaultStep(undefined, v('A'), v('B'), false), 'pull');
});
console.log(`\n${n} tests réussis.`);
