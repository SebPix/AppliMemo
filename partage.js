/* Actions communes à tous les documents (liste, glissement vers la gauche, barre « Sélectionner ») :
 *  - Raccourcis (#) : ajoute un ou plusieurs # au texte du document ;
 *  - Partager / Télécharger : un vocal → son fichier audio ; un autre document → PDF (impression) ou image JPG, ou son texte.
 * L'image JPG est dessinée à la main (texte seul, sans mise en forme) : fiable partout, y compris sur iPhone. */
'use strict';

/* ---------- Raccourcis (#) ---------- */
/** Ajoute ces # (libellés) à chaque document ; renvoie le nombre de documents modifiés. */
function applyTags(notes, labels) {
  let done = 0;
  for (const n of notes) {
    if (n.lock || !n.data) continue;
    const have = new Set(Core.extractTags(noteTitle(n) + '\n' + noteText(n)).map(t => t.key));
    const add = labels.filter(l => !have.has(Core.tagKey(l))).map(l => '#' + l);
    if (!add.length) { done++; continue; }
    const line = add.join(' ');
    if (n.type === 'divers' || n.type === 'ecritures') Rich.append(n.data, 'text', 'html', line);
    else if (n.type === 'voice' && n.data.items[0]) { const it = n.data.items[0]; it.note = (it.note ? it.note + ' ' : '') + line; }
    else continue;
    touch(n); done++;
  }
  save(); return done;
}
function tagsSheet(notes, after) {
  const ok = notes.filter(n => !n.lock && ['divers', 'ecritures', 'voice'].includes(n.type));
  if (!ok.length) return toast(notes.some(n => n.lock) ? 'Document protégé : ouvre-le d’abord.' : 'Les raccourcis # ne sont pas disponibles pour ce type de document.');
  const known = allTags(buildIndex()), chosen = new Set();
  openSheet(`<h3>#️⃣ Raccourcis${ok.length > 1 ? ` (${ok.length} documents)` : ''}</h3>
    ${known.length ? `<div class="aj-tags tgpick">${known.map(t => `<button type="button" class="tgchip" data-k="${esc(t.label)}">#${esc(t.label)} <span class="meta">${t.count}</span></button>`).join('')}</div>` : '<p class="meta">Aucun # pour l’instant : crée le premier ci-dessous.</p>'}
    <label>Nouveau # (plusieurs possibles, séparés par un espace)<input id="tg-new" autocomplete="off" autocapitalize="off" placeholder="#idée #voyage"></label>
    <div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Ajouter</button></div>`, c => {
    $$('[data-k]', c).forEach(b => (b.onclick = () => { const k = b.dataset.k; if (chosen.has(k)) chosen.delete(k); else chosen.add(k); b.classList.toggle('on', chosen.has(k)); }));
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      const typed = $('#tg-new', c).value.split(/\s+/).map(w => w.replace(/^#+/, '')).filter(w => /^\p{L}[\p{L}\p{N}_-]{0,39}$/u.test(w));
      const labels = [...new Set([...chosen, ...typed])];
      if (!labels.length) return toast('Choisis ou écris au moins un #.');
      applyTags(ok, labels); closeSheet(); toast(`${labels.map(l => '#' + l).join(' ')} ajouté${labels.length > 1 ? 's' : ''} ✓`); after && after();
    };
  }, { center: true });
}

/* ---------- Image JPG (texte dessiné à la main) ---------- */
function wrapLines(ctx, text, maxW) {
  const out = [];
  for (const para of String(text).split('\n')) {
    if (!para.trim()) { out.push(''); continue; }
    let line = '';
    for (const w of para.split(/(\s+)/)) {
      if (ctx.measureText(line + w).width > maxW && line.trim()) { out.push(line.trimEnd()); line = w.trimStart(); } else line += w;
      while (ctx.measureText(line).width > maxW) {   // mot plus long qu'une ligne : coupé
        let k = line.length; while (k > 1 && ctx.measureText(line.slice(0, k)).width > maxW) k--;
        out.push(line.slice(0, k)); line = line.slice(k);
      }
    }
    out.push(line.trimEnd());
  }
  return out;
}
function noteToJpg(n) {
  return new Promise((res, rej) => {
    const W = 900, PAD = 56, FS = 30, LH = 44, TITLE = 44, font = '-apple-system, "Helvetica Neue", Arial, sans-serif';
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = `${FS}px ${font}`;
    const body = wrapLines(probe, noteText(n), W - PAD * 2);
    probe.font = `700 ${TITLE}px ${font}`;
    const head = wrapLines(probe, `${noteIcon(n)} ${noteTitle(n)}`, W - PAD * 2);
    const H = PAD * 2 + head.length * (TITLE + 10) + 28 + body.length * LH + 50;
    const scale = Math.min(2, 16000 / H);
    const cv = document.createElement('canvas'); cv.width = Math.round(W * scale); cv.height = Math.round(Math.min(H, 16000 / scale) * scale);
    const g = cv.getContext('2d'); g.scale(scale, scale);
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#c4a33f'; g.fillRect(0, 0, W, 12);
    let y = PAD + TITLE - 8;
    g.fillStyle = '#222'; g.font = `700 ${TITLE}px ${font}`; g.textBaseline = 'alphabetic';
    head.forEach(l => { g.fillText(l, PAD, y); y += TITLE + 10; });
    g.fillStyle = '#c4a33f'; g.fillRect(PAD, y - 16, W - PAD * 2, 3); y += 26;
    g.fillStyle = '#222'; g.font = `${FS}px ${font}`;
    body.forEach(l => { g.fillText(l, PAD, y); y += LH; });
    g.fillStyle = '#999'; g.font = `22px ${font}`; g.fillText('AppliMémo · ' + dateFR(Date.now()), PAD, H - 28);
    cv.toBlob(b => (b ? res(b) : rej(new Error('image'))), 'image/jpeg', 0.92);
  });
}

/* ---------- Partager / Télécharger ---------- */
function saveBlob(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
const fileBase = n => (noteTitle(n) || 'document').replace(/[^\w\- ]+/g, '_').trim() || 'document';
async function shareFile(file, title) {
  if (!(navigator.canShare && navigator.canShare({ files: [file] }))) return toast('Partage de fichier non disponible ici : utilise « Télécharger ».');
  try { await navigator.share({ files: [file], title }); } catch (e) { if (e && e.name !== 'AbortError') toast('Partage impossible.'); }
}
const isLockedNote = n => { if (n.lock) { toast('Document protégé : ouvre-le d’abord (il ne s’exporte pas en clair).'); return true; } return false; };
const choiceSheet = (title, opts) => openSheet(`<h3>${title}</h3><div class="btn-list">${opts.map((o, i) => `<button type="button" class="keepopt" data-i="${i}"><span class="ko-ic">${o[0]}</span><span class="grow"><strong>${o[1]}</strong><br><span class="meta">${o[2]}</span></span></button>`).join('')}</div>`, c =>
  $$('[data-i]', c).forEach(b => (b.onclick = () => { closeSheet(); opts[+b.dataset.i][3](); })), { center: true });

async function shareNote(n) {
  if (n.type === 'voice') {
    const f = await voiceFile(n); if (!f) return toast('Son absent de cet appareil, ou protégé : ouvre d’abord le document.');
    return shareFile(new File([f.blob], f.name, { type: f.type }), noteTitle(n));
  }
  if (isLockedNote(n)) return;
  choiceSheet('📤 Partager', [
    ['💬', 'Texte', 'Le contenu en texte brut', () => {
      if (!navigator.share) return copyText(`${noteTitle(n)}\n\n${noteText(n)}`, 'Texte copié');
      navigator.share({ title: noteTitle(n), text: `${noteTitle(n)}\n\n${noteText(n)}` }).catch(e => { if (e && e.name !== 'AbortError') toast('Partage impossible.'); });
    }],
    ['🖼️', 'Image JPG', 'Texte simple, sans mise en forme', async () => {
      try { await shareFile(new File([await noteToJpg(n)], fileBase(n) + '.jpg', { type: 'image/jpeg' }), noteTitle(n)); } catch (e) { toast('Image impossible à créer.'); }
    }],
  ]);
}
async function downloadNote(n) {
  if (n.type === 'voice') {
    const f = await voiceFile(n); if (!f) return toast('Son absent de cet appareil, ou protégé : ouvre d’abord le document.');
    saveBlob(f.blob, f.name); return toast('Enregistrement téléchargé ✓');
  }
  if (isLockedNote(n)) return;
  choiceSheet('⬇️ Télécharger', [
    ['📄', 'PDF', 'Avec la mise en forme (fenêtre d’impression → « Enregistrer au format PDF »)', () => printKeys(['n:' + n.id])],
    ['🖼️', 'Image JPG', 'Texte simple, sans mise en forme', async () => {
      try { saveBlob(await noteToJpg(n), fileBase(n) + '.jpg'); toast('Image téléchargée ✓'); } catch (e) { toast('Image impossible à créer.'); }
    }],
  ]);
}
