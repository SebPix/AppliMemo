/* Mémos à fiches : anniversaires, adresses web, adresses mail, lieux. */
'use strict';

function nextBday(it, from = new Date()) {
  const t0 = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  let y = t0.getFullYear(), d = new Date(y, it.m - 1, it.j);
  if (d < t0) { y++; d = new Date(y, it.m - 1, it.j); }
  return { days: Math.round((d - t0) / 86400000), age: it.a ? y - it.a : null };
}

/* ---------- Mémos à liste d'éléments ---------- */
const FIELDS = {
  links: [{ k: 'titre', l: 'Titre' }, { k: 'url', l: 'Adresse web', ph: 'https://…', type: 'url' }, { k: 'cat', l: 'Catégorie', cat: 1 }, { k: 'note', l: 'Note', area: 1 }],
  emails: [{ k: 'nom', l: 'Nom' }, { k: 'email', l: 'Adresse mail', type: 'email' }, { k: 'cat', l: 'Catégorie', cat: 1 }, { k: 'note', l: 'Note', area: 1 }],
  places: [{ k: 'nom', l: 'Nom du lieu' }, { k: 'adresse', l: 'Adresse' }, { k: 'cat', l: 'Catégorie', cat: 1 }, { k: 'note', l: 'Note', area: 1 }],
  birthdays: [{ k: 'nom', l: 'Nom' }, { k: 'j', l: 'Jour', type: 'number', min: 1, max: 31, third: 1 }, { k: 'm', l: 'Mois', type: 'number', min: 1, max: 12, third: 1 },
    { k: 'a', l: 'Année (option)', type: 'number', min: 1000, max: 3000, third: 1 }, { k: 'note', l: 'Note', area: 1 }],
};
const DEFAULT_CATS = { places: ['Pro', 'Perso', 'Amis', 'Restaurants', 'Boutiques', 'À retenir'], links: ['Travail', 'Outils', 'Lecture', 'Loisirs', 'Shopping'],
  emails: ['Pro', 'Perso', 'Amis', 'Famille'] };
const hostOf = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return u; } };
const mapsUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);

function itemMain(n, it) {
  return n.type === 'links' ? it.titre || hostOf(it.url) : n.type === 'emails' ? it.nom || it.email : n.type === 'places' ? it.nom || it.adresse
    : it.nom;
}
function itemRow(n, it) {
  let sub = '', act = '';
  if (n.type === 'links') { sub = hostOf(it.url); act = it.url ? `<a class="btn" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">Ouvrir</a>` : ''; }
  else if (n.type === 'emails') {
    sub = it.email; act = (Core.validEmail(it.email) ? `<a class="btn" href="mailto:${esc(it.email)}">✉️</a>` : '') + `<button data-copy="${esc(it.email)}">📋</button>`;
  } else if (n.type === 'places') {
    sub = it.adresse; act = it.adresse || it.nom ? `<a class="btn" href="${esc(mapsUrl((it.nom + ' ' + it.adresse).trim()))}" target="_blank" rel="noopener noreferrer">📍</a>` : '';
    if (it.adresse) act += `<button data-copy="${esc(it.adresse)}">📋</button>`;
  } else if (n.type === 'birthdays') {
    const b = nextBday(it);
    sub = `${it.j} ${MOIS[it.m - 1]}${it.a ? ' ' + it.a : ''}${b.age !== null ? ` · ${b.age} ans` : ''} · ${b.days === 0 ? "aujourd'hui 🎉" : b.days === 1 ? 'demain' : 'dans ' + b.days + ' j'}`;
  }
  return `<div class="card item" data-id="${it.id}"><div class="grow" data-edit style="cursor:pointer;min-width:0"><strong>${esc(itemMain(n, it))}</strong>
    ${sub ? `<div class="meta">${esc(sub)}</div>` : ''}${it.note ? `<div class="meta">${esc(it.note.slice(0, 80))}</div>` : ''}</div>${act}</div>`;
}

