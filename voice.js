/* Mémos vocaux : enregistrement au micro (MediaRecorder), sons conservés dans IndexedDB sur l'appareil.
 * La note ne contient que les métadonnées {id, titre, dur, at, mime, note} (voir core.js) ; le son est stocké sous la même clé id.
 * Les sons voyagent avec les exports JSON (settings.js) et la synchronisation (sync.js). Hors de l'appareil, un son de document protégé
 * est chiffré avec son mot de passe ; arrivé sur un autre appareil il reste « scellé » jusqu'à la saisie de ce mot de passe. */
'use strict';

/** Son scellé (chiffré) : { sealed: true, kid, iv, ct, mime }. */
const isSealed = r => !!r && r.sealed === true;
const AudioStore = (() => {
  let dbp;
  const db = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('applimemo2-audio', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('audio');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => {
    const d = await db();
    return new Promise((res, rej) => {
      const t = d.transaction('audio', mode), rq = fn(t.objectStore('audio'));
      t.oncomplete = () => res(rq && rq.result); t.onerror = t.onabort = () => rej(t.error);
    });
  };
  const raw = id => tx('readonly', s => s.get(id));
  return { put: (id, v) => tx('readwrite', s => s.put(v, id)), raw, get: id => raw(id).then(r => (isSealed(r) ? undefined : r)),   // get : seulement un son lisible
    del: id => tx('readwrite', s => s.delete(id)), keys: () => tx('readonly', s => s.getAllKeys()) };
})();

/* ---------- Sons hors de l'appareil (export, synchronisation) ---------- */
/** Les mémos types peuvent contenir des vocaux : vus ici comme des notes. */
const templateSounds = (lists = state.lists) => live(lists).filter(l => l.html).map(l => ({ data: { html: l.html } }));
/** Sons utilisés par ces notes : Map id → empreinte du mot de passe qui doit le chiffrer ('' : il sert dans un document non protégé). */
function soundIndex(notes = [...liveNotes(), ...templateSounds()]) {
  const m = new Map();
  for (const n of notes) for (const id of Core.audioIds(n)) if (!m.has(id) || !n.lock) m.set(id, n.lock ? kidOf(n) : '');
  return m;
}
async function openSound(rec, key) { return new Blob([await Vault.openBytes(key, rec.iv, rec.ct)], { type: rec.mime }); }
/** Rend lisibles les sons reçus chiffrés avec ce mot de passe. */
async function unsealSounds(salt, key) {
  try {
    for (const id of await AudioStore.keys()) {
      const r = await AudioStore.raw(id);
      if (isSealed(r) && r.kid === salt) await AudioStore.put(id, await openSound(r, key));
    }
  } catch (e) { /* IndexedDB indisponible : rien à ouvrir */ }
}
/** Son à transporter : { mime, data, kid, iv } ; null s'il est absent ; { locked: true } s'il faut d'abord saisir un mot de passe. */
async function packSound(id, kid) {
  let r = await AudioStore.raw(id);
  if (!r) return null;
  if (isSealed(r)) {
    if (r.kid === kid) return { mime: r.mime, kid, iv: r.iv, data: r.ct };
    if (!keys.has(r.kid)) return { locked: true };
    r = await openSound(r, keys.get(r.kid));
  }
  const bytes = await r.arrayBuffer();
  if (!kid) return { mime: r.type, kid: '', iv: '', data: bytes };
  if (!keys.has(kid)) return { locked: true };
  const s = await Vault.sealBytes(keys.get(kid), bytes);
  return { mime: r.type, kid, iv: s.iv, data: s.ct };
}
/** Range sur l'appareil un son reçu (fichier ou serveur). */
async function unpackSound(id, p) {
  const mime = /^audio\/[\w.+-]+(;[\w=.+ -]*)?$/.test(p.mime) ? p.mime : 'audio/webm';
  if (!p.kid) return AudioStore.put(id, new Blob([p.data], { type: mime }));
  const rec = { sealed: true, kid: String(p.kid), iv: String(p.iv), ct: p.data, mime };
  if (keys.has(rec.kid)) { try { return await AudioStore.put(id, await openSound(rec, keys.get(rec.kid))); } catch (e) { /* gardé scellé */ } }
  return AudioStore.put(id, rec);
}
function toB64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
const fromB64 = s => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u.buffer; };

