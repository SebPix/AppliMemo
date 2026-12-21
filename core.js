/* AppliMémo — cœur des données (pur, sans DOM) : nettoyage, fusion, durée de conservation, hashtags.
 *
 * Modèle (v6) :
 *   notes : mémos typés. divers = « Mémos » ; les autres types : ecritures, birthdays, links, emails, places, voice.
 *           Les anciennes « fiches de mots de passe » (type password) deviennent des mémos protégés ; les anciennes
 *           check-listes et listes (types checklist et liste) deviennent des mémos (puces à cocher, fenêtres déroulantes).
 *   binders : classeurs { name, parent, color, icon } (un classeur peut en contenir d'autres) ; une note peut en avoir plusieurs (note.binders = [id, …]).
 *   lists : mémos types (kind 'template') : { name, text, html, tt? (« ecritures » : modèle d'écriture), pKeep?/pHours?/pDays?, pColor?, pBinders? (préréglage des notes créées) }. Les anciennes versions archivées deviennent des mémos.
 *   vaults : coffres-forts { name, salt, iter, check, hint (indice, EN CLAIR), old : paramètres d'avant les changements de mot de passe }
 *           (jamais un mot de passe). L'ancien coffre unique (« vault ») devient le premier coffre-fort.
 *           Le coffre spécial id 'perso' protège « Mes mots de passe » (ask : redemander le mot de passe à chaque ouverture ;
 *           mfa : double vérification, voir mfa.js).
 *   secrets : « Mes mots de passe » : chaque entrée et chaque dossier chiffré à part { enc, kid } (rien en clair, voir mdp.js).
 * Chaque élément porte id, updatedAt (ms) et, s'il est supprimé, deletedAt (« pierre tombale »)
 * pour que la suppression se propage à la fusion. La version la plus récente de chaque id gagne.
 * Conservation d'une note : sans limite (rien) · keep:'eph' (24 h, jamais favorite ; until = instant (ms) de suppression) ·
 *   keep:'arch' (archivée, donc gardée, à partir de until). L'ancien keep:'date', qui supprimait, devient 'arch'.
 * Note datée (type divers) : per 'day' … 'year' + on, la clé de sa période (voir periodes.js). Note rapide : quick = son jour de création.
 * Les # (hashtags) ne sont pas stockés : ils sont déduits du texte des notes.
 * Document protégé par mot de passe : data est vide, le contenu chiffré est dans lock { enc, kid, aud : sons qu'il utilise, own }.
 *   Rangé dans un coffre-fort : kid = salt du coffre. Protégé séparément : own { salt, iter, check, hint } = son propre mot de passe, kid = own.salt.
 *   ask : redemander le mot de passe à chaque ouverture. */
