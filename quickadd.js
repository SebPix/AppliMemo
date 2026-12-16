/* « ＋ Créer » (menu d'accueil, barre du bas, classeur) : créer n'importe quoi en un geste.
 * Ouvert depuis un classeur, ce qui est créé y est rangé. */
'use strict';

function quickAddSheet() {
  const item = (id, icon, label) => `<button class="qa-row" data-qa="${id}"><span>${icon}</span>${esc(label)}</button>`;
  const group = (key, title, items) => `<section class="qa-sec" data-g="${key}"><div class="qa-h">${esc(title)}</div>${items.join('')}</section>`;
  const here = binderById(presetBinder());
  openSheet(`<div class="qa-list">${here ? `<p class="qa-ctx">📁 Sera rangé dans « ${esc(here.name)} »</p>` : ''}
    ${group('classeurs', 'Classeurs', [item('binder', FAN_ICON, currentBinder() ? 'Nouveau sous-classeur' : 'Nouveau classeur')])}
    ${group('mm', 'Notes', [item('quick', QUICK_ICON, 'Note rapide'), item('m-divers', '📝', 'Note'), item('dated', DATED_ICON, 'Note datée'), item('tpl', '📑', 'Note depuis une note type')])}
    ${group('memos', 'Autres mémos', [item('mdp-new', '🔑', 'Mot de passe personnel'), ...MEMO_CATS.filter(t => t !== 'divers' && t !== 'password').map(t => item('m-' + t, TYPE_META[t].icon, TYPE_META[t].one))])}</div>`, c => {
    $$('[data-qa]', c).forEach(b => (b.onclick = () => {
      const [kind, type] = b.dataset.qa.split('-');
      closeSheet();
      if (kind === 'binder') createBinderFlow();
      else if (kind === 'mdp') mdpAdd();
      else if (kind === 'tpl') memoFromTemplate();
      else if (kind === 'quick') quickNote();
      else if (kind === 'dated') datedSheet();
      else createNoteFlow(type);
    }));
  });
}
$('#tab-add').onclick = quickAddSheet;
