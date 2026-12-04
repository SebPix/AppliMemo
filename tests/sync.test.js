const assert = require('assert');
const Core = require('../core.js'), S = require('../sync-core.js');
const T = '2026-12-04';
const J = x => JSON.parse(JSON.stringify(x));
const st = o => Core.migrate(o, T);

/* Faux serveur + appareil minimal : envoie puis reçoit, comme sync.js */
function round(server, state, first = false) {
  const remote = () => { const m = new Map(); for (const [k, j] of server) { const e = S.decode(k, j); if (e) m.set(k, e); } return m; };
  const { push } = S.reconcile(state, remote(), first);
  for (const [k, m] of push) server.set(k, JSON.stringify(m));
  const { pull } = S.reconcile(state, remote(), first);
  S.apply(state, pull);
  return { sent: push.size, got: pull.size };
}

// 1. deux appareils avec des données différentes : tout est réuni, puis plus rien ne circule
const server = new Map();
const A = st({ days: { [T]: { updatedAt: 5, subtitle: 's', blocs: [{ id: 'b1', titre: 'A', updatedAt: 5 }] } }, notes: [{ id: 'n1', type: 'divers', title: 'depuis A', updatedAt: 3, data: { text: 'x' } }] });
const B = st({ days: { [T]: { updatedAt: 4, blocs: [{ id: 'b2', titre: 'B', updatedAt: 4 }] } }, lists: [{ id: 'l1', scope: 'todo', kind: 'template', name: 'depuis B', updatedAt: 2, items: [] }] });
round(server, A, true); round(server, B, true); round(server, A);
for (const s of [A, B]) {
  assert.deepEqual(s.days[T].blocs.map(b => b.id).sort(), ['b1', 'b2']); assert.equal(s.days[T].subtitle, 's');
  assert.equal(s.notes.length, 1); assert.equal(s.lists.length, 1);
}
assert.deepEqual(round(server, A), { sent: 0, got: 0 }); assert.deepEqual(round(server, B), { sent: 0, got: 0 });

// 2. la version la plus récente gagne ; une suppression se propage
A.notes[0].title = 'modifiée sur A'; A.notes[0].updatedAt = 20;
B.days[T].blocs.find(b => b.id === 'b1').deletedAt = 21; B.days[T].blocs.find(b => b.id === 'b1').updatedAt = 21;
round(server, A); round(server, B); round(server, A);
assert.equal(B.notes[0].title, 'modifiée sur A'); assert.ok(A.days[T].blocs.find(b => b.id === 'b1').deletedAt);

// 3. même horodatage, contenu différent (mise en forme à l'ouverture…) : rien ne circule, pas de va-et-vient
const C = J(A); C.notes[0].data.text = 'autre';
assert.deepEqual(round(server, st(C)), { sent: 0, got: 0 });

// 4. un effacement automatique daté « dernière version connue + 1 » ne détruit pas une modification faite ailleurs
const old = J(A); old.notes[0].deletedAt = 999999; old.notes[0].updatedAt = 21;   // appareil resté sur la version datée 20
A.notes[0].title = 'retouchée après'; A.notes[0].updatedAt = 50; round(server, A);
const O = st(old); round(server, O);
assert.equal(O.notes[0].title, 'retouchée après'); assert.ok(!O.notes[0].deletedAt);

// 5. « anciennes tâches » : au premier échange les deux listes sont réunies
const s2 = new Map();
const legacy = (id, at) => st({ notes: [{ id: 'legacy-todos', type: 'todo', updatedAt: at, data: { items: [{ id, t: id }] } }] });
const L1 = legacy('aa', 10), L2 = legacy('bb', 11);
round(s2, L1, true); round(s2, L2, true); round(s2, L1);
for (const s of [L1, L2]) assert.deepEqual(s.notes[0].data.items.map(i => i.id).sort(), ['aa', 'bb']);
assert.deepEqual(round(s2, L2, true), { sent: 0, got: 0 });

