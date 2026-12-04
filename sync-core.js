/* AppliMémo — synchronisation : logique pure (sans DOM ni Firebase), testée par tests/sync.test.js.
 *
 * Chaque élément est synchronisé séparément, sous une clé : d_<date> (journée), n_<id> (note), t_<id> (ancienne tâche),
 * l_<id> (version / liste type), plus « vault » (paramètres du coffre) et « extras » (Planning, Améliorations,
 * thématiques, durées par niveau).
 *  - Éléments : seuls les horodatages décident (la version la plus récente gagne, bloc par bloc dans une journée) ;
 *    à horodatage égal, rien n'est échangé.
 *  - Coffre et extras n'ont pas d'horodatage fiable : fusion « à trois » avec la dernière valeur synchronisée (base). */
(function (root) {
  'use strict';
  const Core = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;
  const KINDS = { n: 'notes', t: 'todos', l: 'lists' };
  const DAY0 = '2000-01-01';   // « journée courante » factice exigée par Core, sans effet ici
  const clone = x => JSON.parse(JSON.stringify(x));
  const stable = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map(i => [i, x[i]])) : x));
  const same = (a, b) => stable(a) === stable(b);

  /* ---------- Éléments ---------- */
  const emptyDay = d => !d.updatedAt && !d.subtitle && !d.blocs.length;   // journée simplement ouverte : rien à envoyer
  /** état → Map(clé → élément) */
  function split(state) {
    const m = new Map();
    for (const [date, d] of Object.entries(state.days)) if (!emptyDay(d)) m.set('d_' + date, d);
    for (const [p, f] of Object.entries(KINDS)) for (const x of state[f]) m.set(p + '_' + x.id, x);
    return m;
  }
  function fragment(key, e) {
    const s = Core.emptyState(DAY0), c = clone(e);
    if (key[0] === 'd') s.days[key.slice(2)] = c; else s[KINDS[key[0]]] = [c];
    return s;
  }
  const pick = (key, s) => (key[0] === 'd' ? s.days[key.slice(2)] : s[KINDS[key[0]]].find(x => x.id === key.slice(2))) || null;
  /** Texte JSON reçu → élément nettoyé par Core.migrate (comme un fichier importé) ; null s'il est invalide. */
  function decode(key, json) {
    if (!/^[dntl]_/.test(key)) return null;
    let raw; try { raw = JSON.parse(json); } catch (e) { return null; }
    if (!raw || typeof raw !== 'object') return null;
    return pick(key, Core.migrate(key[0] === 'd' ? { days: { [key.slice(2)]: raw } } : { [KINDS[key[0]]]: [raw] }, DAY0));
  }
  /** Empreinte des horodatages d'un élément. */
  function sig(key, e) {
    if (!e) return '';
    return key[0] === 'd' ? e.updatedAt + '|' + e.blocs.map(b => b.id + ':' + b.updatedAt).sort().join(',') : String(e.updatedAt);
  }
  /** Fusion d'un élément ; à horodatage égal la version distante gagne. `first` : tout premier échange de cet appareil. */
  function mergeEntity(key, local, remote, first) {
    if (!local) return remote ? clone(remote) : null;
    if (!remote) return clone(local);
    const out = pick(key, Core.merge(fragment(key, remote), fragment(key, local), DAY0));
    // « anciennes tâches » : chaque appareil a pu créer sa note sous le même identifiant, avec des tâches différentes
    if (first && key === 'n_legacy-todos' && !local.deletedAt && !remote.deletedAt) {
      const ids = new Set(out.data.items.map(i => i.id));
      const more = [...local.data.items, ...remote.data.items].filter(i => !ids.has(i.id) && ids.add(i.id));
      if (more.length) { out.data.items.push(...clone(more)); out.updatedAt = Math.max(local.updatedAt, remote.updatedAt) + 1; }
    }
    return out;
  }
  /** → { push : à envoyer, pull : à appliquer ici } (Map clé → élément fusionné). */
  function reconcile(state, remote, first) {
    const local = split(state), push = new Map(), pull = new Map();
    for (const key of new Set([...local.keys(), ...remote.keys()])) {
      const l = local.get(key), r = remote.get(key), m = mergeEntity(key, l, r, first);
      if (!r || sig(key, m) !== sig(key, r)) push.set(key, m);
      if (!l || sig(key, m) !== sig(key, l)) pull.set(key, m);
    }
    return { push, pull };
  }
  /** Applique des éléments reçus dans l'état (modifié en place). Renvoie les dates des journées touchées. */
  function apply(state, pull) {
    const days = [];
    for (const [key, e] of pull) {
      const id = key.slice(2);
      if (key[0] === 'd') { state.days[id] = clone(e); days.push(id); }
      else {
        const list = state[KINDS[key[0]]], i = list.findIndex(x => x.id === id);
        if (i < 0) list.push(clone(e)); else list[i] = clone(e);
      }
    }
    return days;
  }

  /* ---------- Coffre ---------- */
  const vsig = v => (v ? v.salt + ':' + v.updatedAt : '');
  /** undefined : jamais envoyé ; null : effacé ; sinon les paramètres du coffre. */
  function decodeVault(json) {
    if (json === undefined) return undefined;
    try { return Core.migrate({ vault: JSON.parse(json) }, DAY0).vault; } catch (e) { return null; }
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

  /* ---------- Extras : Planning, Améliorations, thématiques, durées par niveau ---------- */
  const ISO = /^\d{4}-\d{2}-\d{2}$/;
  const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
  const escHtml = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
  function cleanExtras(x) {
    x = obj(x);
    const notes = {}, levelDays = {};
    for (const [k, v] of Object.entries(obj(x.notes))) {
      if (k.length > 300 || k === '__proto__' || !v || typeof v.t !== 'string' || !v.t.trim()) continue;
      const t = v.t.slice(0, 100000), h = typeof v.h === 'string' ? Core.cleanHtml(v.h) : '';
      notes[k] = { t, h: h && Core.richOK(h, t) ? h : '' };
    }
    for (const [k, v] of Object.entries(obj(x.levelDays))) if (/^[a-z]{1,20}$/.test(k) && Number.isFinite(v) && v >= 0 && v <= 3650) levelDays[k] = Math.round(v);
    return {
      planDates: [...new Set((Array.isArray(x.planDates) ? x.planDates : []).filter(d => typeof d === 'string' && ISO.test(d)))].sort(),
      planName: typeof x.planName === 'string' ? x.planName.trim().slice(0, 80) : '',
      notes, levelDays,
      themes: Array.isArray(x.themes) ? [...new Set(x.themes.filter(t => typeof t === 'string' && t.trim()).map(t => t.slice(0, 40)))] : null,
    };
  }
  function decodeExtras(json) {
    if (json === undefined) return undefined;
    try { return cleanExtras(JSON.parse(json)); } catch (e) { return undefined; }
  }
  /** Ensembles : un élément présent d'un seul côté a été ajouté (absent de la base) ou retiré par l'autre (présent dans la base). */
  function set3(base, l, r) {
    const B = new Set(base || []), L = new Set(l), R = new Set(r);
    return [...new Set([...r, ...l])].filter(v => (L.has(v) && R.has(v)) || !B.has(v));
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
  function map3(b, l, r, both) {
    const out = {};
    for (const k of [...new Set([...Object.keys(r), ...Object.keys(l)])].sort()) {
      const v = val3(b ? b[k] : undefined, l[k], r[k], both);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  function mergeExtras(base, local, remote) {
    const b = base || null;
    return {
      planDates: set3(b && b.planDates, local.planDates, remote.planDates).sort(),
      planName: val3(b ? b.planName : '', local.planName, remote.planName, (l, r) => r || l),
      notes: map3(b && b.notes, local.notes, remote.notes, bothNotes),
      levelDays: map3(b && b.levelDays, local.levelDays, remote.levelDays, (l, r) => r),
      themes: !local.themes ? remote.themes : !remote.themes ? local.themes : set3(b && b.themes, local.themes, remote.themes),
    };
  }

  const SyncCore = { same, split, decode, sig, mergeEntity, reconcile, apply, vsig, decodeVault, ownSecrets, vaultStep, cleanExtras, decodeExtras, mergeExtras };
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncCore;
  else root.SyncCore = SyncCore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