/** Copie un son (duplication d'un mémo vocal). */
const copyAudio = (from, to) => AudioStore.get(from).then(b => b && AudioStore.put(to, b)).catch(() => {});

const fmtDur = s => `${Math.floor(s / 60)}:${pad(s % 60)}`;
const MIMES = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];   // mp4 : Safari / iPhone
const pickMime = () => (window.MediaRecorder && MediaRecorder.isTypeSupported ? MIMES.find(t => MediaRecorder.isTypeSupported(t)) : '') || '';

let rec = null;        // enregistrement en cours : { mr, chunks, start, note, tick, opts }
let voiceView = null;  // vue affichée : { n, box, draw, refreshTags }

/** Enregistre au micro. n : document vocal où ajouter l'enregistrement ; null : un NOUVEAU document vocal est créé à l'arrêt.
 *  opts : { binders: [classeurs du nouveau document], sheet: true si lancé depuis la fenêtre « Nouveau vocal » }. */
async function startRec(n, opts = {}) {
  if (rec) return;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) return toast('Enregistrement audio non disponible sur cet appareil.');
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch (e) { return toast('Micro refusé : autorise-le dans les réglages du navigateur.'); }
  const mime = pickMime();
  let mr;
  try { mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); }
  catch (e) { stream.getTracks().forEach(t => t.stop()); return toast('Enregistrement audio non disponible sur cet appareil.'); }
  const r = rec = { mr, chunks: [], start: Date.now(), note: n, tick: 0, opts, discard: false };
  mr.ondataavailable = e => { if (e.data && e.data.size) r.chunks.push(e.data); };
  mr.onstop = async () => {
    clearInterval(r.tick); stream.getTracks().forEach(t => t.stop());
    if (rec === r) rec = null;
    if (r.discard) return;
    const dur = Math.round((Date.now() - r.start) / 1000), blob = new Blob(r.chunks, { type: mr.mimeType || mime || 'audio/webm' });
    if (!blob.size || dur < 1) { toast('Enregistrement trop court : ignoré.'); return n && redrawVoice(n); }
    const id = uid();
    try { await AudioStore.put(id, blob); } catch (e) { toast('Stockage audio impossible (espace insuffisant ?).'); return n && redrawVoice(n); }
    const it = { id, titre: 'Vocal ' + fmtStamp(), dur, at: Date.now(), mime: blob.type, note: '' };
    const target = n || newNote('voice', it.titre, opts.binders || []);
    target.data.items.unshift(it);
    if (!n) target.title = it.titre;
    touch(target); save(); toast('Enregistrement ajouté.'); redrawVoice(target);
    if (opts.sheet) closeSheet();
    const rt = parseRoute(); if (rt.name === 'type' && rt.type === 'voice') render();
  };
  mr.start(1000);
  r.tick = setInterval(() => { const t = $('#v-timer'); if (t) t.textContent = fmtDur(Math.round((Date.now() - r.start) / 1000)); }, 500);
  if (n) redrawVoice(n);
}
function stopRec() { if (rec && rec.mr.state !== 'inactive') rec.mr.stop(); }
const redrawVoice = n => { if (voiceView && voiceView.n === n && document.contains(voiceView.box)) voiceView.draw(); };
window.addEventListener('hashchange', stopRec);   // on quitte la page : l'enregistrement en cours est sauvegardé, pas perdu

