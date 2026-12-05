/* Annuler / rétablir (les deux flèches de la bande sous la barre du haut) : historique par page modifiable (note ou liste type),
 * gardé en mémoire tant que l'appli est ouverte. Une étape = une action, ou une saisie suivie d'une courte pause.
 * Note protégée par mot de passe : on garde ses versions CHIFFRÉES, jamais son contenu en clair. */
'use strict';

const Hist = (() => {
  const MAX = 100, PAUSE = 600;
  const FIELDS = { n: ['title', 'data', 'lock'], l: ['name', 'items', 'cols'] };
  const stacks = new Map();   // clé ('n:<id>' | 'l:<id>') → { list: [versions en JSON], pos }
  let pending = '', timer = 0;

  /** Clé de la page affichée ('' : rien à annuler ici). */
  function target() {
    const r = parseRoute();
    if (r.name === 'note') {
      const n = noteById(r.id);
      return n && !(n.lock && needsPassword(n)) ? 'n:' + r.id : '';   // écran verrouillé : rien à annuler
    }
    if (r.name === 'modele') return templateById(r.id) ? 'l:' + r.id : '';
    return '';
  }
  const item = key => (key[0] === 'n' ? noteById(key.slice(2)) : templateById(key.slice(2)));
  const snap = key => { const x = item(key); return x ? JSON.stringify(Object.fromEntries(FIELDS[key[0]].map(f => [f, x[f] === undefined ? null : x[f]]))) : null; };

  function refresh() {
    const key = target(), st = stacks.get(key), typing = !!key && pending === key;
    $('#h-undo').disabled = !(st && (st.pos > 0 || typing));
    $('#h-redo').disabled = !(st && !typing && st.pos < st.list.length - 1);
  }
  /** Enregistre tout de suite la modification en attente. */
  function commit() {
    clearTimeout(timer);
    const key = pending; pending = '';
    const st = stacks.get(key), s = st && snap(key);
    if (s && s !== st.list[st.pos]) {
      st.list.length = st.pos + 1; st.list.push(s);
      if (st.list.length > MAX) st.list.shift();
      st.pos = st.list.length - 1;
    }
    refresh();
  }
  /** Appelé après chaque rendu : une page dont le contenu a changé sans nous (synchro, import…) repart d'un historique vide. */
  function open() {
    commit();
    const key = target(), s = key && snap(key), st = stacks.get(key);
    if (s && (!st || st.list[st.pos] !== s)) stacks.set(key, { list: [s], pos: 0 });
    refresh();
  }
  function forget(key) { if (pending === key) { clearTimeout(timer); pending = ''; } stacks.delete(key); }
  function clear() { clearTimeout(timer); pending = ''; stacks.clear(); }

  function go(dir) {
    commit();
    const key = target(), st = stacks.get(key), x = key && item(key);
    if (!st || !x || !st.list[st.pos + dir]) return;
    st.pos += dir;
    for (const [f, v] of Object.entries(JSON.parse(st.list[st.pos]))) { if (v === null) delete x[f]; else x[f] = v; }
    touch(x); save();
    // on redessine sans faire remonter la page, et on rend la main à la même zone de texte
    const editors = $$('#app .rte'), at = editors.indexOf(document.activeElement), y = window.scrollY, by = document.body.scrollTop;
    render();
    st.list[st.pos] = snap(key) || st.list[st.pos]; stacks.set(key, st); refresh();   // le rendu a pu remettre la page en forme : l'historique reste valable
    document.body.scrollTop = by; if (y) window.scrollTo(0, y);
    const ed = at >= 0 && $$('#app .rte')[at];
    if (ed) { ed.focus({ preventScroll: true }); const s = getSelection(); s.selectAllChildren(ed); s.collapseToEnd(); }
  }

  saveHooks.push(() => {
    const key = target(); if (!key) return;
    if (pending && pending !== key) commit();
    pending = key; clearTimeout(timer); timer = setTimeout(commit, PAUSE); refresh();
  });
  $('#h-undo').onclick = () => go(-1);
  $('#h-redo').onclick = () => go(1);

  return { target, open, commit, forget, clear, undo: () => go(-1), redo: () => go(1) };
})();
