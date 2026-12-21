/* AppliMémo — socle : utilitaires, état, annulation, fenêtres, menu, routeur, barre du haut.
 * Les pages sont dans notes.js, lists.js, library.js, settings.js ; le démarrage dans main.js. */
'use strict';

const APP_VERSION = '1.2.11';
// clés propres à la 1.2 : les données de la 1.1.7 ne sont ni lues ni modifiées (reprise par export / import .json)
const STORE_KEY = 'applimemo2.data';
const PREFS_KEY = 'applimemo2.prefs';   // préférences propres à l'appareil
const appShown = () => Dev.version(APP_VERSION);   // version affichée : « 1.2.10.dev » dans la version Développement (dev.js)
/* Icônes dessinées : Classeurs (éventail de feuilles multicolores), Note rapide (sablier en pixels, dégradé du rouge au violet)
 * Mémos (carré de pixels multicolores qui s'estompe vers le haut, trois pixels s'en échappent) et Bibliothèque (pile de livres
 * multicolores). Celles de la barre du bas sont recopiées dans index.html. */
const FAN_ICON = '<svg class="ico-fan" viewBox="-4.5 2 33 22" aria-hidden="true"><g stroke="#fff" stroke-width=".8"><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#e5484d" transform="rotate(-48 12 20.5)"/><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#f5822a" transform="rotate(-29 12 20.5)"/><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#f7c600" transform="rotate(-10 12 20.5)"/><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#2fa862" transform="rotate(10 12 20.5)"/><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#3d7edb" transform="rotate(29 12 20.5)"/><rect x="8.8" y="3.5" width="6.4" height="18" rx="1.2" fill="#8e5bc4" transform="rotate(48 12 20.5)"/></g><circle cx="12" cy="19.6" r="1.4" fill="#fff" stroke="#555" stroke-width=".6"/></svg>';
/** Teinte de la colonne x (de 0 à w) dans le dégradé de l'éventail Classeurs : rouge, orange, jaune, vert, bleu, violet. */
const fanColor = (x, w) => {
  const fan = ['e5484d', 'f5822a', 'f7c600', '2fa862', '3d7edb', '8e5bc4'];
  const t = x / w * (fan.length - 1), j = Math.min(Math.floor(t), fan.length - 2);
  return '#' + [0, 2, 4].map(k => { const a = parseInt(fan[j].substr(k, 2), 16), b = parseInt(fan[j + 1].substr(k, 2), 16); return Math.round(a + (b - a) * (t - j)).toString(16).padStart(2, '0'); }).join('');
};
const QUICK_ICON = (() => {   // # pixel plein (contour, sable), o pixel pastel (verre vide) ; une teinte par colonne, celles de l'éventail Classeurs
  const rows = ['############', '############', '.#oooooooo#.', '.#oooooooo#.', '..########..', '...######...', '....####....', '.....##.....',
    '....#oo#....', '...#o##o#...', '..#oo##oo#..', '.#oo####oo#.', '.#o######o#.', '.##########.', '############', '############'];
  const color = x => fanColor(x, 11);
  const px = rows.flatMap((row, y) => [...row].map((c, x) => c === '.' ? '' : `<rect x="${x + .05}" y="${y + .05}" width=".9" height=".9" rx=".18" fill="${color(x)}"${c === 'o' ? ' opacity=".28"' : ''}/>`));
  return `<svg class="ico-quick" viewBox="0 0 12 16" aria-hidden="true">${px.join('')}</svg>`;
})();
const DATED_ICON = '<span class="ico-dated" aria-hidden="true"><em>🗓️</em><em>🗓️</em><i>✏️</i></span>';   // Note datée : calendrier (bandeau tel quel, bas en miroir pour le pli à gauche) et stylo orienté comme le 📝 de Notes
const MEMO_ICON = '<svg class="ico-memo" viewBox="1 0 22 26" aria-hidden="true"><rect x="12.1" y="0.2" width="2.2" height="2.2" rx=".7" fill="#8e5bc4" opacity="0.4"/><rect x="6.6" y="2.2" width="3" height="3" rx=".7" fill="#3d7edb" opacity="0.65"/><rect x="16.2" y="3.6" width="2.6" height="2.6" rx=".7" fill="#f5822a" opacity="0.55"/><rect x="3.5" y="8.5" width="3.6" height="3.6" rx=".7" fill="#f7c600" opacity="0.4"/><rect x="8" y="8.5" width="3.6" height="3.6" rx=".7" fill="#e5484d" opacity="0.3"/><rect x="17" y="8.5" width="3.6" height="3.6" rx=".7" fill="#2fa862" opacity="0.45"/><rect x="3.3" y="12.8" width="4" height="4" rx=".7" fill="#2fa862" opacity="0.75"/><rect x="7.8" y="12.8" width="4" height="4" rx=".7" fill="#8e5bc4" opacity="0.7"/><rect x="12.3" y="12.8" width="4" height="4" rx=".7" fill="#3d7edb" opacity="0.65"/><rect x="16.8" y="12.8" width="4" height="4" rx=".7" fill="#d6559a" opacity="0.75"/><rect x="3.3" y="17.3" width="4" height="4" rx=".7" fill="#e5484d"/><rect x="7.8" y="17.3" width="4" height="4" rx=".7" fill="#f7c600"/><rect x="12.3" y="17.3" width="4" height="4" rx=".7" fill="#f5822a"/><rect x="16.8" y="17.3" width="4" height="4" rx=".7" fill="#8e5bc4"/><rect x="3.3" y="21.8" width="4" height="4" rx=".7" fill="#3d7edb"/><rect x="7.8" y="21.8" width="4" height="4" rx=".7" fill="#2fa862"/><rect x="12.3" y="21.8" width="4" height="4" rx=".7" fill="#d6559a"/><rect x="16.8" y="21.8" width="4" height="4" rx=".7" fill="#e5484d"/></svg>';
const LIB_ICON = '<svg class="ico-lib" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="18.4" width="20" height="4.6" rx="1" fill="#8e5bc4" stroke="#fff" stroke-width=".8"/><rect x="18.4" y="19.4" width="3" height="2.6" rx=".4" fill="#fff" opacity=".92"/><path d="M5 19.0v3.4" stroke="#fff" stroke-width="1" opacity=".75"/><rect x="3.6" y="14" width="18.4" height="4.4" rx="1" fill="#3d7edb" stroke="#fff" stroke-width=".8"/><rect x="18.4" y="15" width="3" height="2.4" rx=".4" fill="#fff" opacity=".92"/><path d="M6.6 14.6v3.2" stroke="#fff" stroke-width="1" opacity=".75"/><rect x="1.6" y="9.8" width="18" height="4.2" rx="1" fill="#2fa862" stroke="#fff" stroke-width=".8"/><rect x="16.0" y="10.8" width="3" height="2.2" rx=".4" fill="#fff" opacity=".92"/><path d="M4.6 10.4v3.0" stroke="#fff" stroke-width="1" opacity=".75"/><rect x="3" y="5.8" width="17.4" height="4" rx="1" fill="#f7c600" stroke="#fff" stroke-width=".8"/><rect x="16.8" y="6.8" width="3" height="2" rx=".4" fill="#fff" opacity=".92"/><path d="M6 6.4v2.8" stroke="#fff" stroke-width="1" opacity=".75"/><g transform="rotate(-9 12 3.7)"><rect x="4.2" y="1.8" width="15.6" height="3.8" rx="1" fill="#e5484d" stroke="#fff" stroke-width=".8"/><rect x="16.2" y="2.8" width="3" height="1.8" rx=".4" fill="#fff" opacity=".92"/><path d="M7.2 2.4v2.6" stroke="#fff" stroke-width="1" opacity=".75"/></g></svg>';
// Icônes « pixels » (Accès rapide, Préférences, Améliorations) : la forme est remplie d'une mosaïque de pixels au dégradé de l'éventail Classeurs,
// rognés par son contour (clipPath), avec un filet blanc. Les découpes sont définies une seule fois dans un <svg> caché (pas en display:none : elles ne s'appliqueraient plus).
const PIX_CLIPS = [];
const pixIcon = (cls, id, d, [bx, by, bw, bh], N, evenodd, extra = '') => {
  const c = bw / N, rows = Math.ceil(bh / c), n = v => +v.toFixed(3);
  let ctx = null, path = null;
  try { ctx = document.createElement('canvas').getContext('2d'); path = new Path2D(d); } catch (e) { ctx = null; }
  const inside = (x, y) => !ctx || ctx.isPointInPath(path, x, y, evenodd ? 'evenodd' : 'nonzero');
  const px = [];
  for (let r = 0; r < rows; r++) for (let k = 0; k < N; k++) {
    const x = bx + k * c, y = by + r * c;
    if (![[0, 0], [1, 0], [0, 1], [1, 1], [.5, .5]].some(([u, v]) => inside(x + u * c, y + v * c))) continue;   // la case touche la forme
    px.push(`<rect x="${n(x + .1)}" y="${n(y + .1)}" width="${n(c - .2)}" height="${n(c - .2)}" rx=".22" fill="${fanColor(k, N - 1)}"/>`);
  }
  PIX_CLIPS.push(`<clipPath id="${id}"><path d="${d}"${evenodd ? ' clip-rule="evenodd"' : ''}/></clipPath>`);
  return `<svg class="${cls}" viewBox="${bx} ${by} ${bw} ${bh}" aria-hidden="true"><g clip-path="url(#${id})">${px.join('')}</g><path d="${d}" fill="none" stroke="#fff" stroke-width=".9" stroke-linejoin="round"${evenodd ? ' fill-rule="evenodd"' : ''}/>${extra}</svg>`;
};
const STAR_ICON = pixIcon('ico-star', 'star-clip', 'M12 2.8l2.8 5.9 6.4.9-4.7 4.5 1.2 6.4L12 17.4 6.3 20.5l1.2-6.4L2.8 9.6l6.4-.9z', [2.8, 2.8, 18.4, 17.7], 16);   // Accès rapide : l'étoile
const AMELIO_ICON = pixIcon('ico-bulb', 'bulb-clip', 'M12 2.4C8.1 2.4 5 5.5 5 9.4c0 2.4 1.2 4.3 2.8 5.6.7.6 1 1.2 1 2v.8h6.4V17c0-.8.3-1.4 1-2C17.8 13.7 19 11.8 19 9.4 19 5.5 15.9 2.4 12 2.4z', [5, 2.4, 14, 19.8], 12, false, '<rect x="11.4" y="0.2" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.7"/><rect x="11.28" y="-1.7" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.95"/><rect x="6.6" y="1.2" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.5"/><rect x="5.61" y="-0.42" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.95"/><rect x="16.2" y="0.9" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.55"/><rect x="17.0" y="-0.83" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.95"/><rect x="2.6" y="6.4" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.45"/><rect x="0.83" y="5.72" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.95"/><rect x="20.4" y="6.8" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.4"/><rect x="22.18" y="6.12" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.95"/><rect x="3.4" y="3.4" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.3"/><rect x="1.89" y="2.24" width="1.1" height="1.1" rx=".22" fill="#f58220" opacity="0.95"/><rect x="19.4" y="3.2" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.3"/><rect x="20.8" y="1.91" width="1.1" height="1.1" rx=".22" fill="#f5c400" opacity="0.95"/><rect x="8.4" y="18.5" width="7.2" height="1.1" rx=".5" fill="#9aa0a6" stroke="#fff" stroke-width=".25"/><rect x="8.6" y="19.8" width="6.8" height="1.1" rx=".5" fill="#6f757b" stroke="#fff" stroke-width=".25"/><rect x="9.6" y="21.1" width="4.8" height="1.1" rx=".5" fill="#9aa0a6" stroke="#fff" stroke-width=".25"/>');   // Améliorations : l'ampoule allumée (verre en pixels, culot en métal gris dessous, pixels évanescents suivis d'un pixel plus marqué)
/* Contour du bouton « Créer » du Menu : une ligne de pixels qui se touchent, droits sur les côtés (14 par côté) et courbés dans les
 * coins (4 par coin). Elle part du coin haut droit, tourne dans le sens des aiguilles d'une montre et revient s'y relier ;
 * la toute fin est pastel. 36 teintes qui se suivent en dégradé, tirées de l'icône Mémos, parcourues deux fois : une teinte revient
 * au plus deux fois. Le fond blanc du bouton est dessiné ici aussi. */
