/* AppliMémo — cœur des données (pur, sans DOM) : nettoyage, fusion, durée de conservation, hashtags.
 *
 * Modèle (v4) :
 *   notes : mémos typés. divers = « Mémos » ; checklist et liste = rubrique « Liste » ;
 *           les autres types : password, ecritures, birthdays, links, emails, places, voice.
 *   binders : classeurs { name, parent, color, icon } (un classeur peut en contenir d'autres) ; une note peut en avoir plusieurs (note.binders = [id, …]).
 *   lists : listes types (kind 'template') et versions archivées (kind 'version') de check-listes.
 *   vault : paramètres de chiffrement du coffre à mots de passe (jamais le mot de passe lui-même).
 * Chaque élément porte id, updatedAt (ms) et, s'il est supprimé, deletedAt (« pierre tombale »)
 * pour que la suppression se propage à la fusion. La version la plus récente de chaque id gagne.
 * Conservation d'une note : sans limite (rien) · keep:'eph' (24 h) · keep:'date' ; until = instant (ms) de suppression.
 * Les # (hashtags) ne sont pas stockés : ils sont déduits du texte des notes. */
(function (root) {
  'use strict';
  const SCHEMA = 4;
  const TYPES = ['divers', 'checklist', 'liste', 'password', 'ecritures', 'birthdays', 'links', 'emails', 'places', 'voice'];
  const KEEPS = ['never', 'eph', 'date'];
  const EPH_MS = 24 * 36e5;
  const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
  const B64_RE = /^[A-Za-z0-9+/]*={0,2}$/;

  const isId = v => typeof v === 'string' && ID_RE.test(v);   // ID_RE.test(undefined) serait vrai (« undefined »)
  const str = (v, max = 200000) => (typeof v === 'string' ? v.slice(0, max) : '');
  const num = v => (Number.isFinite(+v) ? +v : 0);
  const arr = v => (Array.isArray(v) ? v : []);
  const obj = v => (v && typeof v === 'object' ? v : {});
  const int = (v, min, max) => { const n = parseInt(v, 10); return n >= min && n <= max ? n : null; };
  const cols = v => ([1, 2, 3].includes(+v) ? +v : 2);

  /** Adresse web sûre (http/https uniquement) ; ajoute https:// si besoin ; '' si refusée. */
  function safeUrl(u) {
    u = str(u, 2000).trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) { if (/\s/.test(u) || !u.includes('.')) return ''; u = 'https://' + u; }
    try { const p = new URL(u); return /^https?:$/.test(p.protocol) ? p.href : ''; } catch (e) { return ''; }
  }
  const validEmail = e => /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(e || '');

  /* ---------- Hashtags ---------- */
  const TAG_RE = /(^|[\s(,;:!?])#(\p{L}[\p{L}\p{N}_-]{0,39})/gu;
  const tagKey = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  /** Renvoie [{key,label}] sans doublon, dans l'ordre d'apparition. */
  function extractTags(text) {
    const seen = new Map();
    for (const m of String(text || '').matchAll(TAG_RE)) {
      const key = tagKey(m[2]);
      if (!seen.has(key)) seen.set(key, { key, label: m[2] });
    }
    return [...seen.values()];
  }

  /* ---------- Texte enrichi ----------
   * Les champs de texte long gardent leur texte BRUT (data.text : recherche, #thèmes, aperçus) et,
   * en plus, un champ HTML nettoyé (data.html) quand l'utilisateur a mis en forme.
   * Si le texte brut a été modifié ailleurs (html périmé), richOK() est faux et on retombe sur le texte brut. */
  const RICH_TAG = { b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', strike: 's', br: 'br', div: 'div', p: 'div', ul: 'ul', ol: 'ol', li: 'li', span: 'span', font: 'font' };
  const CSS_COLOR = /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*[01]?(\.\d+)?\s*)?\))$/i;
  const CSS_OK = {
    color: v => CSS_COLOR.test(v),
    'background-color': v => CSS_COLOR.test(v),
    'font-size': v => /^(xx-small|x-small|small|medium|large|x-large|xx-large|\d{1,3}(\.\d+)?(px|pt|em|%))$/.test(v),
    'text-align': v => /^(left|center|right|justify)$/.test(v),
    'font-weight': v => /^(bold|700|800|900)$/.test(v),
    'font-style': v => v === 'italic',
    'text-decoration': v => /^(underline|line-through|underline line-through|line-through underline)$/.test(v),
    'text-decoration-line': v => /^(underline|line-through|underline line-through|line-through underline)$/.test(v),
  };
  function richStyle(css) {
    const out = [];
    for (const decl of String(css).split(';')) {
      const i = decl.indexOf(':'); if (i < 0) continue;
      const k = decl.slice(0, i).trim().toLowerCase(), v = decl.slice(i + 1).trim().toLowerCase().replace(/\s*!important$/, '');
      if (CSS_OK[k] && CSS_OK[k](v)) out.push(`${k === 'text-decoration-line' ? 'text-decoration' : k}:${v}`);
    }
    return out.length ? ` style="${out.join(';')}"` : '';
  }
  const attrOf = (attrs, name) => { const m = new RegExp('(?:^|\\s)' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s"\'>]+))', 'i').exec(attrs); return m ? (m[1] ?? m[2] ?? m[3] ?? '') : null; };
  /** HTML d'éditeur → HTML sûr (liste blanche : gras, italique, souligné, listes, alignement, couleur, surlignage, taille). */
  function cleanHtml(h) {
    h = str(h, 400000);
    let out = '', last = 0; const stack = [];
    const text = t => { out += t.replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>/g;
    for (let m; (m = re.exec(h));) {
      text(h.slice(last, m.index)); last = re.lastIndex;
      const tag = RICH_TAG[m[2].toLowerCase()]; if (!tag) continue;
      if (m[1]) {                                              // balise fermante : on ferme jusqu'à l'ouvrante correspondante
        const k = stack.lastIndexOf(tag); if (k < 0) continue;
        while (stack.length > k) out += `</${stack.pop()}>`;
      } else if (tag === 'br') out += '<br>';
      else {
        let a = '';
        if (tag === 'font') {
          const sz = attrOf(m[3], 'size'), col = attrOf(m[3], 'color');
          if (sz !== null && /^[1-7]$/.test(sz.trim())) a += ` size="${sz.trim()}"`;
          if (col !== null && CSS_COLOR.test(col.trim())) a += ` color="${col.trim().toLowerCase()}"`;
        } else {
          let st = attrOf(m[3], 'style') || '';
          const al = attrOf(m[3], 'align'); if (al !== null && /^(left|center|right|justify)$/i.test(al.trim())) st += `;text-align:${al.trim()}`;
          a = richStyle(st.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
        }
        out += `<${tag}${a}>`; stack.push(tag);
        if (stack.length > 40) break;
      }
    }
    text(h.slice(last));
    while (stack.length) out += `</${stack.pop()}>`;
    return out;
  }
  const decodeEnt = t => t.replace(/&(nbsp|amp|lt|gt|quot|#39|#x[0-9a-f]+|#\d+);/gi, (m, e) => {
    e = e.toLowerCase();
    if (e === 'nbsp') return ' '; if (e === 'amp') return '&'; if (e === 'lt') return '<'; if (e === 'gt') return '>'; if (e === 'quot') return '"';
    const c = e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : m;
  });
  /** HTML → texte brut (une ligne par bloc / <br>), sans espace de fin. Même résultat partout : sert à détecter un html périmé. */
  function htmlText(h) {
    let out = '', line = true;                                 // line : on est en début de ligne
    const brk = () => { if (!line) { out += '\n'; line = true; } };
    const re = /<(\/?)([a-zA-Z][a-zA-Z0-9]*)[^>]*>/g; let last = 0;
    const txt = t => { t = decodeEnt(t); if (t) { out += t; line = false; } };
    h = String(h || '');
    for (let m; (m = re.exec(h));) {
      txt(h.slice(last, m.index)); last = re.lastIndex;
      const t = m[2].toLowerCase();
      if (t === 'br') { out += '\n'; line = true; }
      else if (['div', 'p', 'li', 'ul', 'ol'].includes(t)) brk();
    }
    txt(h.slice(last));
    return out.replace(/\s+$/, '');
  }
  const richOK = (html, plain) => !!html && htmlText(html) === plain;
  /** Ajoute o.html = html nettoyé seulement s'il est valide (les données sans mise en forme gardent leur forme simple). */
  const withRich = (o, html, plain) => { const h = cleanHtml(html); if (h.length <= 100000 && richOK(h, plain)) o.html = h; return o; };

  /* ---------- Normalisation ---------- */
  function base(x) {
    if (!x || typeof x !== 'object' || !isId(x.id)) return null;
    const o = { id: x.id, updatedAt: num(x.updatedAt) };
    if (x.deletedAt) o.deletedAt = num(x.deletedAt) || o.updatedAt || 1;
    return o;
  }
  const iid = (x, i) => (isId(x.id) ? x.id : 'i' + i);
  /** Ligne de check-liste ; blk : bloc de texte pleine largeur. */
  const checkRow = (x, i) => { x = obj(x); return x.blk ? { id: iid(x, i), t: str(x.t, 20000), done: !!x.done, blk: true } : { id: iid(x, i), t: str(x.t, 1000), done: !!x.done }; };
  const ITEM_NORM = {
    birthdays: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), j: int(x.j, 1, 31) || 1, m: int(x.m, 1, 12) || 1, a: int(x.a, 1000, 3000), note: str(x.note, 2000) }),
    links: (x, i) => ({ id: iid(x, i), titre: str(x.titre, 300), url: safeUrl(x.url), cat: str(x.cat, 80), note: str(x.note, 2000) }),
    emails: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), email: str(x.email, 200), cat: str(x.cat, 80), note: str(x.note, 2000) }),
    places: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), adresse: str(x.adresse, 500), cat: str(x.cat, 80), note: str(x.note, 2000) }),
    voice: (x, i) => ({ id: iid(x, i), titre: str(x.titre, 300), dur: Math.max(0, Math.min(86400, Math.round(num(x.dur)))), at: num(x.at),
      mime: /^audio\/[\w.+-]+(;[\w=.+ -]*)?$/.test(x.mime) ? str(x.mime, 60) : '', note: str(x.note, 2000) }),
  };
  /** Partie d'une « Liste » : texte mis en forme (k:'text'), bloc déployable à titre (k:'blk') ou check-liste (k:'cl'). */
  const normPart = (p, i) => {
    if (!p || typeof p !== 'object') return null;
    const id = iid(p, i);
    if (p.k === 'cl') return { id, k: 'cl', title: str(p.title, 200), items: arr(p.items).slice(0, 2000).map(checkRow), cols: cols(p.cols) };
    if (p.k === 'blk') return withRich({ id, k: 'blk', title: str(p.title, 200), text: str(p.text) }, p.html, str(p.text));
    return withRich({ id, k: 'text', text: str(p.text) }, p.html, str(p.text));
  };
  function normEnc(e) {
    return e && typeof e === 'object' && typeof e.iv === 'string' && typeof e.ct === 'string' && e.iv.length < 100 &&
      e.ct.length < 4e6 && B64_RE.test(e.iv) && B64_RE.test(e.ct) ? { iv: e.iv, ct: e.ct } : null;
  }
  /** Contenu vide d'une note de ce type. */
  function emptyData(type) {
    if (type === 'divers' || type === 'ecritures') return { text: '' };
    if (type === 'password') return { enc: null, kid: '' };
    if (type === 'liste') return { parts: [] };
    if (type === 'checklist') return { items: [], cols: 2 };
    return { items: [] };
  }
  function normData(type, d) {
    if (type === 'divers' || type === 'ecritures') return withRich({ text: str(d.text) }, d.html, str(d.text));
    if (type === 'password') return { enc: normEnc(d.enc), kid: str(d.kid, 100) };
    if (type === 'checklist') return { items: arr(d.items).map(checkRow), cols: cols(d.cols) };
    if (type === 'liste') return { parts: arr(d.parts).slice(0, 500).map(normPart).filter(Boolean) };
    return { items: arr(d.items).map((it, i) => ITEM_NORM[type](obj(it), i)) };
  }
  function normNote(x) {
    const o = base(x);
    if (!o || !TYPES.includes(x.type)) return null;
    Object.assign(o, { type: x.type, title: str(x.title, 200), fav: !!x.fav });
    if ((x.keep === 'eph' || x.keep === 'date') && num(x.until) > 0) { o.keep = x.keep; o.until = Math.round(num(x.until)); }
    else if (num(x.eph) > 0) { o.keep = 'eph'; o.until = Math.round(num(x.eph)); }   // note éphémère de la 1.1.7
    if (DATE_RE.test(x.cal)) { o.cal = x.cal; if (TIME_RE.test(x.calTime)) o.calTime = x.calTime; }   // date (et heure) dans Google Agenda
    const binders = [...new Set(arr(x.binders).filter(isId))].slice(0, 100);
    if (binders.length) o.binders = binders;
    o.data = normData(x.type, obj(x.data));
    return o;
  }
  /** Liste type ou version archivée d'une check-liste. ref : id de la check-liste (versions seulement). */
  function normList(x) {
    const o = base(x);
    if (!o || (x.scope && x.scope !== 'checklist')) return null;   // 1.1.7 : les journées et « À faire » ne sont pas reprises
    return Object.assign(o, { kind: x.kind === 'template' ? 'template' : 'version', ref: isId(x.ref) ? x.ref : '',
      name: str(x.name, 200), items: arr(x.items).slice(0, 2000).map(checkRow), cols: cols(x.cols) });
  }
  /** Couleur #rrggbb, ou ''. */
  const safeColor = v => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : '');
  /** Icône d'un classeur : un émoji (ou quelques signes), ou une petite image intégrée ; '' si refusée. */
  function safeIcon(v) {
    if (typeof v !== 'string') return '';
    if (v.startsWith('data:')) return v.length <= 80000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : '';
    v = v.trim();
    return v.length <= 16 && !/[<>&"'\s]/.test(v) ? v : '';
  }
  function normBinder(x) {
    const o = base(x);
    if (!o) return null;
    o.name = str(x.name, 80);
    if (isId(x.parent) && x.parent !== o.id) o.parent = x.parent;
    if (safeColor(x.color)) o.color = safeColor(x.color);
    if (safeIcon(x.icon)) o.icon = safeIcon(x.icon);
    return o;
  }

  /** Classeur parent effectif (map : id → classeur, supprimés compris) : le premier ancêtre encore présent ; '' au premier niveau.
   *  Un classeur supprimé laisse donc remonter ses sous-classeurs ; une boucle (deux déplacements croisés sur deux appareils)
   *  ramène au premier niveau ceux qui la forment. */
  function binderParent(map, b) {
    const seen = new Set();
    let first = '';
    for (let p = b.parent; p && !seen.has(p);) {
      if (p === b.id) return '';
      seen.add(p);
      const x = map.get(p); if (!x) break;
      if (!x.deletedAt && !first) first = x.id;
      p = x.parent;
    }
    return first;
  }
  function normVault(v) {
    if (!v || typeof v !== 'object' || typeof v.salt !== 'string' || !B64_RE.test(v.salt) || v.salt.length > 100) return null;
    const check = normEnc(v.check);
    const iter = Math.min(2000000, Math.max(100000, Math.round(num(v.iter)) || 310000));
    return check ? { salt: v.salt, iter, check, updatedAt: num(v.updatedAt), ...(str(v.hint, 200).trim() ? { hint: str(v.hint, 200).trim() } : {}) } : null;   // hint : indication EN CLAIR (lisible coffre verrouillé), jamais le mot de passe
  }

  const emptyState = () => ({ v: SCHEMA, notes: [], lists: [], binders: [], vault: null });

  /** Accepte n'importe quelle donnée (état enregistré, fichier importé de la 1.2 ou de la 1.1.7) et renvoie un état sain. */
  function migrate(s) {
    const out = emptyState();
    if (!s || typeof s !== 'object') return out;
    out.notes = arr(s.notes).map(normNote).filter(Boolean);
    out.lists = arr(s.lists).map(normList).filter(Boolean);
    out.binders = arr(s.binders).map(normBinder).filter(Boolean);
    out.vault = normVault(s.vault);
    return out;
  }

  /** Éléments d'une sauvegarde 1.1.7 qui n'ont pas de place ici : { days, todos, photos }. */
  function leftOut(s) {
    const alive = x => x && !x.deletedAt;
    const days = Object.values(obj(obj(s).days)).filter(d => d && (d.subtitle || arr(d.blocs).some(alive))).length;
    const todos = arr(obj(s).todos).filter(alive).length + arr(obj(s).notes).filter(n => alive(n) && n.type === 'todo').length;
    const photos = arr(obj(s).notes).filter(n => alive(n) && n.type === 'photos').length;
    return { days, todos, photos };
  }

  /* ---------- Conservation ---------- */
  const isExpired = (n, t) => !!n.until && t >= n.until;
  /** Efface une note arrivée à échéance (pierre tombale, contenu vidé). Datée juste après la dernière modification CONNUE
   *  (et non « maintenant ») : une modification faite entre-temps sur un autre appareil l'emporte à la synchronisation. */
  function expireNote(n) {
    const at = (n.updatedAt || 0) + 1;
    Object.assign(n, { title: '', data: emptyData(n.type), updatedAt: at, deletedAt: at });
    delete n.keep; delete n.until; delete n.cal; delete n.calTime; delete n.binders;
    return n;
  }

  /* ---------- Fusion et annulation ---------- */
  function mergeById(a, b) {
    const m = new Map();
    for (const x of [...a, ...b]) {
      const y = m.get(x.id);
      if (!y || num(x.updatedAt) > num(y.updatedAt)) m.set(x.id, x);
    }
    return [...m.values()];
  }
  /** Fusionne deux états (déjà passés par migrate). Ne modifie pas ses arguments. */
  function merge(local, remote) {
    const a = JSON.parse(JSON.stringify(local)), b = JSON.parse(JSON.stringify(remote));
    return { v: SCHEMA, notes: mergeById(a.notes, b.notes), lists: mergeById(a.lists, b.lists), binders: mergeById(a.binders, b.binders),
      vault: !b.vault || (a.vault && a.vault.updatedAt >= b.vault.updatedAt) ? a.vault : b.vault };
  }
  /**
   * Annuler : `snap` est l'état d'avant l'action, `cur` l'état actuel.
   * Tout ce qui diffère est re-daté à `t` (sinon la fusion rejouerait l'action annulée),
   * et ce qui n'existait pas dans `snap` est supprimé par pierre tombale.
   */
  function restoreFrom(snap, cur, t) {
    const list = (sl, cl) => {
      const cm = new Map(cl.map(x => [x.id, x]));
      sl.forEach(x => { const c = cm.get(x.id); if (!c || JSON.stringify(x) !== JSON.stringify(c)) x.updatedAt = t; });
      const ids = new Set(sl.map(x => x.id));
      cl.forEach(x => { if (!ids.has(x.id)) sl.push(Object.assign({}, x, { deletedAt: t, updatedAt: t })); });
    };
    list(snap.notes, cur.notes);
    list(snap.lists, cur.lists);
    list(snap.binders, cur.binders);
    if (snap.vault && JSON.stringify(snap.vault) !== JSON.stringify(cur.vault)) snap.vault.updatedAt = t;
    return snap;
  }

  const Core = { SCHEMA, TYPES, KEEPS, EPH_MS, migrate, merge, restoreFrom, emptyState, emptyData, leftOut, binderParent, safeColor, safeIcon, isExpired, expireNote,
    safeUrl, validEmail, extractTags, tagKey, cleanHtml, htmlText, richOK };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof globalThis !== 'undefined' ? globalThis : self);
