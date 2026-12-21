/* Notes types : des modèles de note (texte, mise en forme, puces à cocher…). Ouverts depuis la page « Notes ». Les écritures ont les leurs (« Modèle », page Écritures) : tt = 'ecritures'.
 * Ils sont conservés jusqu'à ce que tu les supprimes et ne se mélangent pas aux mémos. Données : state.lists = [{ id, kind:'template', name, text, html, tt? }]. */
'use strict';

/** Vocabulaire selon le genre de modèle : 'divers' (note type) ou 'ecritures' (modèle d'écriture). */
const TPL = {
  divers: { one: 'note type', Title: 'Notes types', make: 'Créer une note', from: 'Depuis une note', fromTitle: 'Dupliquer depuis une note', newBtn: '＋ Nouvelle note type', def: 'Définir comme note type', saved: 'Note type enregistrée ⭐', created: 'Note type créée ⭐',
    dup: 'Note type dupliquée.', del: 'Note type supprimée.', rename: 'Renommer la note type', delQ: n => `Supprimer la note type « ${n} » ?`, open: 'Ouvrir cette note type', none: 'Aucune note type. Crée-en une, ou pars d’une note existante.', noSrc: 'Aucune note à dupliquer.', sub: 'Note type' },
  ecritures: { one: 'modèle', Title: 'Modèles d’écritures', make: 'Créer une écriture', from: 'Depuis une écriture', fromTitle: 'Dupliquer depuis une écriture', newBtn: '＋ Nouveau modèle', def: 'Définir comme modèle', saved: 'Modèle enregistré ⭐', created: 'Modèle créé ⭐',
    dup: 'Modèle dupliqué.', del: 'Modèle supprimé.', rename: 'Renommer le modèle', delQ: n => `Supprimer le modèle « ${n} » ?`, open: 'Ouvrir ce modèle', none: 'Aucun modèle. Crées-en un, ou pars d’une écriture existante.', noSrc: 'Aucune écriture à dupliquer.', sub: 'Modèle d’écriture' },
};
const tplKind = l => (l && l.tt) || 'divers';
const templates = (type = 'divers') => newestFirst(live(state.lists).filter(l => l.kind === 'template' && tplKind(l) === type));
/** Contenu recopié d'un mémo ou d'un mémo type : toutes les puces décochées. */
const copyContent = d => ({ text: d.text || '', ...(d.html ? { html: d.html.replace(/data-ck="1"/g, 'data-ck="0"') } : {}) });
const newTemplate = (name, content = { text: '' }, type = 'divers') => touch({ id: uid(), kind: 'template', name, ...(type === 'ecritures' ? { tt: 'ecritures' } : {}), ...content });
function addTemplate(name, content, type = 'divers') { state.lists.push(newTemplate(name, content, type)); save(); }
/** Préréglage d'un modèle (conservation, couleur, classeurs) : les champs p* à reporter sur les notes créées. */
const presetOf = t => ['pKeep', 'pHours', 'pDays', 'pColor', 'pBinders'].reduce((o, k) => (t[k] !== undefined ? { ...o, [k]: Array.isArray(t[k]) ? [...t[k]] : t[k] } : o), {});
const daysLabel = d => (d % 365 === 0 ? `${d / 365} an${d >= 730 ? 's' : ''}` : `${d} jour${d > 1 ? 's' : ''}`);
const presetKeepText = t => (t.pKeep === 'eph' ? `éphémère · ${hoursLabel(t.pHours)}` : t.pKeep === 'arch' ? `archivée après ${daysLabel(t.pDays)}` : 'sans limite');
/** Réglage de la conservation des notes créées ; k : 'never' | 'eph' (v heures) | 'arch' (v jours). */
function setPreset(t, k, v) {
  delete t.pKeep; delete t.pHours; delete t.pDays;
  if (k === 'eph') { t.pKeep = 'eph'; t.pHours = v; } else if (k === 'arch') { t.pKeep = 'arch'; t.pDays = v; }
  touch(t); save();
}
/** Le mémo type vu comme une note pour les fenêtres Classeurs et Couleur : ses réglages sont ceux des notes à créer (pBinders, pColor), pas les siens. */
const presetAsNote = (t, type) => {
  const MAP = { binders: 'pBinders', color: 'pColor', title: 'name' };
  return new Proxy(t, { get: (o, k) => (k === 'type' ? type : o[MAP[k] || k]), set: (o, k, v) => { o[MAP[k] || k] = v; return true; }, deleteProperty: (o, k) => { delete o[MAP[k] || k]; return true; } });
};
/** Fenêtre de conservation des notes à créer : mêmes choix qu'une note ; l'archivage se donne en jours après la création. */
function presetKeepSheet(t, after) {
  const cur = t.pKeep || 'never', L = TPL[tplKind(t)];
  openSheet(`<h3>Conservation des notes créées</h3><p class="meta">Réglage pour les notes créées à partir de cette ${L.one}. Elle-même est conservée sans limite.</p>
    <div class="btn-list">${Core.KEEPS.map(k => keepRow(k, k === 'arch' ? (cur === 'arch' ? `Archivée ${daysLabel(t.pDays)} après sa création` : 'Part dans les archives un nombre de jours après sa création') : k === 'eph' ? (cur === 'eph' ? `Supprimable ${hoursLabel(t.pHours)} après sa création` : KEEP[k].desc) : KEEP[k].desc, k === cur ? '<b>✓</b>' : '')).join('')}</div>`, c => {
    const eph = bindEphSwipe(c);
    $$('[data-k]', c).forEach(b => (b.onclick = () => {
      const k = b.dataset.k;
      if (k === 'eph' && eph.swiped()) return;
      if (k === 'arch') return presetDaysSheet(t, after);
      const h = Math.max(1, Math.round(eph.hours()));
      closeSheet(); setPreset(t, k, h); toast(k === 'eph' ? `Les notes créées seront éphémères (${hoursLabel(h)}).` : 'Les notes créées seront conservées sans limitation de durée.'); after && after();
    }));
  });
}
function presetDaysSheet(t, after) {
  const PRE = [['1 semaine', 7], ['1 mois', 30], ['6 mois', 182], ['1 an', 365]];
  openSheet(`<h3>Archivage donné</h3><form class="form"><label>Archiver la note créée après (jours)<input type="number" name="d" inputmode="numeric" min="1" max="3650" value="${t.pKeep === 'arch' ? t.pDays : 30}" required></label>
    <div class="row wrap">${PRE.map(([l], i) => `<button type="button" class="mini" data-p="${i}">${l}</button>`).join('')}</div>
    <p class="meta">Passé ce délai après sa création, la note part dans les archives (Bibliothèque). Elle n’est pas supprimée.</p>
    <div class="row"><button type="button" class="grow" data-no>Annuler</button><button class="grow btn-gold" type="submit">Valider</button></div></form>`, c => {
    $$('[data-p]', c).forEach(b => (b.onclick = () => { $('input', c).value = PRE[+b.dataset.p][1]; }));
    $('[data-no]', c).onclick = closeSheet;
    $('form', c).onsubmit = e => {
      e.preventDefault();
      const d = Math.round(+e.target.elements.d.value);
      if (!(d >= 1)) return toast('Choisis un nombre de jours.');
      closeSheet(); setPreset(t, 'arch', Math.min(d, 3650)); toast(`Les notes créées seront archivées après ${daysLabel(Math.min(d, 3650))}.`); after && after();
    };
  });
}
const firstLine = t => (t.text.split('\n').find(l => l.trim()) || '').trim().slice(0, 40);