/** « ＋ Nouveau vocal » : fenêtre centrale (fond flouté) qui propose de débuter l'enregistrement. */
function newVocalSheet() {
  if (rec) return toast('Un enregistrement est déjà en cours.');
  const pre = typeof presetBinder === 'function' ? presetBinder() : '';
  openSheet(`<h3>🎙️ Nouveau vocal</h3><p class="meta">Appuie sur le bouton pour commencer, puis sur « Terminer ». Le vocal est ajouté à la liste${pre ? ' et rangé dans ce classeur' : ''}.</p>
    <div class="vnew"><button type="button" class="vnew-btn" id="vn-go" aria-label="Démarrer l’enregistrement"><span class="vn-ic">🎙️</span><span class="vn-tx">Démarrer</span></button>
      <div id="v-timer" class="vtimer vnew-timer"></div></div>
    <div class="row"><button type="button" class="grow" data-no>Annuler</button></div>`, c => {
    const go = $('#vn-go', c);
    go.onclick = async () => {
      if (rec) { go.disabled = true; return stopRec(); }
      go.disabled = true;
      await startRec(null, { binders: pre ? [pre] : [], sheet: true });
      go.disabled = false;
      if (rec) { go.classList.add('recording'); $('.vn-ic', go).textContent = '⏹'; $('.vn-tx', go).textContent = 'Terminer'; $('#v-timer', c).textContent = '0:00'; }
    };
    $('[data-no]', c).onclick = () => { if (rec) { rec.discard = true; stopRec(); } closeSheet(); };
  }, { center: true });
}

/** Un ancien document « Mémos vocaux » pouvait contenir plusieurs enregistrements : chacun devient un document (comme un mémo).
 *  Identifiants déterminés par l'enregistrement : deux appareils qui font la conversion obtiennent les mêmes documents. */
function splitVoiceNotes() {
  const multi = state.notes.filter(n => n.type === 'voice' && !n.lock && !n.deletedAt && n.data && Array.isArray(n.data.items) && n.data.items.length > 1);
  if (!multi.length) return 0;
  try { const k = 'applimemo2.data.avant-vocaux'; if (!localStorage.getItem(k)) localStorage.setItem(k, localStorage.getItem(STORE_KEY) || ''); } catch (e) { /* pas de copie */ }
  let made = 0;
  for (const n of multi) {
    const [first, ...rest] = n.data.items;
    n.data.items = [first]; if (first.titre) n.title = first.titre; touch(n);
    for (const it of rest) {
      const id = 'v' + it.id;
      if (state.notes.some(x => x.id === id)) continue;
      const c = { id, type: 'voice', title: it.titre || 'Vocal', fav: false, data: { items: [it] } };
      if (n.binders) c.binders = [...n.binders];
      if (n.keep) { c.keep = n.keep; if (n.until) c.until = n.until; }
      state.notes.push(touch(c)); made++;
    }
  }
  save(); return made;
}

/** Fichier audio d'un vocal : { blob, name } ; null si absent / scellé. */
async function voiceFile(n) {
  const it = n.data && n.data.items && n.data.items[0]; if (!it) return null;
  let b; try { b = await AudioStore.get(it.id); } catch (e) { b = null; }
  if (!b) return null;
  const t = b.type || it.mime || '';
  const ext = /mp4|m4a|aac/.test(t) ? '.m4a' : /ogg/.test(t) ? '.ogg' : /mpeg|mp3/.test(t) ? '.mp3' : /wav/.test(t) ? '.wav' : '.webm';
  return { blob: b, name: (noteTitle(n) || 'vocal').replace(/[^\w\- ]+/g, '_').trim() + ext, type: t };
}