// 6. données reçues invalides ou hostiles
assert.equal(S.decode('n_x', 'pas du json'), null); assert.equal(S.decode('vault', '{}'), null);
assert.equal(S.decode('n_x', JSON.stringify({ id: 'x', type: 'inconnu' })), null);
assert.equal(S.split(st({ days: { [T]: { blocs: [] } } })).size, 0);   // journée seulement ouverte : pas envoyée

// 7. coffre
const v = (salt, at) => ({ salt, iter: 310000, check: { iv: 'aaaa', ct: 'bbbb' }, updatedAt: at });
const sig = S.vsig;
assert.equal(S.vaultStep(undefined, v('a', 1), undefined, true), 'push');
assert.equal(S.vaultStep(undefined, null, v('a', 1), false), 'pull');
assert.equal(S.vaultStep(undefined, v('b', 9), v('a', 1), false), 'pull');       // coffre local vide de notes
assert.equal(S.vaultStep(undefined, v('b', 9), v('a', 1), true), 'conflict');    // sinon on s'arrête
assert.equal(S.vaultStep(sig(v('a', 1)), v('c', 2), v('a', 1), true), 'push');   // mot de passe changé ici
assert.equal(S.vaultStep(sig(v('a', 1)), v('a', 1), v('c', 2), false), 'pull');  // changé ailleurs
assert.equal(S.vaultStep(sig(v('a', 1)), v('a', 1), v('c', 2), true), 'conflict');
assert.equal(S.vaultStep(sig(v('a', 1)), null, v('a', 1), false), 'push');       // coffre effacé ici
assert.equal(S.vaultStep(sig(v('a', 1)), v('a', 1), null, false), 'pull');       // effacé ailleurs
assert.equal(S.vaultStep(undefined, v('a', 1), v('a', 3), true), 'pull');        // même coffre, indication plus récente
assert.equal(S.decodeVault(undefined), undefined); assert.equal(S.decodeVault('null'), null);
const pwState = st({ vault: v('a', 1), notes: [{ id: 'p', type: 'password', updatedAt: 5, data: { enc: { iv: 'aaaa', ct: 'bbbb' }, kid: 'a' } }] });
assert.ok(S.ownSecrets(pwState, new Map())); assert.ok(!S.ownSecrets(pwState, new Map([['n_p', { updatedAt: 5 }]])));

// 8. extras : réunion au premier échange, puis ajouts et retraits propagés
const x = o => S.cleanExtras(o);
const e1 = x({ planDates: ['2026-12-05'], planName: 'Voyage', notes: { '#/menu': { t: 'un' } }, themes: ['Travail', 'A'], levelDays: { urgent: 3 } });
const e2 = x({ planDates: ['2026-12-06'], notes: { '#/menu': { t: 'deux' }, '#/memos': { t: 'm' } }, themes: ['Travail', 'B'] });
const m = S.mergeExtras(undefined, e2, e1);
assert.deepEqual(m.planDates, ['2026-12-05', '2026-12-06']); assert.equal(m.planName, 'Voyage');
assert.equal(m.notes['#/menu'].t, 'un\n\ndeux'); assert.equal(m.notes['#/memos'].t, 'm');
assert.deepEqual(m.themes, ['Travail', 'A', 'B']); assert.deepEqual(m.levelDays, { urgent: 3 });
assert.ok(S.same(S.mergeExtras(undefined, e2, m), m));   // relancer (envoi interrompu) ne duplique rien
const local = x(J(m)); local.planDates = ['2026-12-06']; delete local.notes['#/memos']; local.themes = ['Travail', 'B'];
const m2 = S.mergeExtras(m, local, m);
assert.deepEqual(m2.planDates, ['2026-12-06']); assert.ok(!m2.notes['#/memos']); assert.deepEqual(m2.themes, ['Travail', 'B']);
const m3 = S.mergeExtras(m, m, m2);   // l'autre appareil, inchangé, reçoit les retraits
assert.ok(S.same(m3, m2));
assert.equal(x({ notes: { a: { t: 'z', h: '<img src=x onerror=1>' } } }).notes.a.h, '');
console.log('sync : OK');
