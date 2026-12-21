/* Tests du cœur des données : node tests/core.test.js */
'use strict';
const assert = require('assert');
const Core = require('../core.js');

let n = 0;
const test = (name, fn) => { fn(); n++; console.log('✓', name); };
const note = (o = {}) => ({ id: 'a1', updatedAt: 10, type: 'divers', title: 'Mémo', data: { text: 'salut' }, ...o });

test('le préréglage d\'un mémo type (conservation, couleur, classeurs) est conservé, nettoyé, et ne rend pas le modèle éphémère', () => {
  const l = Core.migrate({ lists: [{ id: 'm1', kind: 'template', name: 'T', text: 'x', pKeep: 'eph', pHours: 48.4, pColor: '#AABBCC', pBinders: ['b1', 'b1', '<bad>'], keep: 'eph', until: 5 },
    { id: 'm2', kind: 'template', name: 'U', text: 'y', pKeep: 'arch', pDays: 30, pColor: 'red' }, { id: 'm3', kind: 'template', name: 'V', text: 'z', pKeep: 'eph', pHours: 0 }] }).lists;
  const a = l.find(x => x.id === 'm1'), b = l.find(x => x.id === 'm2'), c = l.find(x => x.id === 'm3');
  assert.deepStrictEqual([a.pKeep, a.pHours, a.pColor, a.pBinders], ['eph', 48, '#aabbcc', ['b1']]);
  assert.strictEqual(a.keep, undefined); assert.strictEqual(a.until, undefined);   // le modèle lui-même n'a aucune échéance
  assert.deepStrictEqual([b.pKeep, b.pDays, b.pColor], ['arch', 30, undefined]);
  assert.strictEqual(c.pKeep, undefined);
});

test('un modèle d\'écriture garde son genre (tt), une note type non', () => {
  const st = Core.migrate({ lists: [{ id: 'm1', kind: 'template', name: 'Lettre', text: 'x', tt: 'ecritures' }, { id: 'm2', kind: 'template', name: 'Mémo', text: 'y', tt: 'autre' }] });
  assert.strictEqual(st.lists.find(l => l.id === 'm1').tt, 'ecritures');
  assert.strictEqual(st.lists.find(l => l.id === 'm2').tt, undefined);
});

test('le bouton date (data-dt) est conservé, un faux est nettoyé', () => {
  assert.strictEqual(Core.cleanHtml('<div>a <span data-dt="1">📅</span></div>'), '<div>a <span data-dt="1">📅</span></div>');
  assert.strictEqual(Core.cleanHtml('<span data-dt="x" onclick="y()">📅</span>'), '<span>📅</span>');
  assert.ok(Core.hasWidget('<div><span data-dt="1">📅</span></div>'));
});