const CREATE_RING = (() => {
  const W = 5, R = 15, r = R - W, SIDE = (100 - 2 * R) / W, ARC = 4, HUES = 36;   // épaisseur, rayons extérieur et intérieur
  const n = v => +v.toFixed(3);
  const sector = (cx, cy, from, k) => {   // k-ième pixel courbe d'un coin (un cheveu de recouvrement évite les filets entre voisins)
    const step = Math.PI / 2 / ARC, a = from + k * step, b = a + step + .006;
    const p = (rad, ang) => `${n(cx + rad * Math.cos(ang))} ${n(cy + rad * Math.sin(ang))}`;
    return `M${p(R, a)}A${R} ${R} 0 0 1 ${p(R, b)}L${p(r, b)}A${r} ${r} 0 0 0 ${p(r, a)}Z`;
  };
  const box = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`;
  const corner = (cx, cy, from) => Array.from({ length: ARC }, (_, k) => sector(cx, cy, from, k));
  const side = at => Array.from({ length: SIDE }, (_, k) => at(R + k * W));
  const tr = corner(100 - R, R, -Math.PI / 2);
  const shapes = [...tr.slice(ARC / 2), ...side(v => box(100 - W, v, W, W + .06)), ...corner(100 - R, 100 - R, 0),
    ...side(v => box(100 - v - W - .06, 100 - W, W + .06, W)), ...corner(R, 100 - R, Math.PI / 2), ...side(v => box(0, 100 - v - W - .06, W, W + .06)),
    ...corner(R, R, Math.PI), ...side(v => box(v, 0, W + .06, W)), ...tr.slice(0, ARC / 2)];
  // teintes repères [rang sur 36, teinte, saturation, clarté] : rouge, orange, jaune, verts, bleu, violet, rose, puis retour au rouge ;
  // du jaune au vert, plusieurs repères rapprochés : l'écart de teinte y est grand et le passage paraîtrait brusque
  const marks = [[0, 358, 76, 59], [4, 26, 91, 56], [9, 46, 98, 50], [12, 62, 80, 48], [15, 84, 66, 47], [18, 112, 57, 45], [21, 144, 57, 42],
    [26, 215, 69, 55], [29, 269, 46, 56], [32, 328, 63, 59], [HUES, 358, 76, 59]];
  const color = (i, white) => {
    const x = i % HUES, j = marks.findIndex(m => m[0] > x) - 1, f = (x - marks[j][0]) / (marks[j + 1][0] - marks[j][0]);
    const a = marks[j].slice(1), b = marks[j + 1].slice(1);
    const turn = ((b[0] - a[0] + 540) % 360) - 180, light = a[2] + (b[2] - a[2]) * f;
    return `hsl(${Math.round((a[0] + turn * f + 360) % 360)},${Math.round(a[1] + (b[1] - a[1]) * f)}%,${Math.round(light + (90 - light) * white)}%)`;
  };
  const out = shapes.map((d, i) => `<path d="${d}" fill="${color(i, .62 * Math.max(0, (i / (shapes.length - 1) - .8) / .2))}"/>`).join('');
  return `<svg class="create-ring" viewBox="0 0 100 100" aria-hidden="true"><rect x="4.9" y="4.9" width="90.2" height="90.2" rx="10.1" fill="#fff"/>${out}</svg>`;
})();
document.getElementById('tab-add').insertAdjacentHTML('afterbegin', CREATE_RING);   // « ＋ Créer » de la barre du bas : le même contour
const GEAR_ICON = pixIcon('ico-gear', 'gear-clip', 'M9.66 4.35L10.16 1.56L13.84 1.56L14.34 4.35A8.0 8.0 0 0 1 15.76 4.94L18.08 3.32L20.68 5.92L19.06 8.24A8.0 8.0 0 0 1 19.65 9.66L22.44 10.16L22.44 13.84L19.65 14.34A8.0 8.0 0 0 1 19.06 15.76L20.68 18.08L18.08 20.68L15.76 19.06A8.0 8.0 0 0 1 14.34 19.65L13.84 22.44L10.16 22.44L9.66 19.65A8.0 8.0 0 0 1 8.24 19.06L5.92 20.68L3.32 18.08L4.94 15.76A8.0 8.0 0 0 1 4.35 14.34L1.56 13.84L1.56 10.16L4.35 9.66A8.0 8.0 0 0 1 4.94 8.24L3.32 5.92L5.92 3.32L8.24 4.94A8.0 8.0 0 0 1 9.66 4.35ZM8.3 12.0a3.7 3.7 0 1 0 7.4 0a3.7 3.7 0 1 0 -7.4 0Z', [1.56, 1.56, 20.88, 20.88], 16, true);   // roue crantée de Préférences : même taille que l'icône Calendrier (1,1 em)
const CAL_ICON = '<svg class="ico-cal" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="3.5" width="20" height="19" rx="3" fill="#fff" stroke="#555" stroke-width=".8"/><path d="M2 9.5V6.5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v3Z" fill="#e5484d"/><path d="M7 1.6v4M17 1.6v4" stroke="#555" stroke-width="1.6" stroke-linecap="round"/><g><rect x="5" y="12" width="3.4" height="3.2" rx=".7" fill="#3d7edb"/><rect x="10.3" y="12" width="3.4" height="3.2" rx=".7" fill="#2fa862"/><rect x="15.6" y="12" width="3.4" height="3.2" rx=".7" fill="#f7c600"/><rect x="5" y="17.2" width="3.4" height="3.2" rx=".7" fill="#f5822a"/><rect x="10.3" y="17.2" width="3.4" height="3.2" rx=".7" fill="#8e5bc4"/><rect x="15.6" y="17.2" width="3.4" height="3.2" rx=".7" fill="#d6559a"/></g></svg>';
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const TYPE_META = {
  divers:    { icon: '📝', label: 'Notes', one: 'Note', def: '' },
  password:  { icon: '🔐', label: 'Coffres-forts', one: 'Coffre-fort', def: 'Coffres-forts' },   // rubrique : documents protégés et « Mes mots de passe », pas un type
  ecritures: { icon: '✍️', label: 'Écritures', one: 'Écriture', def: 'Écriture' },
  birthdays: { icon: '🎂', label: 'Anniversaires', one: 'Anniversaires', def: 'Anniversaires' },
  links:     { icon: '🌐', label: 'Adresses web', one: 'Adresses web', def: 'Adresses web' },
  emails:    { icon: '✉️', label: 'Adresses mail', one: 'Adresses mail', def: 'Adresses mail' },
  places:    { icon: '📍', label: 'Lieux', one: 'Lieux', def: 'Lieux' },
  voice:     { icon: '🎙️', label: 'Mémos vocaux', one: 'Mémo vocal', def: 'Mémos vocaux' },
};
const MEMO_CATS = ['divers', 'password', ...Core.TYPES.filter(t => t !== 'divers')];   // password : rubrique, pas un type

/* ---------- Utilitaires ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let lastUid = 0;   // croissant même dans la même milliseconde : l'ordre des identifiants = ordre de création
const uid = () => { let t = Date.now(); if (t <= lastUid) t = lastUid + 1; lastUid = t; return t.toString(36) + Math.random().toString(36).slice(2, 5); };
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayISO = () => isoOf(new Date());
const dateFR = ms => { const d = new Date(ms); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };
const fmtStamp = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const searchHTML = (id, ph, v = '') => `<input type="search" id="${id}" class="root-q" placeholder="${ph}" value="${esc(v)}" autocomplete="off">`;
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
async function copyText(text, what = 'Copié') {
  try { await navigator.clipboard.writeText(text); toast(what + ' ✓'); } catch (e) { toast('Copie impossible.'); }
}

/* ---------- Préférences (appareil) ---------- */
function loadPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY)) || {}; } catch (e) { /* ignoré */ }
  if (p.autoLock === undefined && p.lockMin !== undefined && p.lockMin !== 2) p.autoLock = p.lockMin;   // réglage choisi auparavant (2 = ancienne valeur par défaut)
  delete p.lockMin;
  return Object.assign({ theme: 'auto', autoLock: -1, gmail: '', gClient: '', gCal: 'primary', gTitleOnly: true }, p);
}
let prefs = loadPrefs();
function savePrefs() { try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (e) { /* ignoré */ } applyTheme(); }
function applyTheme() { document.documentElement.dataset.theme = prefs.theme; }

/* ---------- État & persistance ---------- */
function loadState() {
  try {
    try { localStorage.removeItem('applimemo2.data.avant-1.2.3'); } catch (e) { /* ignoré */ }   // ancienne copie de sécurité (1.2.3), supprimée
    return Core.migrate(JSON.parse(localStorage.getItem(STORE_KEY)));
  } catch (e) { return Core.emptyState(); }   // données corrompues : on repart de zéro
}
let state = loadState();
const now = () => Date.now();
const touch = x => { x.updatedAt = now(); return x; };
const kill = x => { x.deletedAt = x.updatedAt = now(); return x; };   // suppression « pierre tombale »
const live = list => list.filter(x => !x.deletedAt);
const newestFirst = list => list.sort((a, b) => (a.id < b.id ? 1 : -1));
const liveNotes = () => live(state.notes);
const noteById = id => liveNotes().find(n => n.id === id) || draftOf('notes', id);

/* ---------- Nouveau document : enregistré seulement une fois rempli ----------
 * Tant qu'il n'a aucun contenu (au moins 1 caractère, ou un élément ajouté), il reste hors de « state » : ni enregistré, ni synchronisé,
 * ni listé. Quitté vide, il disparaît. Son nom, sa durée ou son classement ne comptent pas comme contenu. */
let fresh = null;   // nouveau document ouvert : { id, coll : 'notes' | 'lists', draft : le document tant qu'il n'est pas dans « state » }
const draftOf = (coll, id) => (fresh && fresh.coll === coll && fresh.draft && fresh.draft.id === id ? fresh.draft : undefined);
const written = (text, html) => !!String(text || '').trim() || Core.hasWidget(html);
/** Document (note ou mémo type) sans aucun contenu. */
function isBlank(x) {
  if (x.kind === 'template') return !written(x.text, x.html);
  const d = x.data;
  if (x.lock) return false;
  if (x.type === 'divers' || x.type === 'ecritures') return !written(d.text, d.html);
  return !d.items.length;
}
const isBlankFresh = x => !!fresh && fresh.id === x.id && isBlank(x);
/** Ouvre un nouveau document, pas encore enregistré. */
function openDraft(coll, item) { leaveFresh(); fresh = { id: item.id, coll, draft: item }; }
/** Appelé par save() : au premier contenu, le nouveau document entre dans « state ». */
function keepFresh() { if (fresh && fresh.draft && !isBlank(fresh.draft)) { state[fresh.coll].push(fresh.draft); fresh.draft = null; } }
/** On quitte le nouveau document : vide, rien n'en est gardé (rempli puis entièrement effacé : il est supprimé). */
function leaveFresh() {
  if (!fresh) return;
  const { id, coll, draft } = fresh, x = draft ? null : (coll === 'notes' ? noteById(id) : templateById(id));
  fresh = null;
  if (x && isBlank(x)) { kill(x); save(); }
}
const templateById = id => live(state.lists).find(l => l.id === id && l.kind === 'template') || draftOf('lists', id);

let saveTimer = null;
const saveHooks = [];   // fonctions appelées après chaque modification (synchronisation, Google Agenda)
function save() {
  keepFresh();
  $('#save-state').textContent = '…';
  saveHooks.forEach(f => f());
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 250);
}
function flush() {
  clearTimeout(saveTimer);
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); $('#save-state').textContent = '✓'; }
  catch (e) { $('#save-state').textContent = '⚠'; toast('Stockage plein : exporte une sauvegarde.'); }
}
window.addEventListener('pagehide', () => { if (fresh && !fresh.draft) leaveFresh(); flush(); });
window.addEventListener('pageshow', e => { if (e.persisted) render(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

/* ---------- Annuler ---------- */
function withUndo(message, action, onUndo) {   // onUndo : ce qui est hors de « state »
  const snap = JSON.stringify(state);
  action();
  save();
  toast(message, 'Annuler', () => {
    state = Core.restoreFrom(Core.migrate(JSON.parse(snap)), state, now());
    if (onUndo) onUndo();
    save(); render();
  });
}

/* ---------- Fenêtres du premier plan ----------
 * Une fenêtre ouverte par un appui d'1 s apparaît sous le doigt encore posé. Sur iPhone, le doigt qui se lève pouvait la refermer :
 * un clic n'y compte donc que si l'appui a COMMENCÉ sur elle (les clics du clavier, sans appui, restent admis). */
const pressedOn = new WeakSet();
['#sheet', '#pop'].forEach(sel => {
  const el = $(sel);
  el.addEventListener('pointerdown', () => pressedOn.add(el), true);
  el.addEventListener('click', e => { if (e.detail && !pressedOn.has(el)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
});

/* ---------- Fenêtre centrale sur fond flou : un toucher la referme (sauf sur ses boutons) ---------- */
function closePop() { const p = $('#pop'); p.hidden = true; p.innerHTML = ''; pressedOn.delete(p); }
$('#pop').addEventListener('click', e => { if (!e.target.closest('.pop-tools') && !e.target.closest('textarea')) closePop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('#pop').hidden) closePop(); });

/* ---------- Toast & feuilles modales ---------- */
let toastTimer;
function toast(msg, actionLabel, onAction) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${actionLabel ? `<button>${esc(actionLabel)}</button>` : ''}`;
  t.hidden = false;
  if (actionLabel) $('button', t).onclick = () => { t.hidden = true; onAction(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), actionLabel ? 6000 : 2500);
}
/** Fenêtre au centre de l'écran, sur fond légèrement flouté ; un toucher en dehors la referme. */
function openSheet(html, bind) {
  const s = $('#sheet');
  s.innerHTML = `<div class="sheet-card">${html}</div>`;
  s.hidden = false;
  s.onclick = e => { if (e.target === s) closeSheet(); };
  const card = $('.sheet-card', s);
  bind && bind(card);
  return card;
}
function closeSheet() { const s = $('#sheet'); s.hidden = true; s.innerHTML = ''; pressedOn.delete(s); }
function confirmSheet(title, okLabel, onOk) {
  openSheet(`<h3>${esc(title)}</h3><div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-red" data-ok>${esc(okLabel)}</button></div>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => { closeSheet(); onOk(); };
  });
}
/** Le premier toucher dans le champ sélectionne tout son contenu (à remplacer d'un coup) ; le suivant place le curseur normalement. */
function selectOnTap(input) {
  let armed = true;
  input.addEventListener('click', () => {
    if (!armed) return;
    armed = false;
    setTimeout(() => input.setSelectionRange(0, input.value.length), 0);   // différé : iOS replace le curseur après le clic
  });
  input.addEventListener('blur', () => { armed = true; });
}
/** Demande un texte : onOk(valeur, champs du formulaire). extra : champs supplémentaires. */
function promptSheet(title, { label = '', value = '', okLabel = 'OK', prefix = '', extra = '' } = {}, onOk) {
  openSheet(`<h3>${esc(title)}</h3><form><label>${esc(label)}<div class="row">${prefix ? `<span style="font-weight:600">${esc(prefix)}</span>` : ''}
    <input type="text" name="v" value="${esc(value)}" autocomplete="off" class="grow"></div></label>${extra}
    <div class="row" style="margin-top:12px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">${esc(okLabel)}</button></div></form>`, c => {
    const input = $('input', c); selectOnTap(input); setTimeout(() => { input.focus(); input.select(); }, 50);
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => { e.preventDefault(); const v = input.value, fields = new FormData(e.target); closeSheet(); onOk(v, fields); };
  });
}

/* ---------- Routeur (hash) ----------
 * #/menu  #/classeurs  #/classeur/<id>  #/classeur/<id>/note/<id>  #/memos  #/memos/type/<type>  #/memos/modele/<id>
 * #/note/<id>  #/biblio  #/tag/<clé>  #/reglages  #/calendrier  #/mdp  #/mdp/<dossier> (Mes mots de passe) */
const VIEWS = {};            // rempli par les fichiers de pages : VIEWS[nom] = (app, params) => …
let renderTok = 0;           // invalide les rendus asynchrones périmés
const TITLES = { menu: `APPLI MEMO / version N° ${appShown()}`, classeurs: 'CLASSEURS', memos: 'MÉMOS', biblio: 'BIBLIOTHÈQUE', reglages: 'PRÉFÉRENCES', calendrier: 'CALENDRIER', calnote: 'NOTE CALENDRIER' };
const TAB_OF = { calnote: 'memos', mdp: 'memos', classeurs: 'classeurs', classeur: 'classeurs', memos: 'memos', type: 'memos', modele: 'memos', note: 'memos', biblio: 'biblio', tag: 'biblio' };
const PARENT = { calnote: '#/memos/type/divers', mdp: '#/memos/type/password', type: '#/memos', modele: '#/memos/type/divers', tag: '#/biblio', reglages: '#/menu', calendrier: '#/menu' };
/** Onglet d'une page : une note ouverte depuis un classeur reste dans l'onglet Classeurs. */
const tabOf = r => (r.name === 'note' && r.binder ? 'classeurs' : TAB_OF[r.name]);

function parseRoute(hash = location.hash) {
  const parts = decodeURIComponent(hash.replace(/^#\/?/, '')).split('/').filter(Boolean);
  const name = parts[0] || 'menu';
  if (name === 'memos' && parts[1] === 'type') return { name: 'type', type: parts[2] };
  if (name === 'memos' && parts[1] === 'modele') return { name: 'modele', id: parts[2] };
  if (name === 'classeur') return parts[2] === 'note' ? { name: 'note', id: parts[3], binder: parts[1] } : { name: 'classeur', id: parts[1] };
  if (name === 'note') return { name: 'note', id: parts[1] };
  if (name === 'tag') return { name: 'tag', key: parts[1] };
  if (name === 'mdp') return { name, id: parts[1] || '' };
  return { name: VIEWS[name] ? name : 'menu' };
}
/** Page « au-dessus » dans l'arborescence (null : page racine). */
function parentHash(r) {
  if (r.name === 'mdp' && r.id) { const up = mdpParent(r.id); return up ? '#/mdp/' + up : '#/mdp'; }
  if (r.name === 'classeur') { const b = binderById(r.id), up = b && parentOf(b); return up ? '#/classeur/' + up : '#/classeurs'; }
  if (r.name === 'modele') { const l = templateById(r.id); return '#/memos/type/' + (l && l.tt || 'divers'); }   // un modèle d'écriture revient à la page Écritures
  if (r.name !== 'note') return PARENT[r.name] || null;
  if (r.binder) return binderExists(r.binder) ? '#/classeur/' + r.binder : '#/classeurs';
  const n = noteById(r.id);
  return n ? '#/memos/type/' + n.type : '#/memos';
}

/* Mémoire par onglet : on retrouve la dernière fenêtre ouverte dans un onglet en y revenant depuis un autre ; un clic sur l'onglet déjà actif ramène à sa racine. */
const tabLast = {};
const rememberedHash = tab => {
  const h = tabLast[tab]; if (!h) return '#/' + tab;
  const r = parseRoute(h);
  const gone = (r.name === 'note' && (!noteById(r.id) || (r.binder && !binderExists(r.binder))))
    || (r.name === 'modele' && !templateById(r.id)) || (r.name === 'classeur' && !binderExists(r.id));
  return gone ? '#/' + tab : h;   // la note, le classeur ou la liste type a été supprimé : retour à la racine
};
function nav(hash) { if (location.hash === hash) render(); else location.hash = hash; }

/* ---------- Dernier fichier ouvert : à l'accueil, un toucher sur la barre du haut le rouvre ----------
 * Fichier = note, mémo, note type ou classeur. On garde les derniers, sur l'appareil : un fichier supprimé laisse la place au précédent. */
const LAST_KEY = 'applimemo2.last';   // adresses, la plus récente d'abord
const lastList = () => { try { const l = JSON.parse(localStorage.getItem(LAST_KEY)); return Array.isArray(l) ? l.filter(h => typeof h === 'string') : []; } catch (e) { return []; } };
let shownPage = { hash: '', route: null };
/** Appelé par render(). Revenir à un classeur depuis ce qu'il contient (flèche retour) n'est pas l'ouvrir : la note reste la dernière. */
function rememberOpened(r) {
  const hash = location.hash, from = shownPage.route;
  if (hash === shownPage.hash) return;   // simple réaffichage de la même page
  shownPage = { hash, route: r };
  if (r.name === 'note' && r.id) {   // ouverte par glissement sur la barre (swipe.js) : pas d'onglet tant que son contenu n'est pas modifié (voir plus bas)
    if (r.id === swipeOpened) pendingTab = r.id; else { pendingTab = ''; addOpenTab(r.id, hash); }
    swipeOpened = '';
  }
  if (!['note', 'modele', 'classeur'].includes(r.name)) return;
  const inside = from && (from.name === 'note' ? from.binder : from.name === 'classeur' ? from.id : '');
  if (r.name === 'classeur' && inside && subtreeIds(r.id).includes(inside)) return;
  try { localStorage.setItem(LAST_KEY, JSON.stringify([hash, ...lastList().filter(h => h !== hash)].slice(0, 10))); } catch (e) { /* ignoré */ }
}
function openLast() {
  for (const hash of lastList()) {
    const r = parseRoute(hash);
    if (r.name === 'note' && noteById(r.id)) return nav(r.binder && !binderExists(r.binder) ? '#/note/' + r.id : hash);
    if ((r.name === 'modele' && templateById(r.id)) || (r.name === 'classeur' && binderExists(r.id))) return nav(hash);
  }
  toast('Aucun fichier ouvert récemment.');
}

/* ---------- Onglets de l'accueil : les notes ouvertes pendant cette session (6 au plus) ----------
 * Par défaut, aucun onglet à l'ouverture de l'appli. Avec la préférence « Garder les onglets » (prefs.keepTabs), ils sont enregistrés sur l'appareil
 * et retrouvés à l'ouverture. Une note déjà présente garde sa place ; au-delà de 6, la plus ancienne part. Pas d'onglet pour les classeurs.
 * Tant qu'il y a un onglet, la barre du haut n'ouvre plus le dernier fichier (voir plus bas) et le titre de l'appli est caché. */
const OPEN_TABS_MAX = 6;
const TABS_KEY = 'applimemo2.tabs';
let openTabs = [];   // { id, hash } : la plus ancienne d'abord
let lastTabId = '';
/** Enregistre les onglets (préférence cochée) ou efface l'enregistrement (décochée). */
function saveTabs() {
  try { if (prefs.keepTabs) localStorage.setItem(TABS_KEY, JSON.stringify({ tabs: openTabs, last: lastTabId })); else localStorage.removeItem(TABS_KEY); } catch (e) { /* ignoré */ }
}
(() => {   // à l'ouverture de l'appli
  if (!prefs.keepTabs) return;
  try {
    const s = JSON.parse(localStorage.getItem(TABS_KEY)) || {};
    openTabs = (Array.isArray(s.tabs) ? s.tabs : []).filter(t => t && typeof t.id === 'string' && typeof t.hash === 'string').slice(-OPEN_TABS_MAX);
    lastTabId = typeof s.last === 'string' ? s.last : '';
  } catch (e) { /* ignoré */ }
})();
let swipeOpened = '', pendingTab = '';   // note qu'un glissement va ouvrir ; note ouverte ainsi, qui n'a pas encore d'onglet
document.addEventListener('input', e => {   // le contenu de la note est modifié : elle devient un onglet
  if (!pendingTab || !e.target.closest || !e.target.closest('#app .rte') || parseRoute().id !== pendingTab) return;
  addOpenTab(pendingTab, location.hash); pendingTab = '';
});
function addOpenTab(id, hash) {
  const t = openTabs.find(x => x.id === id);
  if (t) t.hash = hash; else openTabs.push({ id, hash });
  while (openTabs.length > OPEN_TABS_MAX) openTabs.shift();
  lastTabId = id;
  saveTabs();
}
/** Appelé par render() : dessine les onglets dans la barre du haut de l'accueil (une note supprimée n'a plus d'onglet). */
function renderTopTabs(r) {
  const kept = openTabs.filter(t => noteById(t.id));
  if (kept.length !== openTabs.length) { openTabs = kept; saveTabs(); }
  const box = $('#top-tabs'), show = r.name === 'menu' && openTabs.length > 0;
  box.hidden = !show;
  $('.top-row').classList.toggle('has-otabs', show);
  document.body.classList.toggle('has-otabs', show);
  box.innerHTML = show ? openTabs.map(t => { const n = noteById(t.id);
    const color = docColor(n, parseRoute(t.hash).binder || '');   // la couleur qu'a la note dans son classeur
    return `<button type="button" role="tab" class="top-tab ${t.id === lastTabId ? 'on' : ''} ${color ? 'colored' : ''} ${isEph(n) ? 'eph' : ''}" style="${colorVars(color)}" data-tab="${t.id}" title="${esc(noteTitle(n))}" aria-selected="${t.id === lastTabId}"><span class="tt-i">${noteIcon(n)}</span><span class="tt-n">${esc(noteTitle(n))}</span></button>`; }).join('') : '';
}
/** Ferme un onglet (la note, elle, reste). */
function closeOpenTab(id) {
  openTabs = openTabs.filter(t => t.id !== id);
  if (lastTabId === id) lastTabId = '';
  saveTabs(); renderTopTabs(parseRoute());
}
/* Gestes sur un onglet : balayé vers le haut, il se ferme ; glissé sur le côté, il change de place parmi les autres.
 * Un geste trop court remet tout en place (et n'ouvre pas la note). */
(() => {
  const box = $('#top-tabs'), CLOSE_DY = 26, EASE = 'transform .15s, opacity .15s';
  let el = null, mode = '', x0 = 0, y0 = 0, dx = 0, dy = 0, from = 0, to = 0, rects = [], els = [];
  box.addEventListener('pointerdown', e => {
    el = e.button > 0 ? null : e.target.closest('button[data-tab]');
    if (!el) return;
    x0 = e.clientX; y0 = e.clientY; dx = dy = 0; mode = '';
    els = [...box.querySelectorAll('button[data-tab]')]; rects = els.map(b => b.getBoundingClientRect()); from = to = els.indexOf(el);
    els.forEach(b => { b.style.transition = 'none'; });
    try { el.setPointerCapture(e.pointerId); } catch (x) { /* ignoré */ }
  });
  box.addEventListener('pointermove', e => {
    if (!el) return;
    dx = e.clientX - x0; dy = Math.min(0, e.clientY - y0);   // vers le bas : rien
    if (!mode && Math.max(-dy, Math.abs(dx)) > 8) mode = Math.abs(dx) > -dy ? 'move' : 'up';   // la direction se décide une fois
    if (mode === 'up') { el.style.transform = `translateY(${dy}px)`; el.style.opacity = String(Math.max(.25, 1 + dy / 80)); }
    if (mode === 'move') {
      el.style.transform = `translateX(${dx}px)`; el.style.zIndex = '2'; el.style.opacity = '.9';
      const mid = rects[from].left + rects[from].width / 2 + dx;   // la nouvelle place : le logement dont le centre est le plus proche
      to = rects.reduce((best, r, k) => (Math.abs(r.left + r.width / 2 - mid) < Math.abs(rects[best].left + rects[best].width / 2 - mid) ? k : best), 0);
      els.forEach((b, k) => {
        if (k === from) return;
        const slot = from < to && k > from && k <= to ? k - 1 : from > to && k < from && k >= to ? k + 1 : k;   // les autres s'écartent
        b.style.transition = 'transform .12s'; b.style.transform = slot === k ? '' : `translateX(${rects[slot].left - rects[k].left}px)`;
      });
    }
  });
  const end = e => {
    if (!el) return;
    const b = el, m = mode; el = null; mode = '';
    if (m === 'up' && dy <= -CLOSE_DY && e.type === 'pointerup') {
      b.style.transition = EASE; b.style.transform = 'translateY(-70px)'; b.style.opacity = '0';
      setTimeout(() => closeOpenTab(b.dataset.tab), 140);
    } else if (m === 'move' && to !== from && e.type === 'pointerup') {
      const [t] = openTabs.splice(from, 1); openTabs.splice(to, 0, t);
      saveTabs(); renderTopTabs(parseRoute());
    } else els.forEach(x => { x.style.transition = EASE; x.style.transform = ''; x.style.opacity = ''; x.style.zIndex = ''; });
    if (!m) return;
    box.dataset.swiped = '1'; setTimeout(() => { delete box.dataset.swiped; }, 0);   // le « click » qui suit le geste n'ouvre pas la note
  };
  box.addEventListener('pointerup', end);
  box.addEventListener('pointercancel', end);
})();
$('#top-tabs').addEventListener('click', e => {
  if ($('#top-tabs').dataset.swiped) return;
  const b = e.target.closest('button[data-tab]'), t = b && openTabs.find(x => x.id === b.dataset.tab); if (!t) return;
  const r = parseRoute(t.hash);
  nav(r.binder && !binderExists(r.binder) ? '#/note/' + t.id : t.hash);
});

/* ---------- Page MENU d'accueil (barre du bas masquée) ---------- */
/* Première rangée du Menu : glisser vers la gauche en partant de « Note datée » (vers « Notes ») rétracte les 3 boutons ; il reste une flèche ‹ et, à sa droite,
 * une barre de recherche (sur la largeur des 3 boutons). La flèche (ou un glissé vers la droite, ou un défilement latéral inverse) remet les boutons. Entrée : la recherche
 * s'ouvre dans Accès rapide (« Rechercher dans tous les mémos… »). L'état est gardé tant que l'appli est ouverte ; l'aspect de départ est inchangé. */
let menuFold = false;
function menuFoldInit(app) {
  const row = $('#menu-row1', app), q = $('#menu-q', app), dated = $('[data-go=dated]', row);
  const set = on => {
    menuFold = on; row.classList.toggle('fold', on);
    $$('.menu-small', row).forEach(b => (b.tabIndex = on ? -1 : 0)); $('#menu-unfold', row).tabIndex = on ? 0 : -1; q.tabIndex = on ? 0 : -1;
    if (!on) q.blur();
  };
  set(menuFold);
  $('#menu-unfold', row).onclick = () => set(false);
  $('#menu-find', row).onsubmit = e => {
    e.preventDefault(); libFullQ = q.value; libOverview = true; q.blur();
    nav('#/biblio');
  };
  let g = null;   // geste en cours : { x, y, from }
  row.addEventListener('pointerdown', e => { g = { x: e.clientX, y: e.clientY, from: e.target.closest('[data-go=dated]') ? 'dated' : e.target.closest('.menu-find') ? 'find' : '' }; });
  row.addEventListener('pointermove', e => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (Math.abs(dx) < 28 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
    if (!menuFold && g.from === 'dated' && dx < 0) set(true);
    else if (menuFold && g.from === 'find' && dx > 0 && document.activeElement !== q) set(false);
    else return;
    row.dataset.swiped = '1'; setTimeout(() => { delete row.dataset.swiped; }, 0); g = null;
  });
  ['pointerup', 'pointercancel'].forEach(t => row.addEventListener(t, () => { g = null; }));
  row.addEventListener('click', e => { if (row.dataset.swiped) { e.preventDefault(); e.stopPropagation(); } }, true);   // le « click » qui suit le geste n'ouvre pas « Note datée »
  row.addEventListener('wheel', e => {   // pavé tactile / molette latérale
    if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < 1.5 * Math.abs(e.deltaY)) return;
    if (!menuFold && e.deltaX > 0 && e.target.closest('[data-go=dated]')) { set(true); e.preventDefault(); }
    else if (menuFold && e.deltaX < 0) { set(false); e.preventDefault(); }
  }, { passive: false });
}
VIEWS.menu = app => {
  // 4 lignes : 3 petits boutons (Notes · Note rapide · Note datée), 2 lignes de grands boutons (Accès rapide et Bibliothèque se partagent un carré), 3 petits boutons (Préférences · Calendrier · Améliorations)
  const btn = (cls, attrs, ic, lab) => `<button type="button" class="${cls}" ${attrs}><span class="mi">${ic}</span><strong>${lab}</strong></button>`;
  const big = (go, ic, lab) => btn('menu-btn', `data-go="${go}"`, ic, lab);
  app.innerHTML = `<div class="menu-wrap"><div class="menu-grid">
    <div class="menu-row1${menuFold ? ' fold' : ''}" id="menu-row1"><div class="menu-top">${btn('menu-small', 'id="menu-newnote"', '📝', 'Notes')}${btn('menu-small', 'id="menu-note"', QUICK_ICON, 'Note rapide')}${btn('menu-small', 'data-go="dated"', DATED_ICON, 'Note datée')}</div>
      <form class="menu-find" id="menu-find" role="search"><button type="button" class="menu-unfold" id="menu-unfold" aria-label="Remettre les boutons">‹</button><input type="search" id="menu-q" placeholder="Rechercher un mémo…" autocomplete="off" enterkeyhint="search"></form></div>
    ${big('classeurs', FAN_ICON, 'Classeurs')}${big('memos', MEMO_ICON, 'Mémos')}
    <div class="menu-half">${big('quick', STAR_ICON, 'Accès rapide')}${big('biblio', LIB_ICON, 'Bibliothèque')}</div><button type="button" class="menu-btn menu-create" id="menu-add">${CREATE_RING}<span class="mi">＋</span><strong>Créer</strong></button>
    <div class="menu-top">${btn('menu-small', 'data-go="reglages"', GEAR_ICON, 'Préférences')}${btn('menu-small', 'data-go="calendrier"', CAL_ICON, 'Calendrier')}${btn(`menu-small menu-amelio ${ameliIsOn() ? 'on' : ''}`, `id="menu-amelio" aria-pressed="${ameliIsOn()}"`, AMELIO_ICON, 'Améliorations')}</div></div></div>`;
  $$('[data-go]', app).forEach(b => (b.onclick = () => {
    const v = b.dataset.go;
    if (v === 'reglages') return nav('#/reglages');
    if (v === 'calendrier') { calReset(); calAutoConnect(); return nav('#/calendrier'); }   // depuis le Menu : toujours la journée en cours
    if (v === 'dated') return datedSheet();
    if (v === 'biblio' || v === 'quick') { libOverview = v === 'quick'; return nav('#/biblio'); }   // Bibliothèque et Accès rapide : deux boutons distincts
    nav(v === 'memos' ? '#/memos' : rememberedHash(v));   // « Mémos » depuis le menu : toujours la page des rubriques
  }));
  if (Gcal.autoReady()) Gcal.preload();   // le script de Google est prêt quand on touche « Calendrier »
  menuFoldInit(app);
  $('#menu-note', app).onclick = quickNote;
  $('#menu-newnote', app).onclick = () => createNoteFlow('divers');   // « Notes » : une nouvelle note (la liste est dans Mémos)
  $('#menu-add', app).onclick = quickAddSheet;
  $('#menu-amelio', app).onclick = ameliToggle;
};

/* Couleurs par rubrique : barre du haut (--sbar) et fond de page (--sbg), voir styles.css « body[data-sect] ».
 * MENU et Préférences gardent le jaune d'origine. */
const SECT_BAR = { classeurs: '#3d7edb', memos: '#e39f17', lib: '#9278b0', quick: '#b3b3b3', cal: '#e8716d' };
function sectionOf(r) {
  if (r.name === 'biblio') return libOverview ? 'quick' : 'lib';   // Accès rapide = page 2/2 de la Bibliothèque
  if (r.name === 'tag') return 'lib';
  if (r.name === 'calendrier') return 'cal';
  if (r.name === 'classeurs' || r.name === 'classeur') return 'classeurs';
  return TAB_OF[r.name] === 'memos' ? 'memos' : '';
}
/** color : couleur d'un classeur (sa page, ou la page d'un document qui y est rangé), sinon ''. */
function applySection(sect, color = '') {
  const body = document.body;
  if (sect) body.dataset.sect = sect; else delete body.dataset.sect;
  body.classList.toggle('binder-colored', !!color);
  body.classList.toggle('bar-light', !!color && isLightColor(color));
  if (color) { body.style.setProperty('--bc', color); body.style.setProperty('--bc-bg', paleColor(color)); body.style.setProperty('--bc-soft', softColor(color)); }
  else ['--bc', '--bc-bg', '--bc-soft'].forEach(p => body.style.removeProperty(p));
  const m = $('meta[name=theme-color]'); if (m) m.content = color || SECT_BAR[sect] || '#c4a33f';
}

let slideDir = 0;   // sens du dernier glissement entre rubriques (+1 suivante, −1 précédente) : anime l'arrivée de la page, voir swipe.js
function render() {
  closeSheet();
  const r = parseRoute(), app = $('#app');
  if (fresh && !((r.name === 'note' || r.name === 'modele') && r.id === fresh.id)) leaveFresh();
  renderTok++;
  rememberOpened(r);
  const n = r.name === 'note' ? noteById(r.id) : null;
  const tab = tabOf(r);
  $$('#tabbar button').forEach(b => b.classList.toggle('on', b.dataset.view === tab));
  if (tab) tabLast[tab] = location.hash || '#/' + tab;
  $('#view-title').textContent = TITLES[r.name] || '';
  $('#view-title').classList.remove('tt', 'eph'); topSub = r.name === 'reglages' ? `AppliMémo · version ${appShown()}` : ''; titleEdit = null; topOpts = null;   // Préférences : nom et version sous le titre
  $('.top-row').classList.remove('has-tgl');
  titleHome = ['classeurs', 'memos', 'biblio'].includes(r.name) || (r.name === 'type' && r.type === 'divers');   // « divers » : la page titrée MÉMOS
  $('#view-title').setAttribute('aria-label', onNotesPage() ? 'Notes éphémères arrivées à échéance' : titleHome ? 'Retour au menu' : r.name === 'menu' ? 'Rouvrir le dernier fichier' : 'Boutons de la page');
  const binder = r.name === 'classeur' && binderById(r.id);
  const tpl = r.name === 'modele' && templateById(r.id);   // un mémo type prend la couleur prévue pour ses notes
  const color = n ? docColor(n, r.binder) : tpl ? tpl.pColor || '' : (binder && binder.color) || '';
  applySection(sectionOf(r), color);
  document.body.classList.toggle('doc-colored', (!!n || !!tpl) && !!color);   // document d'un classeur coloré : son contenu l'est aussi
  if (bigFor !== location.hash) { bigFor = location.hash; bigTitle = true; document.body.classList.remove('top-away'); }   // une autre page : le titre est de nouveau en grand, la partie haute déployée
  document.body.classList.toggle('big-title', bigTitle && r.name === 'note');
  document.body.classList.toggle('on-menu', r.name === 'menu');
  document.body.classList.toggle('on-note', r.name === 'note');
  document.body.classList.toggle('on-cal', r.name === 'calendrier');
  { const fr = $('#filter-rows'); fr.hidden = true; fr.innerHTML = ''; }   // lignes de filtres : propres à la liste complète d'Accès rapide
  { const cb = $('#cal-bar'); cb.hidden = true; cb.innerHTML = ''; }   // choix de la période : propre au Calendrier
  libChrome();
  viewButton(r);
  renderTopTabs(r);
  { // à gauche de la barre du haut : flèches « page précédente » + icône de la rubrique
    // rubrique Mémos : l'icône du type consulté (Adresses mail, Anniversaires…), celle des Mémos ailleurs
    const memoIco = r.name === 'type' && TYPE_META[r.type] ? TYPE_META[r.type].icon : r.name === 'mdp' ? TYPE_META.password.icon : n ? noteIcon(n) : r.name === 'calnote' ? CALNOTE_ICON : r.name === 'memos' ? MEMO_ICON : '📝';
    const ico = r.name === 'calendrier' ? CAL_ICON : { classeurs: FAN_ICON, memos: memoIco, biblio: libOverview ? STAR_ICON : LIB_ICON }[tab] || '';
    const ti = $('#top-ico'); ti.innerHTML = ico; ti.hidden = !ico;
    const up = !!parentHash(r) && r.name !== 'calendrier';   // Calendrier : son icône seule ramène au Menu
    $('#top-arrow').hidden = !up;
    $('#top-back').hidden = !ico && !up;
  }
  setActions(null);
  $('#tag-slot').innerHTML = ''; delete $('#ft-view').dataset.on;   // #raccourcis et onglet « Affichage » : remplis par la page d'une note
  VIEWS[r.name](app, r);
  if (barsFor !== location.hash) { barsFor = location.hash; presetBars(topOpts ? topOpts.get() : ''); }   // une autre page : les bandes s'ouvrent comme le réglage de la page (rétractées par défaut)
  Hist.open();
  syncTop();
  window.scrollTo(0, 0);
  if (slideDir) { app.removeAttribute('data-slide'); void app.offsetWidth; app.setAttribute('data-slide', slideDir > 0 ? 'next' : 'prev'); slideDir = 0; } else app.removeAttribute('data-slide');
}

/* ---------- Barre du haut ----------
 * Les boutons d'une page s'ouvrent dans la LUCARNE, une fenêtre au centre de l'écran, par un clic sur le titre (un second clic sur le titre,
 * ou en dehors, la referme). Sous la barre, une bande (#fmt-strip) : « Mise en forme » et « Ajouts » (dès que la page contient un texte à
 * remplir, .rte ; chacun 2 lignes que l'on rétracte / déplie, voir Rich.mountRows) et « annuler / rétablir » (pages modifiables, voir annuler.js). */
let topActions = [];
let barOpen = false;
let titleEdit = null;   // { name, fn } : la page peut être renommée (ligne « nom ✏️ » en haut de la lucarne)
let topOpts = null;     // { get(), set(v) } : réglage « options déployées à l'ouverture » de la page (voir setBarOpts)
let topSub = '';        // petite ligne sous le titre (type d'un mémo nommé)
let titleHome = false;  // Classeurs, Mémos, Bibliothèque, Accès rapide : toucher le titre ramène au Menu
/* Notes et mémos : à l'ouverture, le titre occupe toute la barre du haut, en grand (seuls restent l'icône, l'étoile et le sablier) ; un toucher sur
 * la barre rend l'affichage habituel, et un toucher sur sa partie vide (hors boutons et titre) remet le titre en grand. */
let bigTitle = true, bigFor = '';   // bigFor : la page pour laquelle bigTitle vaut
function setBig(on) { bigTitle = on; document.body.classList.toggle('big-title', on && parseRoute().name === 'note'); updateTop(); }
/** Titre d'une page de mémo : « icône + nom » dans la barre du haut ; onEdit : renommer. */
function setNoteTitle({ icon, name, sub, onEdit, extra = '' }) {
  titleEdit = onEdit ? { name, fn: onEdit } : null;
  const t = $('#view-title');
  t.classList.add('tt');
  t.innerHTML = `<span class="tt-ico">${icon}</span><span class="tt-name">${esc(name)}</span>${extra}`;
  topSub = sub || ''; syncTop();
}
const setTitle = t => { $('#view-title').textContent = t; };
/** Boutons de la page : [{ icon, label, fn, cls }]. */
function setActions(list) { topActions = list || []; if (!topActions.length) barOpen = false; syncTop(); }
/* « Options déployées à l'ouverture » : pour chaque note, les bandes Mise en forme / Ajouts / Affichage s'ouvrent déployées ou rétractées.
 * Réglage de la page : chaîne de 3 chiffres (« 101 »), rien = tout rétracté. La page le déclare par setBarOpts({ get, set }). */
const BAR_OPTS = [['Mise en forme', 'fmt'], ['Ajouts', 'add'], ['Affichage', 'view']];
let barsFor = null;   // adresse de la page dont les bandes ont déjà été réglées (un simple réaffichage ne les referme pas)
const setBarOpts = o => { topOpts = { get: () => (/^[01]{3}$/.test(o.get() || '') ? o.get() : '000'), set: o.set }; };
function presetBars(flags) {
  const f = /^[01]{3}$/.test(flags || '') ? flags : '000';
  if (typeof Rich !== 'undefined') BAR_OPTS.forEach(([, k], i) => { const b = Rich.bars && Rich.bars[k]; if (b) b.setOpen(f[i] === '1'); });
}
/** Les bandes que la page possède : Mise en forme et Ajouts s'il y a un texte, Affichage sur la page d'une note. */
const barsHere = () => [!!$('#app .rte'), !!$('#app .rte'), !!$('#ft-view').dataset.on];
function paintBarOpts() {
  const bp = $('#bar-pop'), f = topOpts.get(), here = barsHere(), on = BAR_OPTS.filter((_, i) => here[i] && f[i] === '1').length, all = here.filter(Boolean).length;
  const main = $('[data-oall]', bp); main.checked = on > 0; main.indeterminate = on > 0 && on < all;
  $$('[data-oi]', bp).forEach(c => { c.checked = f[+c.dataset.oi] === '1'; });
}
$('#bar-pop').addEventListener('change', e => {
  const c = e.target; if (!topOpts || !c.matches('[data-oall], [data-oi]')) return;
  const f = topOpts.get().split(''), here = barsHere();
  if (c.matches('[data-oall]')) here.forEach((h, i) => { if (h) f[i] = c.checked ? '1' : '0'; }); else f[+c.dataset.oi] = c.checked ? '1' : '0';
  topOpts.set(f.join('')); paintBarOpts();
});
function renderBarPop(show) {
  const bp = $('#bar-pop'); bp.hidden = !show;
  if (!show) return;
  const head = $('.bp-title', bp);
  head.classList.toggle('rn', !!titleEdit);
  if (titleEdit) head.innerHTML = `<button type="button" class="bp-rename" data-rename title="Renommer"><span class="bp-name">${esc(titleEdit.name)}</span><span class="bp-pen" aria-label="Renommer">✏️</span></button>`;
  else head.textContent = ($('#view-title').innerText || '').replace(/\s+/g, ' ').trim();
  const btn = (a, i) => `<button type="button" data-i="${i}" class="${a.cls || ''}"><span>${a.icon}</span>${esc(a.label)}</button>`;
  $('.bp-grid:not(.bp-danger)', bp).innerHTML = topActions.map((a, i) => (a.cls === 'danger' ? '' : btn(a, i))).join('');
  const opts = $('.bp-opts', bp), here = barsHere();
  opts.hidden = !topOpts || !here.some(Boolean);
  opts.innerHTML = opts.hidden ? '' : `<label class="bp-opt-all"><input type="checkbox" data-oall> Options déployées à l’ouverture</label>
    <div class="bp-opt-sub">${BAR_OPTS.map(([l], i) => (here[i] ? `<label><input type="checkbox" data-oi="${i}"> ${l}</label>` : '')).join('')}</div>`;
  if (!opts.hidden) paintBarOpts();
  $('.bp-danger', bp).innerHTML = topActions.map((a, i) => (a.cls === 'danger' ? btn(a, i) : '')).join('');   // Supprimer : sous les options
}
function updateTop() { document.documentElement.style.setProperty('--toph', $('.topbar').offsetHeight + 'px'); }
function syncTop() {
  renderBarPop(barOpen && topActions.length > 0);
  const hasText = !!$('#app .rte'), editable = typeof Hist !== 'undefined' && !!Hist.target();
  const viewing = !!$('#ft-view').dataset.on, tagged = $('#tag-slot').childElementCount > 0;
  $('#tag-slot').hidden = !tagged;
  $('.fmt-head').classList.toggle('has-tags', tagged);   // bande resserrée sur téléphone, voir styles.css
  $('#fmt-strip').hidden = !hasText && !editable && !viewing && !tagged;
  ['#ft-view', '#view-bar'].forEach(s => { $(s).hidden = !viewing; });
  ['#ft-fmt', '#ft-add', '#fmt-bar', '#add-bar'].forEach(s => { $(s).hidden = !hasText; });
  $('#hist').hidden = !editable;
  if (!hasText) $('#fmt-pop').hidden = true;
  const sub = $('#top-sub'); sub.textContent = topSub; sub.hidden = !topSub;
  document.body.toggleAttribute('data-sub', !!topSub);
  updateTop();
}
const toggleBar = open => { barOpen = open; syncTop(); };
// lucarne : un clic en dehors la ferme ; un bouton la ferme puis lance son action
$('#bar-pop').addEventListener('click', e => {
  if (e.target === $('#bar-pop')) return toggleBar(false);
  if (e.target.closest('[data-rename]')) { const t = titleEdit; toggleBar(false); if (t) t.fn(); return; }
  const b = e.target.closest('button[data-i]'), a = b && topActions[+b.dataset.i];
  if (a) { toggleBar(false); a.fn(); }
});
// La hauteur de la barre change aussi sans re-rendu (mise en forme rétractée / dépliée) : le contenu doit toujours rester sous elle
if (window.ResizeObserver) new ResizeObserver(updateTop).observe($('.topbar'));
document.addEventListener('transitionend', e => { if (e.target.closest && e.target.closest('.topbar')) updateTop(); });
document.addEventListener('fmtlayout', updateTop);   // émis par Rich.mountBar à chaque rétractation / dépliage d'une ligne
window.addEventListener('resize', updateTop);
const titleEl = $('#view-title');
const onNotesPage = () => { const r = parseRoute(); return r.name === 'type' && r.type === 'divers'; };   // la page Notes : sa barre du haut ouvre la fenêtre des éphémères (echeances.js)
const titleClick = e => {
  if (e.target.closest('button, a') || parseRoute().name === 'menu' || onNotesPage()) return;   // à l'accueil et sur la page Notes, c'est toute la barre qui agit (voir plus bas)
  if (parseRoute().name === 'calendrier') return calOptions();
  if (titleHome) return nav('#/menu');
  toggleBar(!barOpen);
};
titleEl.addEventListener('contextmenu', e => e.preventDefault());
$('.topbar').addEventListener('click', e => {   // titre en grand (voir setBig) ; capture : avant le clic du titre
  if (parseRoute().name !== 'note') return;
  const t = e.target;
  if (typeof noteSwipe !== 'undefined' && Date.now() < noteSwipe.quiet) { e.stopPropagation(); e.preventDefault(); return; }   // fin d'un glissement (swipe.js)
  if (document.body.classList.contains('top-away')) { e.stopPropagation(); e.preventDefault(); setAway(false); return; }   // un toucher sur le liseré redéploie la partie haute
  if (document.body.classList.contains('big-title')) {
    if (t.closest('button, a')) return;   // l'étoile garde son rôle
    e.stopPropagation(); setBig(false);
  } else if (t.closest('.top-row, #top-sub') && !t.closest('button, a, #view-title')) setBig(true);   // la partie vide de la barre
}, true);
/* Partie haute rétractable (notes) : glisser vers le haut sur la barre (titre, mise en forme, ajouts, affichage) la replie ; il reste un liseré, qu'on tire vers le bas
 * (ou qu'on touche) pour la remettre en place. Elle se redéploie d'elle-même en changeant de page. Le défilement du texte (clavier ouvert) ne la touche pas. */
function setAway(on) {
  document.body.classList.toggle('top-away', !!on && parseRoute().name === 'note');
  if (typeof noteSwipe !== 'undefined') noteSwipe.quiet = Date.now() + 400;   // le clic qui suit un glisser à la souris ne compte pas
  updateTop();
}
{
  const bar = $('.topbar'); let g = null;
  bar.addEventListener('pointerdown', e => {
    g = parseRoute().name === 'note' && e.isPrimary && !(e.pointerType === 'mouse' && e.button) && !e.target.closest('.fmt-grip, .fmt-reveal, .top-tab') && $('#sheet').hidden && $('#pop').hidden ? { x: e.clientX, y: e.clientY } : null;
  });
  bar.addEventListener('pointermove', e => {
    if (!g) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y, away = document.body.classList.contains('top-away');
    if (!away && dy < -36 && -dy > 1.4 * Math.abs(dx)) { g = null; setAway(true); }
    else if (away && dy > 20 && dy > 1.4 * Math.abs(dx)) { g = null; setAway(false); }
  });
  ['pointerup', 'pointercancel'].forEach(t => bar.addEventListener(t, () => { g = null; }));
}
titleEl.addEventListener('click', titleClick);
// accueil : toute la barre du haut rouvre le dernier fichier (au clavier : Entrée sur le titre)
$('.topbar').addEventListener('click', e => { if (e.target.closest('button, a')) return; if (parseRoute().name === 'menu' && !openTabs.length) openLast(); else if (onNotesPage()) dueOpen(); });   // avec des onglets : ne fait plus rien
titleEl.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (document.body.classList.contains('big-title')) setBig(false); else if (parseRoute().name === 'menu') { if (!openTabs.length) openLast(); } else if (onNotesPage()) dueOpen(); else titleClick(e); } });
// un éditeur de texte qui apparaît / disparaît fait apparaître / disparaître la bande de mise en forme
new MutationObserver(syncTop).observe($('#app'), { childList: true, subtree: true });
window.addEventListener('hashchange', () => { barOpen = false; render(); });
$('#tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-view]'); if (!b) return;
  const v = b.dataset.view;
  nav(tabOf(parseRoute()) === v ? '#/' + v : rememberedHash(v));   // autre onglet : dernière fenêtre ; onglet actif : racine (« Menu » : toujours le menu)
});
$('#top-back').onclick = () => nav(parentHash(parseRoute()) || '#/menu');   // flèches + icône de la rubrique : un niveau au-dessus

// définitions des découpes des icônes « pixels » (voir pixIcon)
document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${PIX_CLIPS.join('')}</svg>`);
