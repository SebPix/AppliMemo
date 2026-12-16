/* AppliMémo — synchronisation : logique pure (sans DOM ni Firebase), testée par tests/sync.test.js.
 *
 * Chaque élément est synchronisé séparément, sous une clé : n_<id> (note), l_<id> (version / liste type), c_<id> (classeur),
 * k_<id> (coffre-fort), s_<id> (élément chiffré de « Mes mots de passe »), plus « extras » (notes Améliorations) et « reglages » (réglages Google Agenda ; le thème et le verrouillage
 * restent propres à chaque appareil). Les sons sont à part (voir sync.js). Un ancien document « vault » (coffre unique) est lu comme un coffre-fort.
 *  - Éléments : seuls les horodatages décident (la version la plus récente gagne) ; à horodatage égal, rien n'est échangé.
 *    Un coffre-fort garde en plus les anciens mots de passe de la version écartée (Core.mergeCoffre).
 *  - Extras : pas d'horodatage fiable : fusion « à trois » avec la dernière valeur synchronisée (base).
 */
(function (root) {
  'use strict';
  const Core = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.Core;
  const KINDS = { n: 'notes', l: 'lists', c: 'binders', k: 'vaults', s: 'secrets' };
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
    if (!/^[nlcks]_/.test(key)) return null;
    let raw; try { raw = JSON.parse(json); } catch (e) { return null; }
    if (!raw || typeof raw !== 'object') return null;
    const f = KINDS[key[0]];
    return Core.migrate({ [f]: [raw] })[f].find(x => x.id === key.slice(2)) || null;
  }
  /** Date du choix de la couleur d'une note (0 : jamais choisie). Une couleur sans date (version d'avant) compte pour « 1 » : elle l'emporte sur l'absence de couleur. */
  const colorAt = e => e.colorAt || (e.color ? 1 : 0);
  /** Empreinte d'un élément (pour une note : aussi la date de sa couleur). */
  const sig = (key, e) => (e ? String(e.updatedAt) + (key[0] === 'n' ? '/' + colorAt(e) : '') : '');
  /** Fusion d'un élément ; à horodatage égal la version distante gagne.
   *  Une note : la version la plus récente l'emporte, SAUF pour sa couleur, qui vient de la version où elle a été choisie en dernier
   *  (un autre changement, une horloge en avance ou une ancienne version ne l'effacent plus). */
  function mergeEntity(key, local, remote) {
    if (!local) return remote ? clone(remote) : null;
    if (!remote) return clone(local);
    if (key[0] === 'k') return clone(Core.mergeCoffre(local, remote));
    const win = local.updatedAt > remote.updatedAt ? local : remote, lose = win === local ? remote : local, m = clone(win);
    if (key[0] === 'n' && !m.deletedAt && !lose.deletedAt && colorAt(lose) > colorAt(win)) {
      if (lose.color) m.color = lose.color; else delete m.color;
      if (lose.colorAt) m.colorAt = lose.colorAt; else delete m.colorAt;
    }
    return m;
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

  /** Ancien document « vault » (coffre unique) → [clé, coffre-fort] ; null s'il est absent ou invalide. */
  function decodeLegacyVault(json) {
    let c = null; try { c = Core.legacyCoffre(JSON.parse(json)); } catch (e) { /* invalide */ }
    return c ? ['k_' + c.id, c] : null;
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

  /* ---------- Réglages partagés (Google Agenda) ---------- */
  const DEFAULTS = { gmail: '', gClient: '', gCal: 'primary', gTitleOnly: true };
  /** Couleurs par organisateur : { adresse : colorId de Google, '' si retirée }. */
  const cleanOrg = x => Object.fromEntries(Object.entries(obj(x)).filter(([k, v]) => k && k.length <= 200 && k !== '__proto__' && typeof v === 'string' && /^([1-9]|1[01])?$/.test(v)).slice(0, 500));
  function cleanSettings(x) {
    x = obj(x);
    const s = (v, d) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 200) : d);
    return { gmail: Core.validEmail(x.gmail) ? x.gmail.slice(0, 200) : '', gClient: s(x.gClient, ''), gCal: s(x.gCal, 'primary'), gTitleOnly: x.gTitleOnly !== false, calOrg: cleanOrg(x.calOrg) };
  }
  function decodeSettings(json) {
    if (json === undefined) return undefined;
    try { return cleanSettings(JSON.parse(json)); } catch (e) { return undefined; }
  }
  /** Réglage par réglage : le côté qui a changé gagne ; sans repère, une valeur saisie l'emporte sur la valeur d'origine.
   *  localFirst : si les deux sont saisies, garder celle d'ici. */
  function mergeSettings(base, local, remote, localFirst) {
    const calOrg = {}, was = (base && base.calOrg) || {}, here = local.calOrg || {}, there = remote.calOrg || {};
    for (const k of Object.keys({ ...there, ...here }).sort()) {   // organisateur par organisateur ; absent d'un côté (ancienne version) : rien n'est retiré
      const l = here[k], r = there[k];
      calOrg[k] = l === undefined ? r : r === undefined || l === r ? l : l === was[k] ? r : r === was[k] ? l : localFirst ? l : r;
    }
    const simple = Object.fromEntries(Object.keys(DEFAULTS).map(k => {
      const l = local[k], r = remote[k], b = base && base[k];
      if (l === r) return [k, l];
      if (base && l === b) return [k, r];
      if (base && r === b) return [k, l];
      if (l === DEFAULTS[k]) return [k, r];
      if (r === DEFAULTS[k]) return [k, l];
      return [k, localFirst ? l : r];
    }));
    return { ...simple, calOrg };
  }

  const SyncCore = { cleanSettings, decodeSettings, mergeSettings, same, split, decode, sig, mergeEntity, reconcile, apply, decodeLegacyVault, cleanExtras, decodeExtras, mergeExtras };
  if (typeof module !== 'undefined' && module.exports) module.exports = SyncCore;
  else root.SyncCore = SyncCore;
})(typeof globalThis !== 'undefined' ? globalThis : self);
