/* Check-listes : versions archivées (propres à une check-liste) et listes types (modèles communs).
 * Elles sont conservées jusqu'à ce que tu les supprimes. */
'use strict';

const fmtStamp = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const countLabel = (n, unit = 'ligne') => `${n} ${unit}${n > 1 ? 's' : ''}`;
const templates = () => newestFirst(live(state.lists).filter(l => l.kind === 'template'));
const versionsOf = n => newestFirst(live(state.lists).filter(l => l.kind === 'version' && l.ref === n.id));
/** Copie des lignes d'une check-liste (nouveaux identifiants) ; fresh : tout décoché. */
const copyRows = (items, fresh = false) => items.map(i => ({ id: uid(), t: i.t, done: fresh ? false : !!i.done, ...(i.blk ? { blk: true } : {}) }));
function addList(kind, name, items, cols, ref = '') {
  state.lists.push(touch({ id: uid(), kind, ref, name, items, cols: cols || 2 })); save();
}

/** « Archiver » : enregistre une version de la check-liste. */
function saveVersion(n) {
  if (!n.data.items.length) return toast('Rien à archiver : c’est vide.');
  promptSheet('Archiver cette version', { label: 'Nom de la version', value: `Version du ${fmtStamp()}`, okLabel: 'Archiver' }, v => {
    addList('version', v.trim() || `Version du ${fmtStamp()}`, copyRows(n.data.items), n.data.cols, n.id);
    toast('Version archivée 💾');
  });
}
/** « Bibliothèque » d'une check-liste : recharger ou supprimer une version archivée. */
function versionsSheet(n) {
  const draw = () => {
    const ls = versionsOf(n);
    openSheet(`<h3>Versions archivées</h3>${ls.length ? `<div class="btn-list">${ls.map(l => `<div class="row" data-id="${l.id}">
      <button class="grow" data-load style="text-align:left"><strong>${esc(l.name)}</strong><br><span class="meta">${countLabel(l.items.length)}</span></button>
      <button data-del aria-label="Supprimer">🗑</button></div>`).join('')}</div>` : '<p class="empty small">Aucune version archivée. Utilise « Archiver ».</p>'}
      <button class="grow" data-close style="width:100%;margin-top:10px">Fermer</button>`, c => {
      $('[data-close]', c).onclick = closeSheet;
      $$('[data-id]', c).forEach(el => {
        const l = state.lists.find(x => x.id === el.dataset.id);
        $('[data-load]', el).onclick = () => {
          closeSheet();
          withUndo(`Version chargée : ${l.name}`, () => { n.data.items = copyRows(l.items); n.data.cols = l.cols; touch(n); });
          render();
        };
        $('[data-del]', el).onclick = () => { kill(l); save(); draw(); };
      });
    });
  };
  draw();
}
function defineTemplate(n) {
  if (!n.data.items.length) return toast('C’est vide : rien à définir comme type.');
  promptSheet('Définir comme liste type', { label: 'Nom de la liste type', value: noteTitle(n), okLabel: 'Enregistrer' }, v => {
    addList('template', v.trim() || noteTitle(n), copyRows(n.data.items, true), n.data.cols);
    toast('Liste type enregistrée ⭐');
  });
}

