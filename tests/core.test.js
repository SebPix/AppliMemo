/* Tests du cœur des données : node tests/core.test.js */
'use strict';
const assert = require('assert');
const Core = require('../core.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };
const note = (o = {}) => ({ id: 'a1', updatedAt: 10, type: 'divers', title: 'Mémo', data: { text: 'salut' }, ...o });

test('par défaut, une note est conservée sans limite', () => {
  const x = Core.migrate({ notes: [note()] }).notes[0];
  assert.ok(!x.keep && !x.until);
  assert.ok(!Core.isExpired(x, 9e15));
});
test('les trois durées de conservation survivent à l’enregistrement', () => {
  const s = Core.migrate({ notes: [note({ keep: 'eph', until: 500 }), note({ id: 'a2', keep: 'date', until: 900 })] });
  assert.deepStrictEqual(s.notes.map(x => [x.keep, x.until]), [['eph', 500], ['date', 900]]);
  assert.ok(Core.isExpired(s.notes[0], 500));
  assert.ok(!Core.isExpired(s.notes[1], 899));
});
test('sauvegarde 1.1.7 : éphémère reprise, anciennes durées → sans limite', () => {
  const s = Core.migrate({ v: 3, notes: [note({ eph: 777 }), note({ id: 'a2', keep: 'week' }), note({ id: 'a3', keep: 'ondemand', proposeAt: 5 })] });
  assert.deepStrictEqual(s.notes.map(x => [x.keep, x.until]), [['eph', 777], [undefined, undefined], [undefined, undefined]]);
});
test('sauvegarde 1.1.7 : journées et « À faire » écartés et comptés', () => {
  const old = { v: 3, days: { '2026-12-01': { subtitle: 'x', blocs: [] }, '2026-12-02': { subtitle: '', blocs: [] } }, todos: [{ id: 't', text: 'a' }],
    notes: [note(), note({ id: 'a2', type: 'todo', data: { items: [] } })], lists: [{ id: 'l1', scope: 'todo', kind: 'template', items: [] }, { id: 'l2', scope: 'checklist', kind: 'template', items: [{ t: 'pain' }] }] };
  const s = Core.migrate(old);
  assert.deepStrictEqual(s.notes.map(x => x.id), ['a1']);
  assert.deepStrictEqual(s.lists.map(x => x.id), ['l2']);
  assert.strictEqual(s.lists[0].items[0].id, 'i0');
  assert.deepStrictEqual(Core.leftOut(old), { days: 1, todos: 2, photos: 0 });
});
test('mise en forme conservée si elle correspond au texte, sinon retirée', () => {
  const ok = Core.migrate({ notes: [note({ data: { text: 'gras', html: '<b>gras</b>' } })] }).notes[0];
  assert.strictEqual(ok.data.html, '<b>gras</b>');
  const ko = Core.migrate({ notes: [note({ data: { text: 'autre', html: '<b>gras</b>' } })] }).notes[0];
  assert.ok(!ko.data.html);
});
test('le HTML dangereux est neutralisé', () => {
  const h = Core.cleanHtml('<img src=x onerror=alert(1)><b onclick="x()">a</b><script>b</script>');
  assert.ok(!/img|onerror|onclick|<script/.test(h), h);
});
test('effacement à échéance : contenu vidé, daté juste après la dernière modification', () => {
  const x = Core.expireNote(Core.migrate({ notes: [note({ keep: 'eph', until: 500, cal: '2026-12-24' })] }).notes[0]);
  assert.deepStrictEqual([x.title, x.data.text, x.deletedAt, x.updatedAt, x.until, x.cal], ['', '', 11, 11, undefined, undefined]);
});
test('fusion : la version la plus récente gagne', () => {
  const a = Core.migrate({ notes: [note({ updatedAt: 5, title: 'vieux' })] }), b = Core.migrate({ notes: [note({ updatedAt: 6, title: 'neuf' })] });
  assert.strictEqual(Core.merge(a, b).notes[0].title, 'neuf');
  assert.strictEqual(Core.merge(b, a).notes[0].title, 'neuf');
});
test('annuler : l’état d’avant est re-daté, ce qui a été créé depuis est supprimé', () => {
  const snap = Core.migrate({ notes: [note()] }), cur = Core.migrate({ notes: [note({ updatedAt: 20, deletedAt: 20 }), note({ id: 'b1', updatedAt: 21 })] });
  const r = Core.restoreFrom(snap, cur, 99);
  assert.strictEqual(r.notes.find(x => x.id === 'a1').updatedAt, 99);
  assert.ok(!r.notes.find(x => x.id === 'a1').deletedAt);
  assert.strictEqual(r.notes.find(x => x.id === 'b1').deletedAt, 99);
});
test('classeurs : une note peut en avoir plusieurs, sans doublon ni identifiant invalide', () => {
  const s = Core.migrate({ notes: [note({ binders: ['b1', 'b2', 'b1', '', null, 'x y'] }), note({ id: 'a2', binders: [] })], binders: [{ id: 'b1', updatedAt: 1, name: 'Maison' }] });
  assert.deepStrictEqual(s.notes.map(x => x.binders), [['b1', 'b2'], undefined]);
  assert.strictEqual(s.binders[0].name, 'Maison');
});
test('classeurs : fusion et annulation', () => {
  const a = Core.migrate({ binders: [{ id: 'b1', updatedAt: 1, name: 'vieux' }] }), b = Core.migrate({ binders: [{ id: 'b1', updatedAt: 2, name: 'neuf' }] });
  assert.strictEqual(Core.merge(a, b).binders[0].name, 'neuf');
  const r = Core.restoreFrom(Core.migrate({}), b, 50);
  assert.strictEqual(r.binders[0].deletedAt, 50);
});
test('sous-classeurs : suppression → remontée d’un niveau ; boucle → premier niveau', () => {
  const s = Core.migrate({ binders: [{ id: 'a', updatedAt: 1, name: 'A' }, { id: 'b', updatedAt: 1, name: 'B', parent: 'a', deletedAt: 2 }, { id: 'c', updatedAt: 1, name: 'C', parent: 'b' }, { id: 'd', updatedAt: 1, name: 'D', parent: 'd' },
    { id: 'x', updatedAt: 1, name: 'X', parent: 'y' }, { id: 'y', updatedAt: 1, name: 'Y', parent: 'x' }, { id: 'z', updatedAt: 1, name: 'Z', parent: 'x' }] });
  const map = new Map(s.binders.map(b => [b.id, b])), up = id => Core.binderParent(map, map.get(id));
  assert.deepStrictEqual(['a', 'c', 'd', 'x', 'y', 'z'].map(up), ['', 'a', '', '', '', 'x']);
});
test('classeurs : couleur et icône vérifiées', () => {
  const png = 'data:image/png;base64,iVBORw0KGgo=';
  const s = Core.migrate({ binders: [{ id: 'a', updatedAt: 1, name: 'A', color: '#AA33cc', icon: '🎭' }, { id: 'b', updatedAt: 1, name: 'B', color: 'red;x:1', icon: png },
    { id: 'c', updatedAt: 1, name: 'C', icon: '<img src=x>' }, { id: 'd', updatedAt: 1, name: 'D', icon: 'data:image/svg+xml;base64,PHN2Zz4=' }, { id: 'e', updatedAt: 1, name: 'E', icon: png + '"onerror=1' }] });
  assert.deepStrictEqual(s.binders.map(b => [b.color, b.icon]), [['#aa33cc', '🎭'], [undefined, png], [undefined, undefined], [undefined, undefined], [undefined, undefined]]);
});
test('photos favorites retirées : écartées et comptées à l’import', () => {
  const old = { notes: [note(), note({ id: 'p1', type: 'photos', data: { items: [] } })] };
  assert.deepStrictEqual(Core.migrate(old).notes.map(x => x.id), ['a1']);
  assert.strictEqual(Core.leftOut(old).photos, 1);
});
console.log(`\n${n} tests réussis.`);
