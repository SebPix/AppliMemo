# AppliMémo

Ma journée en blocs : planning, à faire, mémos et thématiques. PWA installable, utilisable hors-ligne.
Issue de MonPlanning (Python/Toga), réécrite pour le web.

**En ligne :** https://sebpix.github.io/AppliMemo/

## Structure
Barre du bas : **Journée · À faire · Check-listes · Mémos · Bibliothèque** ; roue ⚙︎ = Préférences.
- *Mise en forme* : bande sous la barre du haut, **2 lignes** défilables (1 : gras · italique · souligné · taille · couleur · surlignage ; 2 : alignement · puces · numéros · effacer), pour les textes longs (blocs de la journée, détails des tâches, mémo divers). Une **poignée à gauche** de chaque ligne : glisser vers le haut la rétracte (la poignée de la ligne 2, plus haut encore, rétracte les deux) ; tout rétracté, une fine zone « glisse vers le bas » ramène la ligne 1, puis la 2 en glissant plus loin. Même barre dans Améliorations. Le texte brut est conservé à côté du HTML (recherche, #thèmes) ; voir `rich.js` et `core.js`.
- *À faire* : détail déroulant par ligne (▼) ; bandeau du haut : sauvegarder, versions, listes types, définir comme type, PDF.
- *Listes* (ex-Check-listes) : l'onglet propose quatre créations — **Check-liste** (nommable, lignes compactes en 1/2/3 colonnes, 20 lignes minimum par colonne, texte complet dans une fenêtre centrale au clic), **Check-liste éphémère**, **Liste** et **Liste éphémère**. Dans une check-liste, chaque ligne **et chaque bloc de texte** se coche (barré) ; un bloc de texte est créé déployé (la fenêtre s'étire au fil des lignes), sa case à cocher apparaît à gauche de la flèche dès qu'on en sort ; les blocs restent sur une colonne, les lignes sur 1 à 3. Une **Liste** est une seule zone de remplissage (texte mis en forme, toujours à la taille de son contenu) dans laquelle on insère des **blocs** déployables (titre + texte) et des **check-listes** (hauteur = contenu) : boutons « ＋ Bloc » / « ＋ Check-liste » au-dessus de la zone, le nouvel élément se place tout en haut, sauf si le curseur est sur une ligne de texte : il s'insère alors juste après cette ligne ; la poignée ⠿ se **glisse** où l'on veut — entre deux lignes de texte (le texte est coupé à cet endroit, un trait doré montre où l'élément se posera) ou entre deux éléments ; au clavier, ↑ ↓ sur la poignée le déplacent d'une ligne, flèche ▾ pour réduire / déployer, 🗑 pour supprimer. Deux blocs, ou un bloc et une check-liste, peuvent se suivre sans ligne de texte entre eux (une fine bande en pointillés permet d'y écrire une ligne). Données : `data.parts` (morceaux de texte, `blk`, `cl`, dans l'ordre d'affichage). Une note **éphémère** (`eph` = date d'expiration) est effacée 24 h après sa création, sans archivage, sauf si on la **conserve** (bouton « Conserver ») ; elle se crée d'un clic, sans nom demandé (« Liste du 02/12 14:35 »), et apparaît avec ⏳ et le temps restant.
- *Mémos* : divers, mots de passe (coffre chiffré ; une **indication** obligatoire à la création, lisible coffre verrouillé via le bouton 💡 Indice, modifiable dans Préférences — elle est en clair, donc jamais le mot de passe lui-même), anniversaires, web, mails, lieux, photos (Bunny), **mémos vocaux** (enregistrement au micro ; les sons restent dans IndexedDB sur l’appareil, ils ne sont pas dans les exports JSON).
- *Bibliothèque* : arborescence de tout le contenu, recherche plein texte et `#thèmes`.

## Synchronisation entre appareils (Firebase, facultative)
Préférences → **🔄 Synchronisation entre appareils** : adresse e-mail et mot de passe du compte. Sans connexion, rien n'est chargé ni envoyé.
- **Local d'abord** : l'appli fonctionne hors ligne ; les changements partent au retour du réseau. Voir `sync.js` (Firebase, écran) et `sync-core.js` (fusion, sans dépendance).
- **Synchronisé** : journées, à faire, listes, mémos, versions et listes types, coffre (toujours chiffré), Planning, notes Améliorations, thématiques, durées par niveau. **Non synchronisé** : sons des mémos vocaux, préférences de l'appareil (thème, verrouillage, Bunny, Google).
- **Conflits** : chaque élément est envoyé séparément, la version la plus récente gagne (bloc par bloc dans une journée). Deux appareils qui modifient le **même** mémo en même temps : seule la dernière version reste. Améliorations : les deux textes sont mis à la suite.
- **Deux coffres créés séparément** : la synchro se met en pause ; Préférences → « Réunir les coffres » (les deux mots de passe sont demandés).
- Une nouveauté reçue pendant une saisie ou une fenêtre ouverte ne s'affiche qu'ensuite. L'effacement automatique attend d'avoir reçu les nouveautés (hors ligne, un appareil synchronisé n'efface donc rien).
- Suppressions, « Tout effacer » et import « Remplacer » **s'appliquent à tous les appareils**. Se déconnecter laisse les données sur l'appareil.
- Hors coffre, les données sont lisibles par l'hébergeur (Google). Garder des exports JSON de temps en temps.

### Configuration du projet Firebase
1. Authentication : activer *Adresse e-mail / Mot de passe*, créer le compte, puis désactiver la création de comptes (*Settings → User actions*).
2. Firestore Database : base en mode production ; onglet *Règles* : coller [`firestore.rules`](firestore.rules) (UID du compte), *Publier*.
3. Paramètres du projet → application Web : recopier `firebaseConfig` dans [`config.js`](config.js) (valeurs publiques, pas des secrets).

## Export / import JSON
Le fichier contient l'état (journées, à faire, mémos, check-listes, coffre) **et une section `local`** : notes **Améliorations** (par page + interrupteur), **Planning** (dates + nom), durées d'archivage par niveau, liste des thématiques. Export d'une sélection : seules les notes Améliorations des pages cochées. À l'import, « Fusionner » garde les notes locales (une note différente sur la même page est ajoutée à la suite), « Remplacer » les écrase. Hors export : préférences propres à l'appareil (thème, verrouillage, Bunny, Google), mémos vocaux (IndexedDB).

## Améliorations
Bouton 💡 de l'accueil → languette jaune sur toutes les pages : un bloc-notes **par page**, avec sa propre barre de **mise en forme** (gras, couleurs, **puces**, numéros…). Bouton **📋 Récap** dans l'en-tête de la fenêtre : liste toutes les notes Améliorations classées par page (clic = aller à la page ; « Copier tout » = texte brut). Stockage local, inclus dans les exports JSON.

## Mise à jour forcée
Préférences → **🔄 Mise à jour de l’appli** : « Vérifier la version en ligne » compare avec la version installée ; « Forcer la mise à jour » retélécharge tous les fichiers (cache HTTP contourné), désinscrit le service worker, vide ses caches et recharge. Les données ne sont pas touchées.

## Google Agenda (facultatif, `gcal.js`)
Préférences → carte **📆 Google Agenda** : adresse Gmail (facultative, préremplit la connexion), puis « Se connecter ». L'appli embarque l'identifiant client OAuth du projet Google Cloud de son auteur (public, pas un secret ; projet en **mode Test** : seuls les comptes ajoutés comme *utilisateurs de test* dans la console Google peuvent se connecter, 100 au maximum). Section « Avancé » : utiliser son propre identifiant (créer un projet Google Cloud, activer *Google Calendar API*, écran de consentement en mode Test avec son Gmail comme utilisateur de test, ID client *Application Web* dont l'origine autorisée est l'adresse du site, sans URI de redirection). Le script de Google n'est chargé qu'à l'ouverture d'une fenêtre 📆 Agenda.
- **Journée** : bouton 📆 Agenda → chaque bloc avec horaire = un événement horaire ; sous-titre + blocs sans horaire = un événement « toute la journée ».
- **Tâche** : bouton 📆 sur la ligne → date (+ heure) → événement. **Mémo** : bouton 📆 Agenda du bandeau.
- Chaque événement contient un **lien** (champ « source » + description) qui rouvre l'élément : `#/note/<id>` ou `#/journee/AAAA-MM-JJ`. « Copier le lien » permet aussi de le coller dans un événement créé à la main dans Google Agenda.
- Les événements ont un identifiant déterministe : renvoyer = mettre à jour, jamais dupliquer. Tant qu'on est connecté (jeton ~1 h, en mémoire seulement), les modifications sont renvoyées automatiquement ; retirer la date ou supprimer l'élément supprime l'événement.
- **« Titre seulement »** (activé par défaut, Préférences) : seuls titre, date et lien partent chez Google, jamais le texte des tâches, blocs ou mémos (l'agenda n'est pas chiffré et reste visible de qui y a accès). Le coffre de mots de passe n'envoie jamais que son titre.
- Rien ne part sans identifiant client ni connexion ; le reste de l'app reste local et hors-ligne.

## Archivage automatique
Chaque journée, note, check-liste, tâche et version a une durée d'archivage, réglable depuis le bandeau du haut (« Archive : … ») :
🔴 illimitée · 🟠 1 année · 🔵 1 mois · ⚪ 1 semaine · 🌈 à la demande : rien n'est effacé tout seul, l'app *propose* de supprimer à la date choisie (demain, 1 semaine, 1 mois, 1 an) (bandeau vertical à gauche de l'élément). Passé ce délai **sans modification**, l'élément est effacé
à l'ouverture de l'app. Par défaut : illimitée. Voir `purgeExpired()` dans `app.js`.

## Fonctionnement
- HTML/CSS/JS purs, **aucune étape de build**, aucune dépendance.
- Les données sont **sur l'appareil** (localStorage), et en copie dans Firestore si la synchronisation est activée. Sauvegarde :
  Préférences → *Exporter* / *Importer* (`.json`). L'import **fusionne** : la version la plus récente de chaque élément gagne.
- Chaque élément a un `id`, un `updatedAt` et, s'il est supprimé, un `deletedAt` (voir `core.js`).

## Lancer en local
```sh
python3 -m http.server 8000     # puis http://localhost:8000
node tests/core.test.js         # tests de migration / fusion / annulation
node tests/vault.test.js        # tests du chiffrement du coffre
node tests/gcal.test.js         # événements Google Agenda (identifiants, horaires, liens)
node tests/sync.test.js         # fusion entre appareils (synchronisation)
# tests d'interface : ouvrir http://localhost:8000/tests/ui.html, tests/gcal-ui.html et tests/sync-ui.html (résultats affichés sur la page)
```

## Publier sur GitHub Pages
1. Pousser le contenu de ce dossier à la racine de la branche `main` du dépôt.
2. Dépôt → *Settings* → *Pages* → *Build and deployment* → Source : **Deploy from a branch** → `main` / `/ (root)`.
3. Après une minute, le site est en ligne. Tous les chemins sont relatifs : l'app fonctionne quel que soit le nom du dépôt.

Dépôt : https://github.com/SebPix/AppliMemo — adresse du site : `https://sebpix.github.io/AppliMemo/`.

## Mettre à jour
Modifier `CACHE` dans `sw.js` (`applimemo-vN` → `vN+1`…) à chaque publication, pour que les appareils rechargent les fichiers.

## Installer sur iPhone
Safari → Partager → *Sur l'écran d'accueil*.

## À venir
Ouvrir la synchronisation à d'autres personnes, sur invitation.
