/* Notes éphémères arrivées à échéance : rien n'est supprimé d'office. À l'ouverture de l'appli (ou à son retour au premier plan), une fenêtre
 * propose la liste des notes concernées : tout effacer / +24 h pour toutes, ou la même chose note par note, ou consulter une note (plein écran, avec
 * « Supprimer » qui clignote et « +24h »). « Afficher tous les éphémères » ajoute à la liste ceux qui ne sont pas encore arrivés à terme.
 * On y accède aussi en touchant la barre du haut de la page Notes. */
'use strict';

let dueAll = false;    // la liste comprend aussi les éphémères qui ne sont pas encore arrivés à terme
let dueArm = false;    // « Tout effacer » attend une confirmation (la liste contient des notes non échues)
let dueRev = null;     // note consultée depuis la fenêtre : { id, from : page d'où l'on vient, shown }

const isDue = n => Core.isExpired(n, Date.now());
/** Éphémères à proposer : celles arrivées à échéance (toutes les éphémères si all), les plus anciennes d'abord. */
const ephNotes = all => liveNotes().filter(n => isEph(n) && (all || isDue(n))).sort((a, b) => a.until - b.until);

/** « +24h » : un jour de plus (à partir de maintenant si l'échéance est déjà passée, sinon la note reviendrait aussitôt). */
function extendDay(n) { n.until = Math.max(n.until, Date.now()) + Core.EPH_MS; touch(n); }

const dueWhen = n => {
  const ms = Date.now() - n.until;
  if (ms < 0) return `reste ${hoursLeft(n)}`;
  const h = Math.floor(ms / 36e5);
  return h < 1 ? 'échue il y a moins d’1 h' : h < 48 ? `échue il y a ${h} h` : `échue il y a ${Math.floor(h / 24)} j`;
};
const dueCount = k => `${k} note${k > 1 ? 's' : ''}`;

function dueClose() { const w = $('#due-win'); if (w) w.remove(); dueArm = false; }

/** Ouvre la fenêtre (rien à faire : elle ne s'ouvre pas, sauf demande explicite avec force). */
function dueWindow(force) {
  dueAll = false; dueArm = false;
  if (!force && !ephNotes(false).length) return;
  dueDraw();
}
/** À l'ouverture de l'appli : la fenêtre n'apparaît que s'il y a des notes arrivées à échéance. */
function dueCheck() { if (!$('#due-win') && !dueRev && ephNotes(false).length) dueWindow(false); }
/** Depuis la barre du haut de la page Notes : la fenêtre s'ouvre même sans note échue. */
const dueOpen = () => { dueAll = false; dueArm = false; dueDraw(); };

