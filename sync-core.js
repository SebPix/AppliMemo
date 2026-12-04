/* AppliMémo — synchronisation : logique pure (sans DOM ni Firebase), testée par tests/sync.test.js.
 *
 * Chaque élément est synchronisé séparément, sous une clé : n_<id> (note), l_<id> (version / liste type), c_<id> (classeur),
 * plus « vault » (paramètres du coffre) et « extras » (notes Améliorations).
 *  - Éléments : seuls les horodatages décident (la version la plus récente gagne) ; à horodatage égal, rien n'est échangé.
 *  - Coffre et extras n'ont pas d'horodatage fiable : fusion « à trois » avec la dernière valeur synchronisée (base). */
(function (root) {
  'use strict';
  const Core = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;
  const KINDS = { n: 'notes', l: 'lists', c: 'binders' };
  const clone = x => JSON.parse(JSON.stringify(x));
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x));
  const same = (a, b) => stable(a) === stable(b);

  /* ---------- Éléments ---------- */
  /** état → Map(clé → élément) */
  function split(state) {
    const m = new Map();
    for (const [p, f] of Object.entries(KINDS)) for (const x of state[f]) m.set(p + '_' + x.id, x);
    return m;
  }
  /** Texte JSON reçu → élément nettoyé par Core.migrate (comme un fichier importé) ; null s'il est invalide. */
  function decode(key, json) {
    if (!/^[nlc]_/.test(key)) return null;
    let raw; try { raw = JSON.parse(json); } catch (e) { return null; }
    if (!raw || typeof raw !== 'object') return null;
    const f = KINDS[key[0]];
    return Core.migrate({ [f]: [raw] })[f].find(x => x.id === key.slice(2)) || null;
  }
  /** Empreinte d'un élément. */
  const sig = (key, e) => (e ? String(e.updatedAt) : '');
  /** Fusion d'un élément ; à horodatage égal la version distante gagne. */
  function mergeEntity(key, local, remote) {
    if (!local) return remote ? clone(remote) : null;
    if (!remote) return clone(local);
    return clone(local.updatedAt > remote.updatedAt ? local : remote);
  }
  /** → { push : à envoyer, pull : à appliquer ici } (Map clé → élément fusionné). */
  function reconcile(state, remote) {
    const local = split(state), push = new Map(), pull = new Map();
    for (const key of new Set([...local.keys(), ...remote.keys()])) {
      const l = local.get(key), r = remote.get(key), m = mergeEntity(key, l, r);
      if (!r || sig(key, m) !== sig(key, r)) push.set(key, m);
      if (!l || sig(key, m) !== sig(key, l)) pull.set(key, m);
    }
    return { push, pull };
  }
  /** Applique des éléments reçus dans l'état (modifié en place). */
  function apply(state, pull) {
    for (const [key, e] of pull) {
      const list = state[KINDS[key[0]]], i = list.findIndex(x => x.id === key.slice(2));
      if (i < 0) list.push(clone(e)); else list[i] = clone(e);
    }
  }

  /* ---------- Coffre ---------- */
  const vsig = v => (v ? v.salt + ':' + v.updatedAt : '');
  /** undefined : jamais envoyé ; null : effacé ; sinon les paramètres du coffre. */
  function decodeVault(json) {
    if (json === undefined) return undefined;
    try { return Core.migrate({ vault: JSON.parse(json) }).vault; } catch (e) { return null; }
  }
  /** Notes chiffrées avec le coffre local et pas (encore) envoyées : les perdre de vue les rendrait illisibles. */
  const ownSecrets = (state, remote) => !!state.vault && state.notes.some(n => {
    if (n.type !== 'password' || n.deletedAt || !n.data.enc || (n.data.kid && n.data.kid !== state.vault.salt)) return false;
    const r = remote.get('n_' + n.id);
    return !r || r.updatedAt < n.updatedAt;
  });
  /** → 'same' | 'push' | 'pull' | 'conflict'. base : vsig() lors du dernier échange (undefined : jamais). */
  function vaultStep(base, local, remote, own) {
    if (remote === undefined) return local ? 'push' : 'same';
    const l = vsig(local), r = vsig(remote);
    if (l === r) return 'same';
    let dir;
    if (base !== undefined && l === base) dir = 'pull';
    else if (base !== undefined && r === base) dir = 'push';
    else if (!local) dir = 'pull';
    else if (!remote) dir = 'push';
    else if (local.salt === remote.salt) dir = local.updatedAt > remote.updatedAt ? 'push' : 'pull';
    else dir = 'pull';   // deux coffres différents : celui déjà synchronisé fait foi
    if (dir === 'pull' && own && local && (!remote || local.salt !== remote.salt)) return remote ? 'conflict' : 'push';
    return dir;
  }

  /* ---------- Extras : notes Améliorations (par page) ---------- */
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const escHtml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  function cleanExtras(x) {
    const notes = {};
    for (const [k, v] of Object.entries(obj(obj(x).notes))) {
      if (k.length > 300 || k === '__proto__' || !v || typeof v.t !== 'string' || !v.t.trim()) continue;
      const t = v.t.slice(0, 100000), h = typeof v.h === 'string' ? Core.cleanHtml(v.h) : '';
      notes[k] = { t, h: h && Core.richOK(h, t) ? h : '' };
    }
    return { notes };
  }
  function decodeExtras(json) {
    if (json === undefined) return undefined;
    try { return cleanExtras(JSON.parse(json)); } catch (e) { return undefined; }
  }
  /** Valeur simple : le côté qui a changé l'emporte ; si les deux ont changé, `both` tranche (une suppression cède). */
  function val3(b, l, r, both) {
    if (same(l, r)) return l;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    return l === undefined ? r : r === undefined ? l : both(l, r);
  }
  function bothNotes(l, r) {   // deux textes différents pour la même page : on garde les deux, à la suite
    if (l.t.includes(r.t)) return l;
    if (r.t.includes(l.t)) return r;
    const t = r.t.replace(/\s+$/, '') + '\n\n' + l.t;
    const h = r.h || l.h ? Core.cleanHtml((r.h || escHtml(r.t.replace(/\s+$/, ''))) + '<br><br>' + (l.h || escHtml(l.t))) : '';
    return { t, h: h && Core.richOK(h, t) ? h : '' };
  }
  function mergeExtras(base, local, remote) {
    const b = base && base.notes, notes = {};
    for (const k of [...new Set([...Object.keys(remote.notes), ...Object.keys(local.notes)])].sort()) {
      const v = val3(b ? b[k] : undefined, local.notes[k], remote.notes[k], bothNotes);
      if (v !== undefined) notes[k] = v;
    }
    return { notes };
  }

  const SyncCore = { same, split, decode, sig, mergeEntity, reconcile, apply, vsig, decodeVault, ownSecrets, vaultStep, cleanExtras, decodeExtras, mergeExtras };
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncCore;
  else root.SyncCore = SyncCore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