test('par défaut, une note est conservée sans limite', () => {
  const x = Core.migrate({ notes: [note()] }).notes[0];
  assert.ok(!x.keep && !x.until);
  assert.ok(!Core.isExpired(x, 9e15));
});
test('les trois durées de conservation survivent à l’enregistrement', () => {
  const s = Core.migrate({ notes: [note({ keep: 'eph', until: 500 }), note({ id: 'a2', keep: 'arch', until: 900 })] });
  assert.deepStrictEqual(s.notes.map(x => [x.keep, x.until]), [['eph', 500], ['arch', 900]]);
});
test('ancien « archivage donné » (qui supprimait) → archivage, daté après la suppression qu’en ferait une ancienne version', () => {
  const x = Core.migrate({ notes: [note({ keep: 'date', until: 900 })] }).notes[0];
  assert.deepStrictEqual([x.keep, x.until, x.updatedAt], ['arch', 900, 12]);
  assert.deepStrictEqual(Core.migrate({ notes: [x] }).notes[0], x);   // une seule fois
  const tomb = { id: x.id, type: 'divers', data: { text: '' }, updatedAt: 11, deletedAt: 11 };
  assert.ok(!Core.merge(Core.migrate({ notes: [x] }), Core.migrate({ notes: [tomb] })).notes[0].deletedAt);
});
test('seule une note éphémère arrive à échéance ; une note à archiver n’est jamais supprimée', () => {
  assert.ok(Core.isExpired({ keep: 'eph', until: 500 }, 600));
  assert.ok(!Core.isExpired({ keep: 'arch', until: 500 }, 600));
});
test('note datée : genre et période gardés, valeurs inconnues écartées ; note rapide : jour de création gardé', () => {
  const one = o => Core.migrate({ notes: [note(o)] }).notes[0];
  for (const [per, on] of [['day', '2026-12-16'], ['week', '2026-12-14'], ['month', '2026-12'], ['season', '2026-S4'], ['year', '2026']])
    assert.deepStrictEqual([one({ per, on }).per, one({ per, on }).on], [per, on]);
  assert.strictEqual(one({ per: 'month', on: '2026-13' }).per, undefined);
  assert.strictEqual(one({ per: 'siecle', on: '2026' }).per, undefined);
  assert.strictEqual(one({ per: 'toString', on: '2026' }).per, undefined);
  assert.strictEqual(one({ type: 'ecritures', per: 'year', on: '2026' }).per, undefined);
  assert.strictEqual(one({ quick: '2026-12-16' }).quick, '2026-12-16');
  assert.strictEqual(one({ quick: '<b>' }).quick, undefined);
});
test('puces : colonnes et lignes coupées gardées, valeurs inconnues écartées', () => {
  const h = '<div data-ck="0" data-cols="3" data-cut="roll">a</div><div data-ck="0" data-col="2" data-cut="hover">b</div>';
  assert.strictEqual(Core.cleanHtml(h), h);
  assert.strictEqual(Core.cleanHtml('<div data-ck="0" data-cols="9" data-cut="x" class="cut open">a</div>'), '<div data-ck="0">a</div>');
});

