/* « ＋ Créer » (menu d'accueil, barre du bas, classeur) : créer n'importe quoi en un geste.
 * Ouvert depuis un classeur, ce qui est créé y est rangé. */
'use strict';

function quickAddSheet() {
  const item = (id, icon, label) => `<button class="qa-row" data-qa="${id}"><span>${icon}</span>${esc(label)}</button>`;
  const group = (key, title, items) => `<section class="qa-sec" data-g="${key}"><div class="qa-h">${esc(title)}</div>${items.join('')}</section>`;
  const here = binderById(presetBinder());
  openSheet(`<div class="qa-list">${here ? `<p class="qa-ctx">📁 Sera rangé dans « ${esc(here.name)} »</p>` : ''}
    ${group('classeurs', 'Classeurs', [item('binder', '🗂️', currentBinder() ? 'Nouveau sous-classeur' : 'Nouveau classeur')])}
    ${group('mm', 'Mémos', [item('m-divers', '📝', 'Nouveau Mémo')])}
    ${group('listes', 'Liste', [item('m-checklist', '☑️', 'Check-liste'), item('e-checklist', '⏳', 'Check-liste éphémère'),
      item('m-liste', '🗒️', 'Liste'), item('e-liste', '⏳', 'Liste éphémère'), item('tpl', '📑', 'Check-liste depuis une liste type')])}
    ${group('memos', 'Autres mémos', [item('mdp-new', '🔑', 'Mot de passe personnel'), ...MEMO_CATS.filter(t => t !== 'divers' && t !== 'listes' && t !== 'password').map(t => item('m-' + t, TYPE_META[t].icon, TYPE_META[t].one))])}</div>`, c => {
    $$('[data-qa]', c).forEach(b => (b.onclick = () => {
      const [kind, type] = b.dataset.qa.split('-');
      closeSheet();
      if (kind === 'binder') createBinderFlow();
      else if (kind === 'mdp') mdpAdd();
      else if (kind === 'tpl') checklistFromTemplate();
      else createNoteFlow(type, { eph: kind === 'e' });
    }));
  });
}
$('#tab-add').onclick = quickAddSheet;