function dueDraw() {
  const list = ephNotes(dueAll), lateN = list.filter(isDue).length, hasFuture = list.length > lateN;
  let w = $('#due-win');
  if (!w) { w = document.createElement('div'); w.id = 'due-win'; w.className = 'sheet'; document.body.appendChild(w); }
  const cnt = list.length ? ` (${list.length})` : '', title = dueAll ? `⏳ Notes éphémères${cnt}` : `⏳ Notes arrivées à échéance${cnt}`;
  w.innerHTML = `<div class="sheet-card due-card" role="dialog" aria-modal="true" aria-label="Notes éphémères">
    <div class="due-head"><h3>${title}</h3><button type="button" class="due-x" data-a="close" aria-label="Fermer" title="Fermer (les notes sont gardées)">✕</button></div>
    ${list.length ? `<p class="meta">Rien n’est supprimé sans ton accord.</p>
    <div class="due-all"><button type="button" class="btn-red" data-a="all-del">${dueArm ? '⚠ Confirmer : effacer ' + dueCount(list.length) : '🗑 Tout effacer'}</button><button type="button" data-a="all-day">+24h pour toutes</button></div>
    <ul class="due-list">${list.map(n => `<li data-id="${esc(n.id)}" class="${isDue(n) ? 'late' : ''}"><button type="button" class="due-open" data-a="open"><strong>${esc(noteTitle(n))}</strong><span class="meta">${dueWhen(n)}</span></button>
      <button type="button" class="due-row-del" data-a="del" aria-label="Supprimer" title="Supprimer">🗑</button><button type="button" data-a="day" title="Ajouter 24 heures">+24h</button></li>`).join('')}</ul>`
    : `<p class="meta">${dueAll ? 'Aucune note éphémère.' : 'Aucune note arrivée à échéance.'}</p>`}
    ${dueAll ? '' : '<button type="button" class="due-show" data-a="show">Afficher tous les éphémères</button>'}
  </div>`;
  w.onclick = e => {
    if (e.target === w) return dueClose();
    const b = e.target.closest('button[data-a]'); if (!b) return;
    const a = b.dataset.a, li = b.closest('li'), id = li && li.dataset.id, all = ephNotes(dueAll);
    if (a === 'close') return dueClose();
    if (a === 'show') { dueAll = true; dueArm = false; return dueDraw(); }
    if (a === 'all-del') {
      if (all.some(n => !isDue(n)) && !dueArm) { dueArm = true; return dueDraw(); }   // des notes non échues : on demande confirmation
      all.forEach(Core.expireNote); save(); dueClose(); render(); return toast(`${dueCount(all.length)} supprimée${all.length > 1 ? 's' : ''}.`);
    }
    if (a === 'all-day') { all.forEach(extendDay); save(); dueClose(); render(); return toast(`+24h pour ${dueCount(all.length)}.`); }
    const n = noteById(id); if (!n) return dueDraw();
    if (a === 'open') return dueOpenNote(id);
    if (a === 'del') { Core.expireNote(n); save(); render(); toast('Note supprimée.'); }
    if (a === 'day') { extendDay(n); save(); render(); toast('+24h.'); }
    dueArm = false;
    if (ephNotes(dueAll).length) dueDraw(); else dueClose();
  };
}

/* ---------- Consulter une note : plein écran, avec « Supprimer » (clignotant) et « +24h » ---------- */
function dueBarClear() { const b = $('#due-bar'); if (b) b.remove(); dueRev = null; }
function dueBarDraw() {
  let b = $('#due-bar');
  if (!b) { b = document.createElement('div'); b.id = 'due-bar'; b.className = 'due-bar'; document.body.appendChild(b); }
  b.innerHTML = '<button type="button" data-a="list" title="Retour à la liste">↩ Liste</button><button type="button" class="due-del" data-a="del">🗑 Supprimer</button><button type="button" data-a="day">+24h</button>';
  b.onclick = e => { const x = e.target.closest('button[data-a]'); if (x) dueBarAct(x.dataset.a); };
}
function dueOpenNote(id) {
  dueRev = { id, from: location.hash || '#/menu', shown: false };
  dueClose();
  const target = '#/note/' + id;
  if (location.hash === target) { render(); dueRev.shown = true; enterFull(); dueBarDraw(); } else location.hash = target;   // la suite : voir « hashchange »
}
window.addEventListener('hashchange', () => {
  if (!dueRev) return;
  const r = parseRoute();
  if (r.name === 'note' && r.id === dueRev.id) {
    if (dueRev.shown) return;
    dueRev.shown = true;
    setTimeout(() => { if (dueRev) { enterFull(); dueBarDraw(); } }, 0);   // après la sortie du plein écran qu'un changement de page déclenche
  } else dueBarClear();
});
function dueBarAct(a) {
  const rev = dueRev, n = rev && noteById(rev.id);
  if (!rev) return dueBarClear();
  if (a === 'list') { dueBarClear(); exitFull(); nav(rev.from.includes(rev.id) ? '#/menu' : rev.from); return dueDraw(); }
  if (n) { if (a === 'del') Core.expireNote(n); else extendDay(n); save(); }
  dueBarClear(); exitFull();
  toast(a === 'del' ? 'Note supprimée.' : '+24h.');
  const more = ephNotes(dueAll).length;
  nav(more && !rev.from.includes(rev.id) ? rev.from : '#/menu');   // d'autres notes à traiter : retour à la fenêtre ; sinon, page d'accueil
  if (more) dueDraw();
}