/** Bouton « Définir comme note type » d'une note (« … comme modèle » pour une écriture). */
function defineTemplate(n) {
  const type = n.type === 'ecritures' ? 'ecritures' : 'divers', L = TPL[type];
  promptSheet(L.def, { label: type === 'ecritures' ? 'Nom du modèle' : 'Nom de la note type', value: noteTitle(n), okLabel: 'Enregistrer' }, v => {
    addTemplate(v.trim() || noteTitle(n), copyContent(n.data), type);
    toast(L.saved);
  });
}

/** Fenêtre « Mémos types ». */
function memoTemplates(type = 'divers') {
  const L = TPL[type];
  const draw = () => {
    const ts = templates(type);
    openSheet(`<h3>${L.Title}</h3>
      <div class="row tpl-top"><button class="btn-gold grow" data-new>${L.newBtn}</button><button class="grow" data-from>${L.from}</button></div>
      ${ts.length ? `<div class="tpl-list">${ts.map(t => `<div class="tpl-row" data-id="${t.id}">
        <button class="tpl-use" data-use title="${L.open}"><strong>${esc(t.name)}</strong> <span class="meta">${esc(firstLine(t))}</span></button>
        <button class="mini" data-ren aria-label="Renommer" title="Renommer">✎</button>
        <button class="mini" data-dup>Dupliquer</button><button class="mini danger" data-del aria-label="Supprimer" title="Supprimer">🗑</button></div>`).join('')}</div>`
      : `<p class="empty small">${L.none}</p>`}
      <button class="grow" data-close style="width:100%;margin-top:10px">Fermer</button>`, c => {
      $('[data-close]', c).onclick = closeSheet;
      // « Depuis un mémo » : sa copie devient un mémo type (l'original reste en place)
      $('[data-from]', c).onclick = () => {
        const ls = activeNotes().filter(x => x.type === type && !x.lock).sort((x, y) => noteTitle(x).localeCompare(noteTitle(y), 'fr'));
        openSheet(`<h3>${L.fromTitle}</h3>${ls.length ? `<div class="btn-list">${ls.map(x => `<button data-pick="${x.id}" style="text-align:left"><strong>${esc(noteTitle(x))}</strong> <span class="meta">${esc(firstLine(x.data))}</span></button>`).join('')}</div>`
          : `<p class="empty small">${L.noSrc}</p>`}<button class="grow" data-no style="width:100%;margin-top:10px">Annuler</button>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $$('[data-pick]', c3).forEach(b => (b.onclick = () => {
            const src = noteById(b.dataset.pick);
            addTemplate(noteTitle(src), copyContent(src.data), type);
            toast(L.created); draw();
          }));
        });
      };
      $('[data-new]', c).onclick = () => {   // ouvert directement, nommé à la date du jour ; enregistré dès son premier contenu
        const t = newTemplate(dateName(templates(type).map(x => x.name)), undefined, type);
        openDraft('lists', t); closeSheet(); nav('#/memos/modele/' + t.id);
      };
      $$('.tpl-row', c).forEach(el => {
        const t = state.lists.find(x => x.id === el.dataset.id);
        $('[data-ren]', el).onclick = () => promptSheet(L.rename, { label: 'Nom', value: t.name, okLabel: 'Renommer' }, v => { t.name = v.trim() || t.name; touch(t); save(); draw(); });
        $('[data-dup]', el).onclick = () => { addTemplate(t.name + ' (copie)', { ...copyContent(t), ...presetOf(t) }, type); toast(L.dup); draw(); };
        $('[data-del]', el).onclick = () => openSheet(`<h3>${esc(L.delQ(t.name))}</h3><div class="row"><button class="grow" data-no>Annuler</button><button class="grow btn-red" data-ok>Supprimer</button></div>`, c3 => {
          $('[data-no]', c3).onclick = draw;
          $('[data-ok]', c3).onclick = () => { kill(t); save(); draw(); toast(L.del); };
        });
        $('[data-use]', el).onclick = () => { closeSheet(); nav('#/memos/modele/' + t.id); };
      });
    });
  };
  draw();
}

/** Nouveau mémo à partir d'un mémo type. */
function noteFromTemplate(t, binders = []) {
  const here = currentBinder(), type = tplKind(t), pre = (t.pBinders || []).filter(binderExists), all = [...new Set([...binders, ...pre])];   // ses classeurs prévus s'ajoutent à celui d'où l'on crée
  const n = draftNote(type, t.name, all, copyContent(t));   // même titre que le modèle (renommable ensuite)
  // réglages prévus dans le modèle (jamais appliqués à lui-même) : couleur, puis conservation
  if (t.pColor) { n.color = t.pColor; n.colorAt = Date.now(); }
  if (t.pKeep === 'eph') setKeep(n, 'eph', ephUntil(t.pHours));
  else if (t.pKeep === 'arch') { const d = new Date(); d.setDate(d.getDate() + t.pDays); d.setHours(23, 59, 59, 999); setKeep(n, 'arch', d.getTime()); }
  tplReturn = false;
  save(); nav(noteHref(n.id, all.includes(here) ? here : ''));
}
/** Menu ＋ Créer : choisir le mémo type. */
function memoFromTemplate() {
  const ts = templates('divers');
  openSheet(`<h3>Note depuis une note type</h3>${ts.length ? `<div class="btn-list">${ts.map(t => `<button data-id="${t.id}"><strong>${esc(t.name)}</strong>
    <span class="meta">${esc(firstLine(t))}</span></button>`).join('')}</div>` : '<p class="empty small">Aucune note type. Ouvre une note puis « Définir comme note type ».</p>'}`, c =>
    $$('[data-id]', c).forEach(b => (b.onclick = () => { const t = state.lists.find(x => x.id === b.dataset.id), here = presetBinder(); closeSheet(); noteFromTemplate(t, here ? [here] : []); })));
}

/* ---------- Page d'un mémo type : le même éditeur qu'un mémo ---------- */
let tplReturn = false;   // au retour (flèche), on rouvre la fenêtre des modèles : 'divers' (page Notes) ou 'ecritures' (page Écritures)
VIEWS.modele = (app, r) => {
  const l = templateById(r.id);
  if (!l) { nav('#/memos/type/divers'); return; }
  const type = tplKind(l), L = TPL[type];
  tplReturn = type;
  // le mémo type sert de « note » à l'éditeur : son texte et sa date de modification sont les siens
  const pn = { id: l.id, type, data: l, get updatedAt() { return l.updatedAt; }, set updatedAt(v) { l.updatedAt = v; } };
  const rename = () => promptSheet(L.rename, { label: 'Nom', value: l.name, okLabel: 'Renommer' }, v => { l.name = v.trim() || l.name; touch(l); save(); render(); });
  setNoteTitle({ icon: '📑', name: l.name, sub: L.sub, onEdit: rename });
  const P = presetAsNote(l, type), nb = (l.pBinders || []).filter(binderExists).length;
  setActions([
    { icon: '＋', label: L.make, fn: () => (isBlank(l) ? toast('Écris d’abord quelque chose.') : noteFromTemplate(l)) },
    // les trois réglages suivants sont ceux des notes qui seront créées ; le modèle lui-même n'est ni éphémère, ni colorié, ni classé
    { icon: KEEP[l.pKeep || 'never'].icon, label: `Conservation des notes créées : ${presetKeepText(l)}`, fn: () => presetKeepSheet(l, render) },
    { icon: '📁', label: `Classeurs des notes créées${nb ? ` : ${nb}` : ''}`, fn: () => fileSheet([P], render) },
    { icon: '🎨', label: `Couleur des notes créées${l.pColor ? ' ✓' : ''}`, fn: () => noteColorSheet(P, '') },
  ]);
  setBarOpts({ get: () => l.open, set: v => { if (v === '000') delete l.open; else l.open = v; touch(l); save(); } });
  app.innerHTML = '<div id="n-body"></div>';
  bodyDivers($('#n-body'), pn, () => {});
};