/** Corps d'un document « vocal » : le lecteur, son titre (à toucher pour modifier le titre et la note). */
function bodyVoice(box, n, refreshTags) {
  const urls = [];
  const rows = () => n.data.items.map(it => `<div class="card vitem" data-id="${it.id}">
      <div class="row"><button class="vtitle grow" data-edit aria-label="Modifier">${esc(noteTitle(n))}</button>
        <span class="meta">${esc(dateFR(it.at || 0))} · ${fmtDur(it.dur || 0)}</span></div>
      ${it.note ? `<div class="meta">${esc(it.note)}</div>` : ''}
      <audio controls preload="none" data-aid="${it.id}"></audio></div>`).join('');
  const draw = () => {
    urls.splice(0).forEach(u => URL.revokeObjectURL(u));
    const on = rec && rec.note === n;
    box.innerHTML = `${!n.data.items.length || on ? `<div class="card vrec"><button id="v-rec" class="${on ? 'recording' : ''}">${on ? '⏹ Arrêter' : '🎙️ Enregistrer'}</button>
      <span id="v-timer" class="vtimer">${on ? fmtDur(Math.round((Date.now() - rec.start) / 1000)) : ''}</span></div>` : ''}${rows()}`;
    const rb = $('#v-rec', box); if (rb) rb.onclick = () => (rec ? stopRec() : startRec(n));
    $$('audio[data-aid]', box).forEach(a => AudioStore.get(a.dataset.aid).then(b => {
      if (!document.contains(a)) return;
      if (b) { const u = URL.createObjectURL(b); urls.push(u); a.src = u; }
      else a.outerHTML = '<div class="meta">Son absent de cet appareil (enregistré ailleurs ou effacé).</div>';
    }).catch(() => { a.outerHTML = '<div class="meta">Son illisible.</div>'; }));
    $$('[data-edit]', box).forEach(b => (b.onclick = () => editSheet(n.data.items.find(x => x.id === b.closest('[data-id]').dataset.id))));
  };
  const editSheet = it => {
    openSheet(`<h3>Vocal</h3><form class="form"><label>Titre<input name="t" value="${esc(noteTitle(n))}" autocomplete="off"></label>
      <label>Note<textarea name="n" rows="3" style="min-height:70px" placeholder="Texte libre ; #mot pour le classer">${esc(it.note || '')}</textarea></label>
      <div class="row" style="margin-top:8px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, c => {
      $('[data-no]', c).onclick = closeSheet;
      $('form', c).onsubmit = e => {
        e.preventDefault();
        it.note = e.target.n.value.trim(); applyTitle(n, e.target.t.value); closeSheet(); render(); refreshTags();
      };
    });
  };
  voiceView = { n, box, draw, refreshTags };
  draw();
}


/* ---------- Ligne d'un vocal dans les listes : lecteur intégré + 3 boutons (classeurs, #, notes) ---------- */
const vpLS = { get(k, d) { try { const v = JSON.parse(localStorage.getItem('applimemo2.vp.' + k)); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('applimemo2.vp.' + k, JSON.stringify(v)); } catch (e) { /* ignoré */ } } };
const vpPref = { vol: vpLS.get('vol', 1) };
const vpAudio = new Map();   // identifiant du document → { au, dur } (créé à la première écoute)
const vpOpen = new Map();    // identifiant du document → volets ouverts : 'b' classeurs, 't' #, 'n' notes (fermés par défaut)
const fmtT = s => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
const vpTotal = (st, it) => (st && isFinite(st.au.duration) && st.au.duration > 0 ? st.au.duration : (it && it.dur) || 0);

function voiceRow(n, { href = '#/note/' + n.id, color = docColor(n), cls = '', from = '' } = {}) {
  const it = n.data.items[0] || {}, st = vpAudio.get(n.id), open = vpOpen.get(n.id) || new Set(), total = vpTotal(st, it), cur = st ? st.au.currentTime : 0;
  const text = noteTitle(n) + ' ' + (it.note || ''), tags = Core.extractTags(text);
  const tog = (k, ic, label, filled) => `<button type="button" class="vr-tog ${open.has(k) ? 'on' : ''} ${filled ? '' : 'blank'}" data-vt="${k}" aria-expanded="${open.has(k)}" aria-label="${label}" title="${label}"><span class="vr-tg-ic">${ic}</span><i class="vr-arr" aria-hidden="true">${open.has(k) ? '▴' : '▾'}</i></button>`;
  const bl = bindersOf(n).length ? bindersOf(n).map(b => binderChip(b)).join('') : '<span class="bname none">Non classé</span>';
  return rowWrap(n, `<div class="card item lrow vrow ${keepClass(n)} ${isEph(n) ? 'eph' : ''} ${color ? 'bcol' : ''} ${cls} ${[...open].map(k => 'o-' + k).join(' ')}" data-nid="${n.id}" style="${colorVars(color)}">
    <div class="vr-head"><span class="vr-ic">${isEph(n) ? ephGlass : n.fav ? '★' : noteIcon(n)}</span>
      <a class="vr-title" href="${href}"><span class="nm">${titleHTML(noteTitle(n))}</span></a>${lockBadge(n)}
      <span class="vr-grab" aria-hidden="true"></span>
      <span class="vr-togs">${tog('b', '📁', 'Classeurs', true)}${tog('t', '#', 'Raccourcis #', tags.length)}${tog('n', '📝', 'Notes', !!it.note)}</span></div>
    <div class="vp" data-from="${esc(from)}">
      <button type="button" class="vp-play" data-vp="play" aria-label="Lecture / pause">${st && !st.au.paused ? '⏸' : '▶'}</button>
      <input type="range" class="vp-seek" min="0" max="1000" value="${total ? Math.round(cur / total * 1000) : 0}" style="--p:${total ? Math.round(cur / total * 100) : 0}%" aria-label="Position de lecture">
      <span class="vp-time">${fmtT(cur)} / ${fmtT(total)}</span>
      <span class="vp-volwrap"><button type="button" class="vp-mute" data-vp="mute" aria-label="Volume : appui court = couper, appui long = régler" title="Appui court : couper · appui d’une seconde : régler le volume">${st && st.au.muted ? '🔇' : '🔊'}</button>
        <span class="vp-volpop" hidden><input type="range" class="vp-vol" min="0" max="100" value="${Math.round(vpPref.vol * 100)}" style="--p:${Math.round(vpPref.vol * 100)}%" aria-label="Volume"></span></span>
    </div>
    <div class="vr-sub meta">${esc([it.at ? dateFR(it.at) : '', keepShort(n)].filter(Boolean).join(' · '))}</div>
    <div class="vr-pan vr-b"><span class="bnames">${bl}</span></div>
    <div class="vr-pan vr-t">${tags.length ? tags.map(t => `<a class="chip" href="#/tag/${encodeURIComponent(t.key)}">#${esc(t.label)}</a>`).join(' ') : '<span class="meta">Aucun # : écris #mot dans les notes.</span>'}</div>
    <div class="vr-pan vr-n">${it.note ? esc(it.note) : '<span class="meta">Aucune note : glisse la ligne vers la gauche, puis ✎ pour en ajouter.</span>'}</div>
    ${rowHandle}
  </div>`, 'grow');
}
async function vpEnsure(id) {
  let st = vpAudio.get(id); if (st) return st;
  const n = noteById(id), it = n && n.data.items[0]; if (!it) return null;
  let b; try { b = await AudioStore.get(it.id); } catch (e) { b = null; }
  if (!b) { toast('Son absent de cet appareil, ou protégé : ouvre d’abord le document.'); return null; }
  if (vpAudio.has(id)) return vpAudio.get(id);
  const au = new Audio(URL.createObjectURL(b));
  au.preload = 'auto'; au.volume = vpPref.vol;
  st = { au }; vpAudio.set(id, st);
  ['timeupdate', 'play', 'pause', 'ended', 'loadedmetadata'].forEach(ev => au.addEventListener(ev, () => vpPaint(id)));
  return st;
}
/** Remet à jour les lecteurs affichés pour ce document. */
function vpPaint(id) {
  const st = vpAudio.get(id), n = noteById(id), it = n && n.data.items[0]; if (!st || !it) return;
  const total = vpTotal(st, it);
  document.querySelectorAll(`.vrow[data-nid="${id}"]`).forEach(r => {
    r.querySelector('.vp-play').textContent = st.au.paused ? '▶' : '⏸';
    const seek = r.querySelector('.vp-seek'); if (!seek.matches(':active') && !r.dataset.seeking) { seek.value = total ? Math.round(st.au.currentTime / total * 1000) : 0; seek.style.setProperty('--p', seek.value / 10 + '%'); }
    r.querySelector('.vp-time').textContent = `${fmtT(st.au.currentTime)} / ${fmtT(total)}`;
    r.querySelector('.vp-mute').textContent = st.au.muted ? '🔇' : '🔊';
  });
}
(() => {
  const rowId = el => { const r = el.closest('.vrow'); return r && r.dataset.nid; };
  document.addEventListener('pointerdown', e => { if (e.target.closest('.vp')) { const id = rowId(e.target); if (id) vpEnsure(id); } }, true);   // charge le son avant le clic (iOS exige un geste)
  document.addEventListener('click', async e => {
    const tg = e.target.closest('[data-vt]');
    if (tg) {
      const id = rowId(tg), k = tg.dataset.vt, set = vpOpen.get(id) || new Set();
      if (set.has(k)) set.delete(k); else set.add(k);
      vpOpen.set(id, set);
      const r = tg.closest('.vrow'); r.classList.toggle('o-' + k, set.has(k)); tg.classList.toggle('on', set.has(k)); tg.setAttribute('aria-expanded', String(set.has(k)));
      tg.querySelector('.vr-arr').textContent = set.has(k) ? '▴' : '▾';
      return;
    }
    const b = e.target.closest('[data-vp]'); if (!b) return;
    const id = rowId(b), a = b.dataset.vp;
    if (a === 'mute' && Date.now() < vpLong) return;   // ce clic termine un appui long : le volume vient d'être proposé
    const st = await vpEnsure(id); if (!st) return;
    if (a === 'mute') { st.au.muted = !st.au.muted; vpPaint(id); return; }
    if (st.au.paused) {
      vpAudio.forEach((s, k) => { if (k !== id) s.au.pause(); });
      try { await st.au.play(); } catch (err) { toast('Appuie à nouveau sur ▶ pour lancer la lecture.'); }
    } else st.au.pause();
  });
  document.addEventListener('input', async e => {
    const seek = e.target.closest('.vp-seek'), vol = e.target.closest('.vp-vol');
    if (seek) {
      const r = seek.closest('.vrow'), id = r.dataset.nid; r.dataset.seeking = '1'; seek.style.setProperty('--p', seek.value / 10 + '%');
      const st = await vpEnsure(id); if (!st) return;
      const it = noteById(id).data.items[0], total = vpTotal(st, it);
      if (total) st.au.currentTime = seek.value / 1000 * total;
      vpPaint(id);
    } else if (vol) {
      vpPref.vol = vol.value / 100; vpLS.set('vol', vpPref.vol);
      vpAudio.forEach(s => { s.au.volume = vpPref.vol; s.au.muted = false; });
      document.querySelectorAll('.vp-vol').forEach(x => { x.value = vol.value; x.style.setProperty('--p', vol.value + '%'); });
    }
  });
  // appui d'une seconde sur 🔊 : curseur de volume vertical (un appui court coupe / rétablit le son)
  let vpTimer = 0, vpLong = 0;
  const vpClosePops = () => document.querySelectorAll('.vp-volpop').forEach(p => { p.hidden = true; });
  document.addEventListener('pointerdown', e => {
    const m = e.target.closest('.vp-mute');
    if (!e.target.closest('.vp-volpop')) vpClosePops();
    if (!m) return;
    clearTimeout(vpTimer);
    vpTimer = setTimeout(() => {
      vpLong = Date.now() + 600;
      if (document.documentElement.classList.contains('ios')) return toast('Sur iPhone, le volume se règle avec les boutons de l’appareil.');
      m.parentElement.querySelector('.vp-volpop').hidden = false;
    }, 1000);
  }, true);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => document.addEventListener(ev, e => { if (e.target.closest && e.target.closest('.vp-mute')) clearTimeout(vpTimer); }, true));
  document.addEventListener('contextmenu', e => { if (e.target.closest('.vp-mute')) e.preventDefault(); });
  document.addEventListener('change', e => { const s = e.target.closest('.vp-seek'); if (s) delete s.closest('.vrow').dataset.seeking; });
  window.addEventListener('hashchange', () => vpAudio.forEach(s => s.au.pause()));
})();

/** Nettoyage (au démarrage) : sons qui n'appartiennent plus à aucun mémo vocal ni à aucun texte (supprimé depuis plus de 30 jours, expiré, remplacé). */
async function cleanAudio() {
  if (Sync.enabled()) return;   // synchronisé : une liste reçue en retard ne doit pas faire détruire un son, qui n'existe que sur cet appareil
  try {
    const keep = new Set(), limit = Date.now() - 30 * 86400000;
    for (const n of state.notes) if (!n.deletedAt || n.deletedAt > limit) Core.audioIds(n).forEach(id => keep.add(id));
    for (const n of templateSounds()) Core.audioIds(n).forEach(id => keep.add(id));
    for (const k of await AudioStore.keys()) if (!keep.has(k)) await AudioStore.del(k);
  } catch (e) { /* IndexedDB indisponible : rien à nettoyer */ }
}
setTimeout(cleanAudio, 3000);