/** Listes types : visibles uniquement ici (jamais mélangées aux check-listes). */
function checklistTemplates() {
  const draw = () => {
    const ts = templates();
    openSheet(`<h3>Listes types</h3>
      <div class="row tpl-top"><button class="btn-gold grow" data-new>＋ Nouvelle liste type</button><button class="grow" data-from>Depuis une liste</button></div>
      ${ts.length ? `<div class="tpl-list">${ts.map(t => `<div class="tpl-row" data-id="${t.id}">
        <button class="tpl-use" data-use title="Ouvrir cette liste type"><strong>${esc(t.name)}</strong> <span class="meta">${countLabel(t.items.length, 'élément')}</span></button>
        <button class="mini" data-ren aria-label="Renommer" title="Renommer">✎</button>
        <button class="mini" data-dup>Dupliquer</button><button class="mini danger" data-del aria-label="Supprimer" title="Supprimer">🗑</button></div>`).join('')}</div>`
      : '<p class="empty small">Aucune liste type. Crée-en une, ou pars d’une check-liste existante.</p>'}
      <button class="grow" data-close style="width:100%;margin-top:10px">Fermer</button>`, c => {
      $('[data-close]', c).onclick = closeSheet;
      // « Depuis une liste » : la copie d'une check-liste devient une liste type (l'originale reste en place)
      $('[data-from]', c).onclick = () => {
        const ls = liveNotes().filter(x => x.type === 'checklist').sort((x, y) => noteTitle(x).localeCompare(noteTitle(y), 'fr'));
        openSheet(`<h3>Dupliquer depuis une check-liste</h3>${ls.length ? `<div class="btn-list">${ls.map(x => `<button data-pick="${x.id}" style="text-align:left"><strong>${esc(noteTitle(x))}</strong> <span class="meta">${countLabel(clReal(x.data.items).length, 'élément')}</span></button>`).join('')}</div>`
          : '<p class="empty small">Aucune check-liste à dupliquer.</p>'}<button class="grow" data-no style="width:100%;margin-top:10px">Annuler</button>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $$('[data-pick]', c3).forEach(b => (b.onclick = () => {
            const src = noteById(b.dataset.pick);
            addList('template', noteTitle(src), copyRows(src.data.items, true), src.data.cols);
            toast('Liste type créée ⭐'); draw();
          }));
        });
      };
      $('[data-new]', c).onclick = () => openSheet(`<h3>Nouvelle liste type</h3><form class="form"><label>Nom<input name="v" placeholder="Liste type" autocomplete="off"></label>
        <label>Éléments <span class="meta">(une ligne de texte = un élément de la liste)</span><textarea name="t" rows="10"></textarea></label>
        <div class="row" style="margin-top:10px"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Créer</button></div></form>`, c2 => {
        $('[data-no]', c2).onclick = draw;
        $('form', c2).onsubmit = e => {
          e.preventDefault();
          const f = e.target, name = f.elements.v.value.trim() || 'Liste type', rows = f.elements.t.value.split('\n').map(l => l.trim()).filter(Boolean);
          addList('template', name, copyRows(rows.map(t => ({ t })), true));
          toast('Liste type créée ⭐'); draw();
        };
        $('input', c2).focus();
      });
      $$('.tpl-row', c).forEach(el => {
        const t = state.lists.find(x => x.id === el.dataset.id);
        $('[data-ren]', el).onclick = () => promptSheet('Renommer la liste type', { label: 'Nom', value: t.name, okLabel: 'Renommer' }, v => { t.name = v.trim() || t.name; touch(t); save(); draw(); });
        $('[data-dup]', el).onclick = () => { addList('template', t.name + ' (copie)', copyRows(t.items, true), t.cols); toast('Liste type dupliquée.'); draw(); };
        $('[data-del]', el).onclick = () => openSheet(`<h3>Supprimer la liste type « ${esc(t.name)} » ?</h3><div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-red" data-ok>Supprimer</button></div>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $('[data-ok]', c3).onclick = () => { kill(t); save(); draw(); toast('Liste type supprimée.'); };
        });
        $('[data-use]', el).onclick = () => { closeSheet(); nav('#/memos/modele/' + t.id); };   // à remplir comme une check-liste ordinaire
      });
    });
  };
  draw();
}

const noteFromTemplate = (t, name, binders = []) => {
  const n = newNote('checklist', name, binders), here = currentBinder();
  n.data.items = copyRows(t.items, true); n.data.cols = t.cols;
  touch(n); save(); nav(noteHref(n.id, binders.includes(here) ? here : ''));
};
/** Menu ＋ Créer : nouvelle check-liste à partir d'une liste type. */
function checklistFromTemplate() {
  const ts = templates();
  openSheet(`<h3>Check-liste depuis une liste type</h3>${ts.length ? `<div class="btn-list">${ts.map(t => `<button data-id="${t.id}"><strong>${esc(t.name)}</strong>
    <span class="meta">${countLabel(t.items.length)}</span></button>`).join('')}</div>` : '<p class="empty small">Aucune liste type. Ouvre une check-liste puis « Définir comme type ».</p>'}`, c =>
    $$('[data-id]', c).forEach(b => (b.onclick = () => { const t = state.lists.find(x => x.id === b.dataset.id), here = presetBinder(); closeSheet(); noteFromTemplate(t, t.name, here ? [here] : []); })));
}

/* ---------- Page d'une liste type : même écran qu'une check-liste, en vert pâle ---------- */
let tplReturn = false;   // au retour (flèche), on rouvre la fenêtre « Listes types »
VIEWS.modele = (app, r) => {
  const l = templateById(r.id);
  if (!l) { nav('#/memos/type/listes'); return; }
  tplReturn = true;
  // la liste type sert de « note » à l'éditeur de check-liste : titre, données et date de modification sont ceux de la liste type
  const pn = { id: l.id, type: 'checklist', fav: false,
    get title() { return l.name; }, set title(v) { l.name = v; }, get data() { return l; },
    get updatedAt() { return l.updatedAt; }, set updatedAt(v) { l.updatedAt = v; } };
  document.body.classList.add('tpl-page');
  $('#view-title').innerHTML = `<span class="cl-tabic" title="Liste type">📑</span><span class="title-pill cl-pill tpl-pill"><span class="cl-pname">${esc(l.name)}</span></span>${PEN}`;
  const rename = () => promptSheet('Renommer la liste type', { label: 'Nom', value: l.name, okLabel: 'Renommer' }, v => { l.name = v.trim() || l.name; touch(l); save(); render(); });
  titleEdit = rename;
  setActions([
    { icon: '＋', label: 'Créer une check-liste', fn: () => promptSheet('Nom de la nouvelle check-liste', { label: 'Nom', value: l.name, okLabel: 'Créer', extra: binderChecks() }, (v, fields) => noteFromTemplate(l, v.trim() || l.name, fields.getAll('b'))) },
    { icon: '✎', label: 'Renommer', fn: rename },
  ]);
  app.innerHTML = '<div id="n-body"></div>';
  bodyChecklist($('#n-body'), pn);
};
