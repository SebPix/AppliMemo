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
test('ancien « archivage donné » supprimé par un appareil pas à jour : la note reste et repart vers le serveur', () => {
  const s = state([note({ keep: 'date', until: 900, data: { text: 'à garder' } })]);
  const tomb = remoteOf([{ id: 'a1', updatedAt: 11, deletedAt: 11, type: 'divers', title: '', data: { text: '' } }]);
  const r = SyncCore.reconcile(s, tomb);
  assert.strictEqual(r.pull.size, 0);
  assert.strictEqual(r.push.get('n_a1').data.text, 'à garder');
  assert.strictEqual(r.push.get('n_a1').keep, 'arch');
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
const coffre = (o = {}) => ({ id: 'k1', updatedAt: 5, name: 'Banque', salt: 'QUJD', iter: 310000, check: { iv: 'AAAA', ct: 'BBBB' }, ...o });
test('un coffre-fort est envoyé et reçu', () => {
  const s = Core.migrate({ vaults: [coffre()] });
  assert.deepStrictEqual([...SyncCore.reconcile(s, new Map()).push.keys()], ['k_k1']);
  SyncCore.apply(s, new Map([['k_k2', SyncCore.decode('k_k2', JSON.stringify(coffre({ id: 'k2', name: 'Famille', salt: 'REVG' })))]]));
  assert.deepStrictEqual(s.vaults.map(c => c.name), ['Banque', 'Famille']);
});
test('mot de passe changé de deux côtés : le plus récent gagne, l’autre reste connu, et la fusion converge', () => {
  const a = Core.migrate({ vaults: [coffre({ salt: 'QQ==', updatedAt: 8 })] }).vaults[0], b = Core.migrate({ vaults: [coffre({ salt: 'Qg==', updatedAt: 7 })] }).vaults[0];
  const m = SyncCore.mergeEntity('k_k1', a, b);
  assert.deepStrictEqual([m.salt, m.old.map(p => p.salt), m.updatedAt], ['QQ==', ['Qg=='], 9]);
  assert.deepStrictEqual(SyncCore.mergeEntity('k_k1', b, m), m);
});
test('ancien coffre unique du serveur : lu comme un coffre-fort', () => {
  const [key, c] = SyncCore.decodeLegacyVault(JSON.stringify({ salt: 'QUJD', updatedAt: 3, check: { iv: 'AAAA', ct: 'BBBB' }, hint: 'chat' }));
  assert.deepStrictEqual([key, c.name, c.hint], ['k_kQUJD', 'Coffre principal', 'chat']);
  assert.strictEqual(SyncCore.decodeLegacyVault('null'), null);
});
test('réglages Google : une valeur saisie l’emporte sur la valeur d’origine, ensuite le dernier qui change gagne', () => {
  const d = SyncCore.cleanSettings({}), a = SyncCore.cleanSettings({ gmail: 'a@b.fr', gCal: 'x', gTitleOnly: false });
  assert.deepStrictEqual(SyncCore.mergeSettings(undefined, a, d), a);
  assert.deepStrictEqual(SyncCore.mergeSettings(undefined, d, a), a);
  const b = { ...a, gCal: 'y' };
  assert.strictEqual(SyncCore.mergeSettings(a, a, b).gCal, 'y');
  assert.strictEqual(SyncCore.mergeSettings(a, b, a).gCal, 'y');
  assert.strictEqual(SyncCore.cleanSettings({ gmail: 'pas un mail', gCal: 4 }).gmail, '');
});
test('couleurs des organisateurs : fusion un par un, retrait transmis, ancienne version sans effet', () => {
  const s = calOrg => SyncCore.cleanSettings({ calOrg });
  const base = s({ 'a@x.fr': '11' });
  assert.deepStrictEqual(SyncCore.mergeSettings(base, s({ 'a@x.fr': '11', 'b@x.fr': '7' }), s({ 'a@x.fr': '2' })).calOrg, { 'a@x.fr': '2', 'b@x.fr': '7' });
  assert.deepStrictEqual(SyncCore.mergeSettings(base, s({ 'a@x.fr': '' }), base).calOrg, { 'a@x.fr': '' });
  assert.deepStrictEqual(SyncCore.mergeSettings(base, base, SyncCore.cleanSettings({})).calOrg, { 'a@x.fr': '11' });
  assert.deepStrictEqual(s({ 'a@x.fr': '99', 'b@x.fr': 3, 'c@x.fr': '3' }).calOrg, { 'c@x.fr': '3' });
});
test('un élément de « Mes mots de passe » est envoyé et reçu', () => {
  const item = { id: 'p1', updatedAt: 3, enc: { iv: 'AAAA', ct: 'BBBB' }, kid: 'QUJD' };
  assert.deepStrictEqual([...SyncCore.reconcile(Core.migrate({ secrets: [item] }), new Map()).push.keys()], ['s_p1']);
  assert.deepStrictEqual(SyncCore.decode('s_p1', JSON.stringify(item)), item);
});

/* ---------- Couleur d'une note : suit sa propre date, pas celle de la note ---------- */
const nc = o => ({ id: 'a1', updatedAt: 100, type: 'divers', title: 'T', data: { text: 'x' }, ...o });
const colSt = x => ({ v: 1, notes: [x], lists: [], binders: [], vaults: [], secrets: [] });
const colRemote = x => new Map([['n_a1', SyncCore.decode('n_a1', JSON.stringify(x))]]);
test('couleur choisie ici, note plus récente ailleurs : la couleur est gardée, le reste vient du plus récent', () => {
  const local = nc({ updatedAt: 100, color: '#2e9e5b', colorAt: 500 }), remote = nc({ updatedAt: 300, title: 'Plus récent' });
  const m = SyncCore.mergeEntity('n_a1', local, remote);
  assert.strictEqual(m.title, 'Plus récent');
  assert.strictEqual(m.color, '#2e9e5b');
  const r = SyncCore.reconcile(colSt(local), colRemote(remote));
  assert.deepStrictEqual([r.pull.size, r.push.size], [1, 1]);   // reçue ici ET renvoyée
});
test('couleur retirée plus récemment : elle disparaît partout', () => {
  const m = SyncCore.mergeEntity('n_a1', nc({ updatedAt: 100, color: '#2e9e5b', colorAt: 500 }), nc({ updatedAt: 90, colorAt: 700 }));
  assert.strictEqual(m.color, undefined);
  assert.strictEqual(m.colorAt, 700);
});
test('même heure de modification mais couleur absente d’un côté : elle est récupérée', () => {
  const r = SyncCore.reconcile(colSt(nc({})), colRemote(nc({ color: '#2e9e5b', colorAt: 400 })));
  assert.deepStrictEqual([...r.pull.keys()], ['n_a1']);
  assert.strictEqual(SyncCore.mergeEntity('n_a1', nc({}), nc({ color: '#2e9e5b' })).color, '#2e9e5b');   // couleur d'avant les dates : l'emporte sur l'absence
});
test('rien ne change : rien n’est échangé', () => {
  const x = nc({ color: '#2e9e5b', colorAt: 400 }), r = SyncCore.reconcile(colSt(x), colRemote(x));
  assert.strictEqual(r.pull.size + r.push.size, 0);
});
test('une note supprimée garde sa suppression', () => {
  const m = SyncCore.mergeEntity('n_a1', nc({ updatedAt: 200, deletedAt: 200, title: '' }), nc({ updatedAt: 100, color: '#2e9e5b', colorAt: 900 }));
  assert.ok(m.deletedAt && !m.color);
});

console.log(`\n${n} tests réussis.`);