(function (root) {
  'use strict';
  const SCHEMA = 7;
  const TYPES = ['divers', 'ecritures', 'birthdays', 'links', 'emails', 'places', 'voice'];
  const OLD_LISTS = ['checklist', 'liste'];   // anciens types, convertis en mémos
  const KEEPS = ['never', 'eph', 'arch'];
  const PERIODS = { day: /^\d{4}-\d{2}-\d{2}$/, week: /^\d{4}-\d{2}-\d{2}$/, month: /^\d{4}-(0[1-9]|1[0-2])$/, season: /^\d{4}-S[1-4]$/, year: /^\d{4}$/ };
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

  /** Adresse web sûre (http/https uniquement) ; ajoute https:// si besoin ; '' si refusée. */
  function safeUrl(u) {
    u = str(u, 2000).trim();
    if (!u) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u) || /^[^\s/:]+\.[^\s/:]+:\d{1,5}([/?#]|$)/.test(u)) { if (/\s/.test(u) || !u.includes('.')) return ''; u = 'https://' + u; }   // « site.fr:8080 » : un port, pas un protocole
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
  const RICH_TAG = { a: 'a', b: 'b', strong: 'b', i: 'i', em: 'i', u: 'u', s: 's', strike: 's', br: 'br', div: 'div', p: 'div', ul: 'ul', ol: 'ol', li: 'li', span: 'span', font: 'font' };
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
  /* Éléments ajoutés dans un texte (voir ajouts.js) : puce à cocher et fenêtre déroulante (div), vocal, bouton date et bouton « + listing » (span). Valeurs imposées. */
  const WIDGET_ATTRS = {
    div: [['data-ck', /^[01]$/], ['data-strike', /^0$/], ['data-del', /^1$/], ['data-box', /^[134]$/], ['data-col', /^[1-7]$/], ['data-cols', /^[23]$/], ['data-cut', /^(roll|hover)$/], ['data-fold', /^1$/], ['data-bg', /^[1-8]$/], ['data-shut', /^1$/]],
    span: [['data-voc', ID_RE], ['data-dur', /^\d{1,5}$/], ['data-dt', /^1$/], ['data-ls', /^1$/]],
    li: [['data-col', /^[1-7]$/]],   // ligne colorée : puce (ou numéro) et texte
    ol: [['start', /^\d{1,5}$/]],   // numéro de départ
  };
  /** Le html contient-il un de ces éléments ? (un texte « vide » doit alors quand même garder son html) */
  const hasWidget = h => /<(div|span)\b[^>]*\sdata-(ck|fold|voc|dt|ls)=/.test(h || '');
  const attrEsc = v => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  /** HTML d'éditeur → HTML sûr (liste blanche : gras, italique, souligné, listes, alignement, couleur, surlignage, taille, liens http, éléments ajoutés). */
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
        } else if (tag === 'a') {
          const u = safeUrl(decodeEnt(attrOf(m[3], 'href') || ''));
          if (u) a += ` href="${attrEsc(u)}"`;
        } else {
          for (const [name, ok] of WIDGET_ATTRS[tag] || []) { const v = attrOf(m[3], name); if (v !== null && ok.test(v)) a += ` ${name}="${v}"`; }
          let st = attrOf(m[3], 'style') || '';
          const al = attrOf(m[3], 'align'); if (al !== null && /^(left|center|right|justify)$/i.test(al.trim())) st += `;text-align:${al.trim()}`;
          a += richStyle(st.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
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
  const withRich = (o, html, plain) => { const h = cleanHtml(html); if (h.length <= 400000 && richOK(h, plain)) o.html = h; return o; };

  /* ---------- Normalisation ---------- */
  function base(x) {
    if (!x || typeof x !== 'object' || !isId(x.id)) return null;
    const o = { id: x.id, updatedAt: num(x.updatedAt) };
    if (x.deletedAt) o.deletedAt = num(x.deletedAt) || o.updatedAt || 1;
    return o;
  }
  const iid = (x, i) => (isId(x.id) ? x.id : 'i' + i);
  /** Adresse web : une adresse refusée (import) n'est pas perdue, elle passe dans la note de la fiche. */
  function linkItem(x, i) {
    const url = safeUrl(x.url), raw = str(x.url, 2000).trim();
    let note = str(x.note, 2000);
    if (raw && !url) note = (note ? note + '\n' : '') + 'Adresse non reconnue : ' + raw;
    return { id: iid(x, i), titre: str(x.titre, 300), url, cat: str(x.cat, 80), note: note.slice(0, 4000) };
  }
  const ITEM_NORM = {
    birthdays: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), j: int(x.j, 1, 31) || 1, m: int(x.m, 1, 12) || 1, a: int(x.a, 1000, 3000), note: str(x.note, 2000) }),
    links: (x, i) => linkItem(x, i),
    emails: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), email: str(x.email, 200), cat: str(x.cat, 80), note: str(x.note, 2000) }),
    places: (x, i) => ({ id: iid(x, i), nom: str(x.nom, 200), adresse: str(x.adresse, 500), cat: str(x.cat, 80), note: str(x.note, 2000) }),
    voice: (x, i) => ({ id: iid(x, i), titre: str(x.titre, 300), dur: Math.max(0, Math.min(86400, Math.round(num(x.dur)))), at: num(x.at),
      mime: /^audio\/[\w.+-]+(;[\w=.+ -]*)?$/.test(x.mime) ? str(x.mime, 60) : '', note: str(x.note, 2000) }),
  };
  /* ---------- Anciennes check-listes et listes → mémos ---------- */
  const escText = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const textHtml = t => escText(t).replace(/\r?\n/g, '<br>');
  /** Lignes d'une check-liste → puces à cocher, sur le même nombre de colonnes (2 par défaut) ; un bloc de texte reste pleine largeur. */
  function rowsHtml(items, cols) {
    const c = [1, 2, 3].includes(+cols) ? +cols : 2;
    return arr(items).slice(0, 2000).map(x => {
      const i = obj(x), t = str(i.t, i.blk ? 20000 : 1000);
      return t.trim() ? `<div data-ck="${i.done ? 1 : 0}"${!i.blk && c > 1 ? ` data-cols="${c}"` : ''}>${textHtml(t)}</div>` : '';
    }).join('');
  }
  /** Partie d'une ancienne « Liste » : texte, bloc à titre (→ fenêtre déroulante) ou check-liste (→ titre en gras et puces). */
  function partHtml(part) {
    const p = obj(part), title = str(p.title, 200).trim();
    if (p.k === 'cl') return (title ? `<div><b>${escText(title)}</b></div>` : '') + rowsHtml(p.items, p.cols);
    const text = str(p.text), h = richOK(p.html, text) ? cleanHtml(p.html) : textHtml(text), full = !!text.trim() || hasWidget(h);
    const at = h.search(/<(div|ul|ol)[\s>]/), head = at < 0 ? h : h.slice(0, at);   // un début de texte hors ligne en devient une
    const lines = (head ? `<div>${head}</div>` : '') + (at < 0 ? '' : h.slice(at));
    if (p.k !== 'blk') return full ? lines : '';
    return title || full ? `<div data-fold="1"><div><b>${escText(title || 'Bloc')}</b></div>${full ? lines : ''}</div>` : '';
  }
  const isOldList = d => Array.isArray(d.parts) || d.cols !== undefined || arr(d.items).some(i => i && typeof i.t === 'string');
  /** Contenu d'une ancienne check-liste ou liste → contenu d'un mémo. */
  function oldListData(d) {
    const raw = Array.isArray(d.parts) ? d.parts.slice(0, 500).map(partHtml).join('') : rowsHtml(d.items, d.cols);
    if (raw.length > 400000) return { text: htmlText(raw) };   // trop long pour la mise en forme : le texte est gardé
    const html = cleanHtml(raw);
    return withRich({ text: htmlText(html) }, html, htmlText(html));
  }
  function normEnc(e) {
    return e && typeof e === 'object' && typeof e.iv === 'string' && typeof e.ct === 'string' && e.iv.length < 100 &&
      e.ct.length < 4e6 && B64_RE.test(e.iv) && B64_RE.test(e.ct) ? { iv: e.iv, ct: e.ct } : null;
  }
  /** Contenu vide d'une note de ce type. */
  function emptyData(type) {
    return type === 'divers' || type === 'ecritures' ? { text: '' } : { items: [] };
  }
  function normData(type, d) {
    if (type === 'divers' && d.text === undefined && isOldList(d)) return oldListData(d);   // (aussi après déchiffrement d'un document protégé)
    if (type === 'divers' && d.text === undefined && Array.isArray(d.items)) return { text: str(ficheText(d.items)) };   // contenu d'une ancienne fiche
    if (type === 'divers' || type === 'ecritures') return withRich({ text: str(d.text) }, d.html, str(d.text));
    return { items: arr(d.items).map((it, i) => ITEM_NORM[type](obj(it), i)) };
  }
  /** Contenu protégé d'une note : { enc, kid, aud, own } ou null. */
  function normLock(l) {
    const enc = normEnc(obj(l).enc); if (!enc) return null;
    const out = { enc, kid: str(l.kid, 100), aud: [...new Set(arr(l.aud).filter(isId))].slice(0, 500) };
    const own = normParams(l.own);   // mot de passe propre au document
    if (own) { const hint = str(l.own.hint, 200).trim(); out.own = hint ? { ...own, hint } : own; out.kid = own.salt; }
    if (l.fiche) out.fiche = true;   // contenu d'une ancienne fiche de mots de passe : peut être repris dans « Mes mots de passe »
    return out;
  }
  /** Entrées d'une ancienne fiche de mots de passe → texte d'un mémo. */
  const ficheText = items => arr(items).map(x => {
    const i = obj(x);
    return [str(i.site, 300) || '(sans nom)', ...[['Identifiant', i.login], ['Mot de passe', i.pwd], ['Indice', i.tip], ['Note', i.note]]
      .filter(([, v]) => str(v)).map(([k, v]) => `${k} : ${str(v, 2000)}`)].join('\n');
  }).join('\n\n');
  /** Ancienne fiche de mots de passe → mémo ; son contenu chiffré devient celui d'un document protégé du même coffre. */
  function fromFiche(x) {
    const d = obj(x.data), enc = normEnc(d.enc);
    return { ...x, type: 'divers', data: {}, lock: enc ? { enc, kid: d.kid, aud: [], fiche: true } : undefined };
  }
  /** Sons utilisés par une note : mémos vocaux, vocaux insérés dans un texte, et contenu protégé. */
  function audioIds(n) {
    const out = new Set(arr(obj(n.lock).aud));
    if (n.type === 'voice') arr(obj(n.data).items).forEach(i => out.add(i.id));
    for (const m of JSON.stringify(n.data || {}).matchAll(/data-voc=\\"([A-Za-z0-9_-]{1,40})\\"/g)) out.add(m[1]);
    return [...out];
  }
  /** « 101 » : Mise en forme, Ajouts, Affichage déployés à l'ouverture (absent = aucun). */
  const openBars = v => typeof v === 'string' && /^[01]{3}$/.test(v) && v !== '000';
  function normNote(x) {
    if (x && x.type === 'password') x = fromFiche(x);
    if (x && OLD_LISTS.includes(x.type)) x = { ...x, type: 'divers' };
    const o = base(x);
    if (!o || !TYPES.includes(x.type)) return null;
    Object.assign(o, { type: x.type, title: str(x.title, 200), fav: !!x.fav });
    const keep = x.keep === 'date' ? 'arch' : x.keep;
    if ((keep === 'eph' || keep === 'arch') && num(x.until) > 0) {
      o.keep = keep; o.until = Math.round(num(x.until));
      // ancien « keep: date » : une version d'avant le supprimerait à l'échéance, par une pierre tombale datée updatedAt + 1 ; celle-ci doit l'emporter
      if (x.keep === 'date' && !o.deletedAt) o.updatedAt += 2;
    } else if (num(x.eph) > 0) { o.keep = 'eph'; o.until = Math.round(num(x.eph)); }   // note éphémère de la 1.1.7
    if (DATE_RE.test(x.cal)) { o.cal = x.cal; if (TIME_RE.test(x.calTime)) o.calTime = x.calTime; }   // date (et heure) dans Google Agenda
    if (o.keep === 'eph') o.fav = false;   // un document éphémère ne peut pas être favori
    if (x.type === 'divers') {
      if (Object.prototype.hasOwnProperty.call(PERIODS, x.per) && typeof x.on === 'string' && PERIODS[x.per].test(x.on)) { o.per = x.per; o.on = x.on; }
      else if (typeof x.quick === 'string' && DATE_RE.test(x.quick)) o.quick = x.quick;
    }
    const binders = [...new Set(arr(x.binders).filter(isId))].slice(0, 100);
    if (binders.length) o.binders = binders;
    if (!o.deletedAt && safeColor(x.color)) o.color = safeColor(x.color);   // couleur propre à la note (sinon : celle de son classeur)
    if (!o.deletedAt && num(x.colorAt) > 0) o.colorAt = Math.round(num(x.colorAt));   // quand cette couleur a été choisie (ou retirée) : la synchronisation la suit à part du reste de la note
    if (!o.deletedAt && openBars(x.open)) o.open = x.open;   // barres déployées à l'ouverture de la note
    const lock = !o.deletedAt && normLock(x.lock);
    if (lock) o.lock = lock;
    if (lock && x.ask) o.ask = true;
    o.data = lock ? emptyData(x.type) : normData(x.type, obj(x.data));
    return o;
  }
  const ofChecklists = x => !!x && typeof x === 'object' && !(x.scope && x.scope !== 'checklist');   // 1.1.7 : les journées et « À faire » ne sont pas reprises
  /** Mémo type. Une ancienne liste type (items) est convertie. */
  function normList(x) {
    const o = base(x);
    if (!o || !ofChecklists(x) || x.kind !== 'template') return null;
    const d = Array.isArray(x.items) ? oldListData({ items: x.items, cols: x.cols }) : { text: str(x.text), html: x.html };
    // préréglage des notes créées à partir de ce modèle (jamais appliqué au modèle lui-même) : conservation (pKeep : 'eph' + pHours, ou 'arch' + pDays après la création), couleur, classeurs
    const pre = {};
    if (!o.deletedAt) {
      if (x.pKeep === 'eph' && num(x.pHours) >= 1) { pre.pKeep = 'eph'; pre.pHours = Math.min(Math.round(num(x.pHours)), 24 * 366); }
      else if (x.pKeep === 'arch' && num(x.pDays) >= 1) { pre.pKeep = 'arch'; pre.pDays = Math.min(Math.round(num(x.pDays)), 3650); }
      if (safeColor(x.pColor)) pre.pColor = safeColor(x.pColor);
      const pb = [...new Set(arr(x.pBinders).filter(isId))].slice(0, 100);
      if (pb.length) pre.pBinders = pb;
    }
    return withRich(Object.assign(o, { kind: 'template', name: str(x.name, 200), text: d.text }, x.tt === 'ecritures' ? { tt: 'ecritures' } : {}, !o.deletedAt && openBars(x.open) ? { open: x.open } : {}, pre), d.html, d.text);   // tt : modèle d'écriture (sinon : note type)
  }
  /** Versions archivées d'anciennes check-listes → mémos (même identifiant : identiques sur tous les appareils). */
  function versionNotes(s) {
    return arr(s.lists).filter(l => ofChecklists(l) && l.kind !== 'template').map(l => {
      const ref = obj(arr(s.notes).find(n => n && n.id === l.ref));
      const title = [str(ref.title, 200), str(l.name, 200) || 'Version archivée'].filter(Boolean).join(' — ');
      return normNote({ id: l.id, updatedAt: l.updatedAt, deletedAt: l.deletedAt, type: 'divers', title: l.deletedAt ? '' : title, binders: l.deletedAt ? [] : ref.binders,
        data: l.deletedAt ? {} : { items: arr(l.items), cols: l.cols } });
    }).filter(Boolean);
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
  /* ---------- Coffres-forts ---------- */
  /** Paramètres de chiffrement { salt, iter, check } ou null. */
  function normParams(v) {
    if (!v || typeof v !== 'object' || typeof v.salt !== 'string' || !v.salt || !B64_RE.test(v.salt) || v.salt.length > 100) return null;
    const check = normEnc(v.check);
    return check ? { salt: v.salt, iter: Math.min(2000000, Math.max(100000, Math.round(num(v.iter)) || 310000)), check } : null;
  }
  /** Double vérification de « Mes mots de passe » : { mail, creds, both, grace, rec } ; null si aucun moyen ou pas de code de secours. */
  function normMfa(m) {
    m = obj(m);
    const b = v => typeof v === 'string' && v.length > 0 && v.length <= 1400 && B64_RE.test(v);
    const mail = validEmail(m.mail) ? str(m.mail, 200) : '';
    const creds = arr(m.creds).filter(c => c && b(c.id) && typeof c.rp === 'string' && /^[A-Za-z0-9.-]{1,253}$/.test(c.rp)).slice(0, 20).map(c => ({ id: c.id, rp: c.rp }));
    const rec = obj(m.rec);
    if (!(mail || creds.length) || !b(rec.salt) || !b(rec.hash)) return null;
    return { mail, creds, both: !!m.both, grace: [0, 24, 168].includes(+m.grace) ? +m.grace : 0, rec: { salt: rec.salt, hash: rec.hash } };
  }
  function normCoffre(x) {
    const o = base(x), p = o && normParams(x);
    if (!p) return null;
    Object.assign(o, { name: str(x.name, 80).trim() || 'Coffre-fort' }, p);
    if (str(x.hint, 200).trim()) o.hint = str(x.hint, 200).trim();   // indice EN CLAIR (lisible coffre verrouillé), jamais le mot de passe
    const old = arr(x.old).map(normParams).filter(Boolean).slice(0, 10);
    if (old.length) o.old = old;
    if (o.id === 'perso') {
      o.ask = x.ask !== false;   // « Mes mots de passe » : redemandé à chaque ouverture, sauf choix contraire
      const mfa = normMfa(x.mfa); if (mfa) o.mfa = mfa;
    }
    return o;
  }
  /** L'ancien coffre unique → un coffre-fort ; identifiant tiré de son salt : le même sur tous les appareils. */
  function legacyCoffre(v) {
    const p = normParams(v);
    return p && normCoffre({ id: 'k' + p.salt.replace(/[^A-Za-z0-9]/g, '').slice(0, 30), updatedAt: num(v.updatedAt) || 1, name: 'Coffre principal', hint: v.hint, ...p });
  }
  /** Deux versions d'un coffre : la plus récente gagne (à égalité : b) ; les mots de passe que l'autre connaissait sont gardés dans « old »,
   *  pour qu'un document chiffré avec l'un d'eux reste ouvrable. */
  function mergeCoffre(a, b) {
    const [w, l] = a.updatedAt > b.updatedAt ? [a, b] : [b, a];
    const known = new Set([w.salt, ...(w.old || []).map(p => p.salt)]);
    const extra = [{ salt: l.salt, iter: l.iter, check: l.check }, ...(l.old || [])].filter(p => !known.has(p.salt));
    return extra.length ? { ...w, old: [...(w.old || []), ...extra].slice(0, 10), updatedAt: w.updatedAt + 1 } : w;
  }

  /** Élément chiffré de « Mes mots de passe » ; supprimé, il ne garde aucun contenu. */
  function normSecret(x) {
    const o = base(x);
    if (!o || o.deletedAt) return o;
    const enc = normEnc(x.enc), kid = str(x.kid, 100);
    return enc && kid ? Object.assign(o, { enc, kid }) : null;
  }

  const emptyState = () => ({ v: SCHEMA, notes: [], lists: [], binders: [], vaults: [], secrets: [] });

  /** Accepte n'importe quelle donnée (état enregistré, fichier importé de la 1.2 ou de la 1.1.7) et renvoie un état sain. */
  function migrate(s) {
    const out = emptyState();
    if (!s || typeof s !== 'object') return out;
    out.notes = arr(s.notes).map(normNote).filter(Boolean);
    out.lists = arr(s.lists).map(normList).filter(Boolean);
    const versions = versionNotes(s);
    if (versions.length) out.notes = mergeById(out.notes, versions);
    out.binders = arr(s.binders).map(normBinder).filter(Boolean);
    out.vaults = arr(s.vaults).map(normCoffre).filter(Boolean);
    out.secrets = arr(s.secrets).map(normSecret).filter(Boolean);
    const first = legacyCoffre(s.vault);
    if (first) {
      if (!out.vaults.some(c => c.id === first.id)) out.vaults.push(first);
      out.notes.forEach(n => { if (n.lock && !n.lock.kid) n.lock.kid = first.salt; });
    }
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
  const isExpired = (n, t) => n.keep === 'eph' && !!n.until && t >= n.until;   // seules les éphémères sont supprimées
  /** Efface une note arrivée à échéance (pierre tombale, contenu vidé). Datée juste après la dernière modification CONNUE
   *  (et non « maintenant ») : une modification faite entre-temps sur un autre appareil l'emporte à la synchronisation. */
  function expireNote(n) {
    const at = (n.updatedAt || 0) + 1;
    Object.assign(n, { title: '', data: emptyData(n.type), updatedAt: at, deletedAt: at });
    delete n.keep; delete n.until; delete n.per; delete n.on; delete n.quick; delete n.cal; delete n.calTime; delete n.binders; delete n.color; delete n.colorAt; delete n.open; delete n.lock; delete n.ask;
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
    const vaults = new Map();
    for (const c of [...a.vaults, ...b.vaults]) vaults.set(c.id, vaults.has(c.id) ? mergeCoffre(vaults.get(c.id), c) : c);
    return { v: SCHEMA, notes: mergeById(a.notes, b.notes), lists: mergeById(a.lists, b.lists), binders: mergeById(a.binders, b.binders), vaults: [...vaults.values()], secrets: mergeById(a.secrets, b.secrets) };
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
    list(snap.vaults, cur.vaults);
    list(snap.secrets, cur.secrets);
    return snap;
  }

  /* numéro de la version Développement : celui de la version en ligne + 1 (dernier nombre), suivi de « .dev » : 1.2.14 → 1.2.15.dev */
  const nextVersion = v => { const p = String(v).split('.'), k = parseInt(p[p.length - 1], 10); if (!(k >= 0)) return `${v}.1`; p[p.length - 1] = String(k + 1); return p.join('.'); };
  const devVersion = v => `${nextVersion(v)}.dev`;

  const Core = { nextVersion, devVersion, SCHEMA, TYPES, KEEPS, EPH_MS, migrate, merge, restoreFrom, emptyState, emptyData, leftOut, binderParent, safeColor, safeIcon, isExpired, expireNote,
    safeUrl, validEmail, mergeCoffre, legacyCoffre, extractTags, tagKey, cleanHtml, htmlText, richOK, hasWidget, audioIds, cleanData: (type, d) => normData(type, obj(d)) };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof globalThis !== 'undefined' ? globalThis : self);