test('un document éphémère ne peut pas être favori', () => {
  const s = Core.migrate({ notes: [note({ fav: true, keep: 'eph', until: 500 }), note({ id: 'a2', fav: true, keep: 'arch', until: 900 }), note({ id: 'a3', fav: true, eph: 777 })] });
  assert.deepStrictEqual(s.notes.map(x => x.fav), [false, true, false]);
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
  assert.deepStrictEqual([s.lists[0].text, s.lists[0].items], ['pain', undefined]);
  assert.deepStrictEqual(Core.leftOut(old), { days: 1, todos: 2, photos: 0 });
});
test('anciennes check-listes → mémos à puces, même colonnes, rien de coché perdu', () => {
  const old = note({ type: 'checklist', title: 'Courses', data: { cols: 3, items: [{ id: 'a', t: 'pain <frais>', done: true }, { id: 'b', t: '' }, { id: 'c', t: 'note\nlongue', blk: true }] } });
  const x = Core.migrate({ notes: [old] }).notes[0];
  assert.deepStrictEqual([x.type, x.title, x.data.text], ['divers', 'Courses', 'pain <frais>\nnote\nlongue']);
  assert.strictEqual(x.data.html, '<div data-ck="1" data-cols="3">pain &lt;frais&gt;</div><div data-ck="0">note<br>longue</div>');
  assert.deepStrictEqual(Core.migrate({ notes: [x] }).notes[0], x);
});
test('anciennes listes → texte, fenêtres déroulantes et puces ; les vocaux restent', () => {
  const parts = [{ id: 'p1', k: 'text', text: 'début vocal', html: 'début <span data-voc="s1">vocal</span>' },
    { id: 'p2', k: 'blk', title: 'Idées', text: 'une idée' }, { id: 'p3', k: 'cl', title: 'À prendre', cols: 1, items: [{ id: 'i', t: 'tente' }] }, { id: 'p4', k: 'text', text: '' }];
  const x = Core.migrate({ notes: [note({ type: 'liste', data: { parts } })] }).notes[0];
  assert.strictEqual(x.data.text, 'début vocal\nIdées\nune idée\nÀ prendre\ntente');
  assert.strictEqual(x.data.html, '<div>début <span data-voc="s1">vocal</span></div><div data-fold="1"><div><b>Idées</b></div><div>une idée</div></div><div><b>À prendre</b></div><div data-ck="0">tente</div>');
  assert.deepStrictEqual(Core.audioIds(x), ['s1']);
  assert.strictEqual(Core.migrate({ notes: [note({ type: 'liste', data: { parts: [] } })] }).notes[0].data.text, '');
});
test('anciennes versions archivées → mémos ; une version supprimée le reste', () => {
  const s = Core.migrate({ notes: [note({ id: 'c1', type: 'checklist', title: 'Courses', binders: ['b1'], data: { items: [] } })],
    lists: [{ id: 'v1', updatedAt: 3, kind: 'version', ref: 'c1', name: 'Juin', items: [{ t: 'lait' }] }, { id: 'v2', updatedAt: 4, deletedAt: 4, kind: 'version', ref: 'c1', name: 'x', items: [] },
      { id: 't1', updatedAt: 5, kind: 'template', name: 'Voyage', items: [{ t: 'passeport' }] }] });
  assert.deepStrictEqual(s.notes.map(n => [n.id, n.type, n.title, n.data.text, !!n.deletedAt]), [['c1', 'divers', 'Courses', '', false], ['v1', 'divers', 'Courses — Juin', 'lait', false], ['v2', 'divers', '', '', true]]);
  assert.deepStrictEqual(s.notes[1].binders, ['b1']);
  assert.deepStrictEqual(s.lists.map(l => [l.id, l.name, l.text]), [['t1', 'Voyage', 'passeport']]);
  assert.deepStrictEqual(Core.migrate(JSON.parse(JSON.stringify(s))), s);
});
test('contenu déchiffré d’une ancienne check-liste protégée → mémo à puces', () => {
  assert.strictEqual(Core.cleanData('divers', { cols: 2, items: [{ id: 'a', t: 'secret', done: false }] }).html, '<div data-ck="0" data-cols="2">secret</div>');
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
test('ajouts : puces, fenêtres, vocaux et liens conservés ; valeurs et adresses douteuses retirées', () => {
  const h = '<div data-ck="1" data-del="1" data-col="3"><a href="https://exemple.fr/?a=1&amp;b=2">lien</a></div><div data-fold="1" data-bg="2" data-shut="1" class="dec shut" contenteditable="false"><div>x <span data-voc="abc12" data-dur="4" contenteditable="false">vocal</span></div></div>';
  const c = Core.cleanHtml(h);
  assert.strictEqual(c, '<div data-ck="1" data-del="1" data-col="3"><a href="https://exemple.fr/?a=1&amp;b=2">lien</a></div><div data-fold="1" data-bg="2" data-shut="1"><div>x <span data-voc="abc12" data-dur="4">vocal</span></div></div>');
  assert.strictEqual(Core.cleanHtml(c), c);
  assert.strictEqual(Core.htmlText(c), 'lien\nx vocal');
  const bad = Core.cleanHtml('<a href="javascript:alert(1)" onclick="x()">a</a><div data-ck="9" data-bg="url(x)" data-voc="a">b</div><span data-voc="a b">c</span>');
  assert.strictEqual(bad, '<a>a</a><div>b</div><span>c</span>');
});
test('ajouts : un texte qui ne contient qu’une puce vide garde sa mise en forme ; ses sons sont retrouvés', () => {
  const html = '<div data-ck="0"><br></div>';
  assert.strictEqual(Core.migrate({ notes: [note({ data: { text: '', html } })] }).notes[0].data.html, html);
  const x = Core.migrate({ notes: [note({ data: { text: 'vocal', html: '<span data-voc="s1">vocal</span>' } })] }).notes[0];
  assert.deepStrictEqual(Core.audioIds(x), ['s1']);
});
test('document protégé : jamais de contenu en clair, option gardée, effacé à échéance', () => {
  const lock = { enc: { iv: 'AAAA', ct: 'BBBB' }, kid: 'k', aud: ['s1', 's1', 'x y'] };
  const x = Core.migrate({ notes: [note({ lock, ask: true, data: { text: 'secret' } })] }).notes[0];
  assert.deepStrictEqual([x.data.text, x.lock.aud, x.ask], ['', ['s1'], true]);
  assert.deepStrictEqual(Core.audioIds(x), ['s1']);
  const gone = Core.expireNote(x);
  assert.deepStrictEqual([gone.lock, gone.ask], [undefined, undefined]);
});
test('anciennes fiches de mots de passe : mémos protégés du « Coffre principal », rien n’est perdu', () => {
  const enc = { iv: 'AAAA', ct: 'BBBB' };
  const old = { vault: { salt: 'QUJD', check: enc, updatedAt: 4, hint: 'chat' }, notes: [note({ type: 'password', ask: true, data: { enc, kid: 'QUJD' } }), note({ id: 'a2', type: 'password', data: { enc } }), note({ id: 'a3', type: 'password', data: { enc: null, kid: '' } })] };
  const s = Core.migrate(old);
  assert.deepStrictEqual([s.vaults.length, s.vaults[0].name, s.vaults[0].salt, s.vaults[0].hint, s.vault], [1, 'Coffre principal', 'QUJD', 'chat', undefined]);
  assert.deepStrictEqual(s.notes.map(n => [n.type, n.lock && n.lock.kid, !!n.ask]), [['divers', 'QUJD', true], ['divers', 'QUJD', false], ['divers', undefined, false]]);
  assert.deepStrictEqual(Core.migrate(JSON.parse(JSON.stringify(s))), s);
  assert.strictEqual(Core.merge(s, Core.migrate(old)).vaults.length, 1);
});
test('contenu déchiffré d’une ancienne fiche → texte d’un mémo', () => {
  const d = Core.cleanData('divers', { items: [{ id: 'e1', site: 'banque', login: 'moi', pwd: 'p@ss', tip: 'chat', note: '' }, { id: 'e2', site: '', pwd: 'x' }] });
  assert.strictEqual(d.text, 'banque\nIdentifiant : moi\nMot de passe : p@ss\nIndice : chat\n\n(sans nom)\nMot de passe : x');
});
test('mot de passe propre à un document : gardé avec son indice, il fixe le kid', () => {
  const own = { salt: 'REVG', iter: 310000, check: { iv: 'AAAA', ct: 'BBBB' }, hint: ' chien ', intrus: 1 };
  const x = Core.migrate({ notes: [note({ lock: { enc: { iv: 'AAAA', ct: 'BBBB' }, kid: 'autre', own } })] }).notes[0];
  assert.deepStrictEqual([x.lock.kid, x.lock.own.hint, x.lock.own.intrus], ['REVG', 'chien', undefined]);
});
test('adresses web : un port est accepté ; une adresse refusée à l’import reste dans la note', () => {
  assert.strictEqual(Core.safeUrl('monsite.fr:8080/x'), 'https://monsite.fr:8080/x');
  assert.strictEqual(Core.safeUrl('mailto:a@b.fr'), '');
  assert.strictEqual(Core.safeUrl('javascript:alert(1)'), '');
  const it = Core.migrate({ notes: [note({ type: 'links', data: { items: [{ id: 'a', url: 'mailto:a@b.fr', note: 'n' }] } })] }).notes[0].data.items[0];
  assert.deepStrictEqual([it.url, it.note], ['', 'n\nAdresse non reconnue : mailto:a@b.fr']);
  const again = Core.migrate({ notes: [note({ type: 'links', data: { items: [it] } })] }).notes[0].data.items[0];
  assert.strictEqual(again.note, it.note);
});
test('Mes mots de passe : rien en clair, suppression sans contenu, coffre « perso » redemandé par défaut', () => {
  const enc = { iv: 'AAAA', ct: 'BBBB' };
  const s = Core.migrate({ secrets: [{ id: 's1', updatedAt: 1, enc, kid: 'QUJD', pwd: 'clair' }, { id: 's2', updatedAt: 2, deletedAt: 2, enc, kid: 'QUJD' }, { id: 's3', updatedAt: 1 }],
    vaults: [{ id: 'perso', updatedAt: 1, name: 'Mes mots de passe', salt: 'QUJD', check: enc }] });
  assert.deepStrictEqual(s.secrets, [{ id: 's1', updatedAt: 1, enc, kid: 'QUJD' }, { id: 's2', updatedAt: 2, deletedAt: 2 }]);
  assert.strictEqual(s.vaults[0].ask, true);
  assert.strictEqual(Core.migrate({ vaults: [{ ...s.vaults[0], ask: false }] }).vaults[0].ask, false);
  const newer = Core.migrate({ secrets: [{ id: 's1', updatedAt: 5, deletedAt: 5 }] });
  assert.ok(Core.merge(s, newer).secrets.find(x => x.id === 's1').deletedAt);
});

test('double vérification : gardée sur le coffre « perso » seulement, et jamais sans code de secours', () => {
  const enc = { iv: 'AAAA', ct: 'BBBB' }, c = (id, mfa) => Core.migrate({ vaults: [{ id, updatedAt: 1, name: 'x', salt: 'QUJD', check: enc, mfa }] }).vaults[0];
  const good = { mail: 'a@b.fr', creds: [{ id: 'QUJD', rp: 'exemple.fr', x: 1 }, { id: '<script>', rp: 'x' }], both: 1, grace: 24, rec: { salt: 'QUJD', hash: 'REVG' }, intrus: 1 };
  assert.deepStrictEqual(c('perso', good).mfa, { mail: 'a@b.fr', creds: [{ id: 'QUJD', rp: 'exemple.fr' }], both: true, grace: 24, rec: { salt: 'QUJD', hash: 'REVG' } });
  assert.strictEqual(c('perso', { ...good, rec: null }).mfa, undefined);
  assert.strictEqual(c('perso', { ...good, mail: 'pas un mail', creds: [] }).mfa, undefined);
  assert.strictEqual(c('k1', good).mfa, undefined);
});

test('puces colorées et numéro de départ : attributs gardés, valeurs contrôlées', () => {
  const h = '<ol start="5"><li data-col="2">a</li></ol><div data-ck="0" data-col="1" style="color:#d32f2f;--pc:red">b</div>';
  assert.strictEqual(Core.cleanHtml(h), '<ol start="5"><li data-col="2">a</li></ol><div data-ck="0" data-col="1" style="color:#d32f2f">b</div>');
  assert.strictEqual(Core.cleanHtml('<ol start="x&quot;"><li data-col="9">a</li></ol>'), '<ol><li>a</li></ol>');
});

test('couleur propre à une note : gardée si valide, absente sinon, effacée avec la note', () => {
  const g = o => Core.migrate({ notes: [note(o)] }).notes[0];
  assert.strictEqual(g({ color: '#2E9E5B' }).color, '#2e9e5b');
  assert.strictEqual(g({ color: 'red' }).color, undefined);
  assert.strictEqual(g({ color: 'url(x)' }).color, undefined);
  assert.strictEqual(g({}).color, undefined);
  assert.strictEqual(g({ color: '#2e9e5b', colorAt: 123.4 }).colorAt, 123);
  assert.strictEqual(g({ colorAt: -5 }).colorAt, undefined);
  assert.strictEqual(Core.expireNote(g({ color: '#2e9e5b', keep: 'eph', until: 5 })).color, undefined);
});

test('options déployées à l\'ouverture : trois indicateurs 0/1, absent si rien n\'est déployé', () => {
  const g = o => Core.migrate({ notes: [note(o)] }).notes[0];
  assert.strictEqual(g({ open: '101' }).open, '101');
  assert.strictEqual(g({ open: '000' }).open, undefined);
  assert.strictEqual(g({ open: '12x' }).open, undefined);
  assert.strictEqual(g({}).open, undefined);
  assert.strictEqual(Core.expireNote(g({ open: '110', keep: 'eph', until: 5 })).open, undefined);
  const l = Core.migrate({ lists: [{ id: 'm1', kind: 'template', name: 'L', text: 'x', open: '011' }] }).lists[0];
  assert.strictEqual(l.open, '011');
});

test('numéro de la version Développement : celui d\'en ligne + 1, puis « .dev »', () => {
  assert.strictEqual(Core.devVersion('1.2.14'), '1.2.15.dev');
  assert.strictEqual(Core.devVersion('1.2.9'), '1.2.10.dev');
  assert.strictEqual(Core.devVersion('2.0'), '2.1.dev');
  assert.strictEqual(Core.nextVersion('beta'), 'beta.1');
});

test('le bouton « + listing » (data-ls) est conservé, un faux est nettoyé', () => {
  assert.ok(Core.cleanHtml('<div>a <span data-ls="1">＋ listing</span></div>').includes('data-ls="1"'));
  assert.ok(!Core.cleanHtml('<div><span data-ls="x" onclick="1">＋</span></div>').includes('data-ls'));
  assert.ok(Core.hasWidget('<div><span data-ls="1">＋ listing</span></div>'));
});


console.log(`\n${n} tests réussis.`);
