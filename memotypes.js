/* Mémos types : des modèles de mémo (texte, mise en forme, puces à cocher…). Ouverts depuis la page « Mémos ».
 * Ils sont conservés jusqu'à ce que tu les supprimes et ne se mélangent pas aux mémos. Données : state.lists = [{ id, kind:'template', name, text, html }]. */
'use strict';

const templates = () => newestFirst(live(state.lists).filter(l => l.kind === 'template'));
/** Contenu recopié d'un mémo ou d'un mémo type : toutes les puces décochées. */
const copyContent = d => ({ text: d.text || '', ...(d.html ? { html: d.html.replace(/data-ck="1"/g, 'data-ck="0"') } : {}) });
const newTemplate = (name, content = { text: '' }) => touch({ id: uid(), kind: 'template', name, ...content });
function addTemplate(name, content) { state.lists.push(newTemplate(name, content)); save(); }
const centerSheet = (html, bind) => openSheet(html, bind, { center: true });   // les fenêtres des mémos types s'ouvrent au centre
const firstLine = t => (t.text.split('\n').find(l => l.trim()) || '').trim().slice(0, 40);

/** Bouton « Définir comme mémo type » d'un mémo. */
function defineTemplate(n) {
  promptSheet('Définir comme mémo type', { label: 'Nom du mémo type', value: noteTitle(n), okLabel: 'Enregistrer', center: true }, v => {
    addTemplate(v.trim() || noteTitle(n), copyContent(n.data));
    toast('Mémo type enregistré ⭐');
  });
}

/** Fenêtre « Mémos types ». */
function memoTemplates() {
  const draw = () => {
    const ts = templates();
    centerSheet(`<h3>Mémos types</h3>
      <div class="row tpl-top"><button class="btn-gold grow" data-new>＋ Nouveau mémo type</button><button class="grow" data-from>Depuis un mémo</button></div>
      ${ts.length ? `<div class="tpl-list">${ts.map(t => `<div class="tpl-row" data-id="${t.id}">
        <button class="tpl-use" data-use title="Ouvrir ce mémo type"><strong>${esc(t.name)}</strong> <span class="meta">${esc(firstLine(t))}</span></button>
        <button class="mini" data-ren aria-label="Renommer" title="Renommer">✎</button>
        <button class="mini" data-dup>Dupliquer</button><button class="mini danger" data-del aria-label="Supprimer" title="Supprimer">🗑</button></div>`).join('')}</div>`
      : '<p class="empty small">Aucun mémo type. Crée-en un, ou pars d’un mémo existant.</p>'}
      <button class="grow" data-close style="width:100%;margin-top:10px">Fermer</button>`, c => {
      $('[data-close]', c).onclick = closeSheet;
      // « Depuis un mémo » : sa copie devient un mémo type (l'original reste en place)
      $('[data-from]', c).onclick = () => {
        const ls = liveNotes().filter(x => x.type === 'divers' && !x.lock).sort((x, y) => noteTitle(x).localeCompare(noteTitle(y), 'fr'));
        centerSheet(`<h3>Dupliquer depuis un mémo</h3>${ls.length ? `<div class="btn-list">${ls.map(x => `<button data-pick="${x.id}" style="text-align:left"><strong>${esc(noteTitle(x))}</strong> <span class="meta">${esc(firstLine(x.data))}</span></button>`).join('')}</div>`
          : '<p class="empty small">Aucun mémo à dupliquer.</p>'}<button class="grow" data-no style="width:100%;margin-top:10px">Annuler</button>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $$('[data-pick]', c3).forEach(b => (b.onclick = () => {
            const src = noteById(b.dataset.pick);
            addTemplate(noteTitle(src), copyContent(src.data));
            toast('Mémo type créé ⭐'); draw();
          }));
        });
      };
      $('[data-new]', c).onclick = () => {   // ouvert directement, nommé à la date du jour ; enregistré dès son premier contenu
        const t = newTemplate(dateName(templates().map(x => x.name)));
        openDraft('lists', t); closeSheet(); nav('#/memos/modele/' + t.id);
      };
      $$('.tpl-row', c).forEach(el => {
        const t = state.lists.find(x => x.id === el.dataset.id);
        $('[data-ren]', el).onclick = () => promptSheet('Renommer le mémo type', { label: 'Nom', value: t.name, okLabel: 'Renommer', center: true }, v => { t.name = v.trim() || t.name; touch(t); save(); draw(); });
        $('[data-dup]', el).onclick = () => { addTemplate(t.name + ' (copie)', copyContent(t)); toast('Mémo type dupliqué.'); draw(); };
        $('[data-del]', el).onclick = () => centerSheet(`<h3>Supprimer le mémo type « ${esc(t.name)} » ?</h3><div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-red" data-ok>Supprimer</button></div>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $('[data-ok]', c3).onclick = () => { kill(t); save(); draw(); toast('Mémo type supprimé.'); };
        });
        $('[data-use]', el).onclick = () => { closeSheet(); nav('#/memos/modele/' + t.id); };
      });
    });
  };
  draw();
}

/** Nouveau mémo à partir d'un mémo type. */
function noteFromTemplate(t, binders = []) {
  const here = currentBinder(), n = draftNote('divers', newNoteName('divers'), binders, copyContent(t));
  tplReturn = false;
  save(); nav(noteHref(n.id, binders.includes(here) ? here : ''));
}
/** Menu ＋ Créer : choisir le mémo type. */
function memoFromTemplate() {
  const ts = templates();
  centerSheet(`<h3>Mémo depuis un mémo type</h3>${ts.length ? `<div class="btn-list">${ts.map(t => `<button data-id="${t.id}"><strong>${esc(t.name)}</strong>
    <span class="meta">${esc(firstLine(t))}</span></button>`).join('')}</div>` : '<p class="empty small">Aucun mémo type. Ouvre un mémo puis « Définir comme mémo type ».</p>'}`, c =>
    $$('[data-id]', c).forEach(b => (b.onclick = () => { const t = state.lists.find(x => x.id === b.dataset.id), here = presetBinder(); closeSheet(); noteFromTemplate(t, here ? [here] : []); })));
}

/* ---------- Page d'un mémo type : le même éditeur qu'un mémo ---------- */
let tplReturn = false;   // au retour (flèche), on rouvre la fenêtre « Mémos types »
VIEWS.modele = (app, r) => {
  const l = templateById(r.id);
  if (!l) { nav('#/memos/type/divers'); return; }
  tplReturn = true;
  // le mémo type sert de « note » à l'éditeur : son texte et sa date de modification sont les siens
  const pn = { id: l.id, type: 'divers', data: l, get updatedAt() { return l.updatedAt; }, set updatedAt(v) { l.updatedAt = v; } };
  const rename = () => promptSheet('Renommer le mémo type', { label: 'Nom', value: l.name, okLabel: 'Renommer' }, v => { l.name = v.trim() || l.name; touch(l); save(); render(); });
  setNoteTitle({ icon: '📑', name: l.name, sub: 'Mémo type', onEdit: rename });
  setActions([
    { icon: '＋', label: 'Créer un mémo', fn: () => (isBlank(l) ? toast('Écris d’abord quelque chose.') : noteFromTemplate(l)) },
  ]);
  app.innerHTML = '<div id="n-body"></div>';
  bodyDivers($('#n-body'), pn, () => {});
};