function bodyItems(box, n, refreshTags) {
  const items = n.data.items, isBday = n.type === 'birthdays';
  let q = '';
  const draw = () => {
    const f = norm(q);
    let list = items.filter(it => !f || norm(Object.values(it).join(' ')).includes(f));
    if (isBday) list = list.sort((a, b) => nextBday(a).days - nextBday(b).days);
    const groups = new Map();
    if (isBday) groups.set('', list);
    else list.sort((a, b) => itemMain(n, a).localeCompare(itemMain(n, b), 'fr')).forEach(it => {
      const g = it.cat || ''; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(it);
    });
    const keys = [...groups.keys()].sort((a, b) => (a === '') - (b === '') || a.localeCompare(b, 'fr'));
    $('#i-list', box).innerHTML = list.length ? keys.map(g => `${!isBday ? `<div class="h2">${esc(g || 'Sans catégorie')} <span class="meta">(${groups.get(g).length})</span></div>` : ''}
      ${groups.get(g).map(it => itemRow(n, it)).join('')}`).join('')
      : `<p class="empty">${items.length ? 'Aucun résultat.' : 'Aucun élément. Appuie sur « ＋ Ajouter ».'}</p>`;
    $$('[data-edit]', box).forEach(el => (el.onclick = () => itemSheet(n, items.find(x => x.id === el.closest('[data-id]').dataset.id), done)));
    $$('[data-copy]', box).forEach(el => (el.onclick = () => copyText(el.dataset.copy)));
  };
  const done = () => { touch(n); save(); draw(); refreshTags(); };
  box.innerHTML = `<div class="row" style="margin-bottom:10px">${items.length > 6 ? '<input type="search" id="i-q" class="grow" placeholder="Filtrer…">' : '<span class="grow"></span>'}
    ${n.type === 'links' ? '<button id="i-multi">Plusieurs</button>' : ''}<button class="btn-green" id="i-add">＋ Ajouter</button></div>
    <div id="i-list"></div>`;
  const qi = $('#i-q', box); if (qi) qi.oninput = e => { q = e.target.value; draw(); };
  $('#i-add', box).onclick = () => itemSheet(n, null, done);
  const mu = $('#i-multi', box); if (mu) mu.onclick = () => multiSheet(n, done);
  draw();
}
function itemSheet(n, it, done) {
  const F = FIELDS[n.type];
  const cats = [...new Set([...(DEFAULT_CATS[n.type] || []), ...n.data.items.map(x => x.cat).filter(Boolean)])];
  const val = k => (it && it[k] !== null && it[k] !== undefined ? it[k] : '');
  const field = f => `<label class="${f.third ? 'third' : ''}">${esc(f.l)}${f.area
    ? `<textarea name="${f.k}" rows="3" style="min-height:70px">${esc(val(f.k))}</textarea>`
    : `<input name="${f.k}" value="${esc(val(f.k))}" type="${f.type === 'url' || f.type === 'email' ? 'text' : f.type || 'text'}" ${f.min ? `min="${f.min}" max="${f.max}" inputmode="numeric"` : ''}
      ${f.type === 'email' ? 'inputmode="email"' : ''} ${f.cat ? 'list="cats"' : ''} placeholder="${esc(f.ph || '')}" autocomplete="off" autocapitalize="off">`}</label>`;
  openSheet(`<h3>${it ? 'Modifier' : 'Ajouter'}</h3><form class="form">${F.map(field).join('')}<datalist id="cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
    <div class="row" style="margin-top:8px">${it ? '<button type="button" class="btn-red" data-del>🗑</button>' : ''}<button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Enregistrer</button></div></form>`, c => {
    const first = $('input', c); first && setTimeout(() => first.focus(), 60);
    $('[data-no]', c).onclick = closeSheet;
    const del = $('[data-del]', c);
    if (del) del.onclick = () => { closeSheet(); withUndo('Élément supprimé', () => { n.data.items.splice(n.data.items.indexOf(it), 1); touch(n); }); done(); };
    $('form', c).onsubmit = e => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      Object.keys(fd).forEach(k => (fd[k] = String(fd[k]).trim()));
      let err = '';
      if (n.type === 'links') { fd.url = Core.safeUrl(fd.url); if (!fd.url) err = 'Adresse web invalide (http ou https).'; }
      else if (n.type === 'emails') { if (!Core.validEmail(fd.email)) err = 'Adresse mail invalide.'; }
      else if (n.type === 'places') { if (!fd.nom && !fd.adresse) err = 'Indique un nom ou une adresse.'; }
      else if (n.type === 'birthdays') {
        fd.j = parseInt(fd.j, 10); fd.m = parseInt(fd.m, 10); fd.a = fd.a ? parseInt(fd.a, 10) : null;
        if (!fd.nom) err = 'Indique un nom.'; else if (!(fd.j >= 1 && fd.j <= 31 && fd.m >= 1 && fd.m <= 12)) err = 'Date invalide.';
        else if (fd.a !== null && !(fd.a >= 1000 && fd.a <= 3000)) err = 'Année invalide.';
      }
      if (err) return toast(err);
      if (it) Object.assign(it, fd); else n.data.items.push({ id: uid(), ...fd });
      closeSheet(); done();
    };
  });
}

/** Adresses web en lot : une ligne par adresse, « titre | adresse » ou simplement « adresse ». */
function multiSheet(n, done) {
  openSheet(`<h3>Ajouter plusieurs</h3><p class="meta">Une ligne par élément : <code>adresse</code> ou <code>titre | adresse</code></p>
    <textarea id="ml" rows="8" placeholder="Mon site | https://exemple.fr"></textarea>
    <div class="row" style="margin-top:12px"><button class="grow" data-no>Annuler</button><button class="grow btn-gold" data-ok>Ajouter</button></div>`, c => {
    $('[data-no]', c).onclick = closeSheet;
    $('[data-ok]', c).onclick = () => {
      let ok = 0, bad = 0;
      $('#ml', c).value.split('\n').map(l => l.trim()).filter(Boolean).forEach(line => {
        const i = line.lastIndexOf('|'), titre = i > -1 ? line.slice(0, i).trim() : '', url = Core.safeUrl((i > -1 ? line.slice(i + 1) : line).trim());
        if (!url) return bad++;
        n.data.items.push({ id: uid() + ok, titre, url, cat: '', note: '' }); ok++;
      });
      closeSheet(); if (ok) done(); toast(`${ok} ajouté${ok > 1 ? 's' : ''}${bad ? `, ${bad} ignoré${bad > 1 ? 's' : ''}` : ''}.`);
    };
  });
}
