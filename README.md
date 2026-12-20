# AppliMémo 1.2.10

Mes mémos. PWA installable, utilisable hors ligne.
Version repartie d'une base épurée : les éléments de la 1.1.7 y sont repris un par un.

## Versions : en ligne et Développement
- **En ligne** = branche `main`, publiée à la racine du site. **Développement** = branche `dev`, publiée dans `dev/` (même site, autre adresse). Préférences → « Ouvrir la version Développement » / « Ouvrir la version en ligne ».
- La version Développement a ses **propres données** (clés `dev.…` du navigateur, collections Firestore `data121dev` / `audio121dev`) ; seule la session de connexion est commune. Préférences → « Copier les données de la version en ligne » (cet appareil : notes, classeurs, Améliorations ; pas les réglages, la synchronisation ni les sons) la remplit pour tester.
- Son numéro est **calculé** : celui de la version en ligne + 1, suivi de « .dev » (1.2.14 → 1.2.15.dev). Ne jamais le saisir dans `dev`.
- **Règle** : `dev` contient toujours `main`. Les modifications faites depuis VS Code vont directement dans `main` ; avant toute tâche sur `dev`, et avant de publier, fusionner `main` dans `dev`. « Publier dev » = fusionner `dev` dans `main`. Ne pas changer `VERSION` dans `sw.js` : la publication le remplace par le numéro du commit.
- Publication : `.github/workflows/publier.yml` (relancé par `publier-dev.yml` à chaque envoi sur `dev`) assemble les deux versions avec `.github/publier.sh`. Réglage unique : GitHub → Settings → Pages → Source : **GitHub Actions**.

## Écrans
- **Barre du bas** : Menu · Classeurs · Mémos · Bibliothèque / Accès rapide · ＋ Créer.
- **Menu** (4 lignes) : Note rapide · Notes · Note datée / Classeurs · Mémos / Accès rapide sur Bibliothèque (deux rectangles qui forment un carré) · ＋ Créer / Préférences · Calendrier · Améliorations.
- **Notes et Mémos** : « Notes » désigne les textes libres ; « Mémos » est l'ensemble (Notes, Coffres-forts, Écritures, Anniversaires…).
- **Barre du haut** : au **Menu**, la toucher rouvre le **dernier fichier ouvert** (note, mémo, note type ou classeur), même après une fermeture de l'appli. Sur Classeurs, Mémos, Bibliothèque et Accès rapide, toucher le titre ramène au **Menu**. Dans Accès rapide, les filtres de la liste complète s'ouvrent en retouchant **Liste complète ▾**.
- **Recherche au Menu** : glisser vers la gauche en partant de « Note datée » (vers « Notes ») rétracte les 3 boutons du haut ; il reste une flèche ‹ et une barre de recherche (même largeur que les 3 boutons). La flèche, ou un glissé vers la droite sur la barre, les remet. Entrée : la recherche s'ouvre dans Accès rapide (« Rechercher dans tous les mémos… »). Au départ, l'aspect est inchangé.
- **Mémos**, depuis le Menu : toujours la page des rubriques (Mémos, Coffres-forts…). La barre du bas, elle, ramène à la dernière page vue de l'onglet.
- **Créer** un document l'ouvre directement, nommé à la date du jour. **Note rapide** (Menu ou ＋ Créer) : une note « Now ! » vierge, éphémère (24 h), prête à écrire.
- **Tout nouveau document** (notes types comprises) n'est enregistré qu'à partir de son premier contenu (1 caractère ou un élément ajouté) ; quitté vide, rien n'est gardé. Le nom, la durée et le classement ne comptent pas.
- **Classeurs** : tes dossiers, qui peuvent en contenir d'autres. Une note peut en avoir plusieurs ; sans classeur, elle est « non classée ».
- **Onglet Mémos** : Notes, Coffres-forts, écritures, anniversaires, adresses web, adresses mail, lieux, mémos vocaux.
- **Notes** : « ＋ Note rapide », « ＋ Note », « ＋ Note datée » ; les genres **Toutes · Rapides · Notes · Datées** et la **📚 Note calendrier** ; « 📑 Note type » ; bouton **Filtre**, qui déroule la ligne **classeur · ★ Favoris · 🕘 Récents** (les 10 derniers modifiés) **· Durée** de conservation (actionné = en surbrillance ; ils se cumulent, et « Filtre (n) » reste allumé tant qu'ils agissent) ; recherche, notes existantes.
- **Notes types** : des modèles de note. En créer une vide ou **depuis une note** (ou titre d'une note → « Définir comme note type ») ; renommer, dupliquer, supprimer. Pour s'en servir : l'ouvrir puis titre → **Créer une note**, ou ＋ Créer → « Note depuis une note type ». Les puces y reviennent décochées.
- La page Notes peut n'**afficher qu'un classeur** (ses sous-classeurs compris) ou les non classés ; ce qu'on crée alors y est proposé.
- **Bibliothèque** (page 1/2) : classeurs et leur contenu, mémos par type, recherche, `#thèmes`, sélection pour export. **Accès rapide** (page 2/2) : favoris, récents, liste complète filtrable.
- Les boutons d'une page (conservation, Google Agenda, PDF…) s'ouvrent en **touchant le titre** ; pour renommer : le nom ✏️ en haut de cette fenêtre. Dans la fenêtre de renommage, toucher le champ sélectionne tout le nom.
- **Bande sous la barre du haut** : « Mise en forme » et « Ajouts » (dès qu'il y a un texte à remplir), « Affichage » (sur un document : **Classer** et **Arborescence**), ses **#raccourcis** (les toucher : leurs notes), puis **annuler / rétablir** ↶ ↷ (notes et notes types). Chaque onglet : toucher pour déployer ou rétracter ses lignes ; glisser une poignée pour n'en garder qu'une.
- **Arborescence** : fenêtre centrale sur fond flouté, « Classeurs › classeur › sous-classeur › note », chaque étape étant un lien.
- **Document éphémère** : « +24h », à côté du temps restant, repousse sa suppression d'un jour.
- **Sélections multiples** (clavier) : ⌘ + glisser (Ctrl ailleurs que sur Mac) ajoute un morceau de texte ; la mise en forme s'applique à tous. ⌘ + clic sur un morceau le retire ; un clic simple ou une frappe les oublie.

## Notes datées et archives
- **Cinq notes datées** : jour, semaine (du lundi au dimanche), mois, saison (astronomique), année. **Une seule par période.** « Note datée » (Menu, Notes, ＋ Créer) : choisir la date (aujourd’hui par défaut) puis le genre ; la note s’ouvre si elle existe, sinon elle est créée à son premier contenu.
- Chacune a son propre texte, et au bas de la page le menu déroulant **📚 Notes incluses** : les notes plus courtes de sa période (une semaine à cheval figure dans ses deux mois) et les notes rapides créées pendant cette période.
- **📚 Note calendrier** : toutes les notes datées et les notes rapides, filtrées par genre, par date ou par période, triées dans le temps ; « ＋ Nouvelle note datée ».
- **Archivage** : une note datée est archivée dès que sa période est terminée ; une note en « Archivage donné », après sa date. Archivée, elle n’apparaît plus dans Notes, Mémos, Accès rapide ni les Classeurs ; elle reste dans la Bibliothèque (rubrique **Archives**), la Note calendrier et les notes qui la reprennent. Rien n’est supprimé.
- **Notes rapides** : éphémères par défaut, jamais archivées tant qu’elles le sont. Une fois supprimées, elles disparaissent aussi des notes qui les reprenaient.

## Calendrier
Depuis le Menu : les évènements de l’agenda Google indiqué dans les Préférences (« Agenda cible »).

- À l’ouverture depuis le Menu : la **journée en cours**. La connexion à Google dure environ 1 h ; ensuite (ou après un rechargement), elle part toute seule en touchant « Calendrier » au Menu dès que l’adresse Gmail est renseignée dans les Préférences (ou qu’on s’est déjà connecté). Une fenêtre Google s’ouvre ; la toute première fois sur l’appareil, il faut y autoriser l’accès, ensuite elle se referme seule. Bloquée ou refusée : « Se connecter à Google ». Après « Se déconnecter », plus de connexion automatique.
- **Toucher le titre** : options de la page. « Couleur d’un organisateur » liste ceux de la période affichée ; la couleur choisie **entoure** tous leurs évènements (le fond reste la couleur propre à chaque évènement). Visible dans AppliMémo seulement ; synchronisée avec les réglages Google Agenda.
- **Affichage par calendrier** (même menu) : coche les agendas (les tiens et ceux auxquels tu es abonné) et les **organisateurs** à afficher ; un évènement est montré s’il correspond à l’un des deux, tout si rien n’est coché. Les organisateurs sont cherchés dans les évènements de toutes les années, puis la liste est gardée sur l’appareil. Sous le titre, une pastille par agenda ou organisateur coché (couleur donnée à cet organisateur, sinon celle de l’agenda dans Google). La première fois, Google demande en plus le droit de lire la liste de tes agendas. Sur un agenda en lecture seule, pas de modification possible ; sur un agenda partagé, tes changements sont vus des autres. Les dates des notes partent toujours dans l’« Agenda cible ».
- Couleur de la page : rouge clair. En haut : la date ou la période affichée ; à gauche, l’icône du Calendrier ramène au Menu.
- Sous la barre du haut : le choix de la période — jour en cours, une date, une période (début puis fin), la semaine en cours (du lundi au dimanche), une semaine, la semaine à venir (aujourd’hui et 6 jours), le mois en cours, un mois, le mois à venir (d’aujourd’hui à la veille du même jour le mois suivant). Elle se charge dès qu’on la choisit ; **⟳** la relit.
- **Aujourd’hui** (entre les flèches) : revient au jour en cours. **⟳** : actualiser.
- Flèches **‹ ›** : la période précédente ou suivante, au même pas (jour, semaine, mois ; une période donnée avance de sa propre longueur).
- **Maintenir 1 s** un évènement : couleur (celle de Google Agenda), **#**, **clignotement** (discret ; sans couleur choisie, l’évènement est rouge tant qu’il clignote, dans AppliMémo seulement), changer la date, supprimer. En liste et évènements entiers, **glisser vers la gauche** montre les mêmes boutons. Tout est écrit dans Google Agenda ; les # et le clignotement ne se voient que dans AppliMémo (et pas dans les pages # de la Bibliothèque). Évènement répété : seule la date touchée est modifiée. La date d’un évènement venu d’une note est aussi changée (ou retirée) dans la note.
- Fenêtre « Affichage » (maintenue 1 s) : **Stopper les évènements clignotants**, à toutes les dates.
- Bouton **Affichage** : liste (1 ligne, à dérouler), évènements entiers, grandes (2 par ligne), moyennes (3) et petites icônes (4). Un clic : la vue suivante ; maintenu 1 s : choix de la vue par défaut.
- Un évènement créé depuis une note propose « Ouvrir la note ».
- Les évènements ne sont **pas enregistrés** : hors ligne, ou après fermeture de l’appli, ils ne sont pas consultables.

## Affichage des listes
Sur toute page qui liste des documents (Notes et autres mémos, accueil Mémos, Coffres-forts, Bibliothèque, Accès rapide, page d'un #, Classeurs), le bouton aux **neuf carrés**, à droite du titre :

- **un clic** passe à la vue suivante ;
- **maintenu 1 s**, il ouvre la fenêtre « Affichage » : choisir une vue, et cocher celle qui sera **par défaut**.

Les vues : Liste · grandes, moyennes ou petites icônes (2, 3, 4 par ligne). Classeurs : Standard (dossiers en tuiles, fichiers en lignes) · petites, moyennes ou grandes icônes · Liste (arborescence, contenu en retrait, dossiers repliables).
La vue par défaut est retenue sur l'appareil, pour chaque rubrique (tous les classeurs ensemble) ; la vue choisie par un clic dure tant que l'appli est ouverte.

- **Glisser-déposer** (pages des classeurs) : un fichier ou un dossier sur un dossier. À la souris : cliquer et glisser ; au doigt : maintenir un court instant puis glisser. Un bandeau en haut permet de remonter d'un niveau ou de sortir du dossier. Un fichier déplacé quitte le dossier d'où on l'a pris et garde ses autres classeurs ; « Annuler » revient en arrière.

**Fenêtres** : toutes s'ouvrent au centre, sur un fond légèrement flouté (`--blur` dans `styles.css`) ; un toucher en dehors les referme.

## Ajouts (dans un texte)
| Bouton | Effet |
| --- | --- |
| Puces à cocher | la ligne devient une puce ; cochée, elle est barrée. Possible aussi dans une fenêtre déroulante. **Appui d'1 s sur la puce** : barrée ou non, supprimée ou non, taille, couleur (puce et texte) ; pour toute la liste : **1, 2 ou 3 colonnes** et **ligne trop longue** (passer à la ligne, par défaut · dérouler ▾ · survol, ou appui sur écran tactile) |
| Listing | « Ajouter un ou plusieurs éléments » : une ligne = une puce |
| Lien web | sur le texte sélectionné ; peut reprendre un lien des Adresses web, ou l'y enregistrer |
| Vocal | enregistrement nommé (« vocal » par défaut) ; peut reprendre un mémo vocal, ou l'y enregistrer |
| Fenêtre déroulante | une ligne quand elle est rétractée. **Appui d'1 s** (sur la fenêtre rétractée, ou sur son bord gauche) : couleur, état à l'ouverture, raccourci #, copie en note |
| Raccourcis | insère un `#thème` existant ou nouveau |

**Couleurs** : colorer un texte colore aussi sa puce (à cocher, « • » ou numéro). **Listes numérotées** : appui d'1 s sur un numéro → numéro de départ.

## Coffres-forts
Mémos → **Coffres-forts** (aussi dans la Bibliothèque). Deux parties :

**1. Mes mots de passe** — vos mots de passe personnels (comptes, sites), protégés d'office par leur propre mot de passe et un indice.
- Chaque entrée : intitulé, site web, identifiant (facultatif), mot de passe (générateur 🎲), indice, note, catégorie.
- **Catégories** : dossiers et sous-dossiers libres ; renommer, déplacer, supprimer (le contenu remonte d'un niveau).
- Ajout rapide : ＋ Créer → « Mot de passe personnel ».
- Mot de passe redemandé à chaque ouverture (désactivable) ; verrouillage en quittant la rubrique.
- **Double vérification** (titre → 🛡️) : **Face ID / Touch ID** et / ou **lien par mail** (au choix, ou les deux), redemandée à chaque ouverture, une fois par 24 h ou par semaine ; **code de secours** remis à l'activation. C'est une vérification faite par l'appli : le contenu reste chiffré avec le mot de passe.
- Tout est chiffré, noms des dossiers compris. Les anciennes fiches de mots de passe peuvent y être reprises (bandeau en haut).

**2. Documents de l'appli protégés** — titre d'un document → **Protéger par mot de passe** :
- **mot de passe propre au document**, avec son indice, ou **coffre-fort** (son mot de passe ouvre tous ses documents).
- « ＋ Coffre-fort » ; ⋯ pour renommer un coffre, changer son indice ou son mot de passe, le supprimer s'il est vide. Un cadenas 🔒 repère les documents protégés partout dans l'appli.
- Titre d'un document protégé → **Protection** : changer son mot de passe, le ranger dans un coffre (ou l'en sortir), retirer la protection.
- Le contenu est chiffré, le nom reste visible. Un mot de passe est **saisi une fois sur l'appareil** (réglable : Préférences → Verrouillage automatique). Option par document : « demander à chaque ouverture ».
- La ligne « Mot de passe d'accès à Mes mots de passe » permet d'en voir l'indice et de le changer.
- Sur l'appareil les sons ne sont pas chiffrés ; **hors de l'appareil** (export, synchro) ceux des documents protégés le sont.

## Ranger dans des classeurs
- **Créer un classeur** : onglet Classeurs, ou ＋ Créer.
- **Créer dans un classeur** : depuis sa page, ce qui est créé y est rangé. Ailleurs, la fenêtre de création propose les classeurs.
- **Ranger une note existante** : sur sa page, « Affichage » → « Classer », bouton 📁 d'une ligne, « Choisir des notes » dans un classeur, ou plusieurs à la fois dans Mémos ou Liste (cocher puis « Classer »).
- **Sous-classeur** : depuis la page d'un classeur (« ＋ Sous-dossier »). Pour réorganiser : glisser-déposer, ou titre → **Déplacer**.
- Supprimer un classeur ne supprime aucune note ; ses sous-classeurs remontent d'un niveau.
- Un **document rangé dans un classeur coloré** en prend la couleur : sa ligne dans les listes et sa page. Un sous-classeur sans couleur prend celle de son parent ; avec plusieurs classeurs, c'est celui d'où l'on vient, sinon le premier coloré.
- **Couleur et icône** : bouton 🎨 de la page du classeur. 10 couleurs ou une couleur libre ; une icône proposée, un autre émoji, ou une image de l'appareil (réduite en vignette, synchronisée et exportée avec le classeur).

## Durée de conservation
Par défaut, tout est conservé. Pour chaque note : titre → **Conservation**.

| Choix | Effet |
| --- | --- |
| Sans limitation de durée | la note est conservée |
| Éphémère | supprimée dans 24 heures |
| Archivage donné | dans Notes jusqu'à la date choisie (incluse), puis **archivée** (Bibliothèque → Archives) ; pas supprimée |

Un document **éphémère** se repère partout : nom en rouge et sablier ⏳ clignotant. Il ne peut pas être favori (le sablier remplace l'étoile) ; « Éphémère 24h » (temps restant) s'affiche à droite du sablier, dans la barre du haut (le toucher pour changer la conservation).

Seules les notes éphémères sont supprimées. La suppression a lieu à l'ouverture de l'appli ou à son retour au premier plan (avec la synchro : après avoir reçu les nouveautés).
Une note supprimée à échéance est aussi retirée de Google Agenda à la synchronisation suivante.

## Données, et lien avec la 1.1.7
La 1.2 a son propre stockage sur l'appareil, son propre cache et sa propre synchro (`users/{uid}/data121` dans Firestore).
Elle ne lit ni ne modifie les données de la 1.1.7.

**Reprendre mes données** : dans la 1.1.7, Préférences → *Exporter tout (JSON)* ; dans la 1.2, Préférences → *Importer un fichier*.

- Repris : mémos, coffre, notes Améliorations. Les **check-listes, listes et versions archivées deviennent des mémos** (puces à cocher, blocs → fenêtres déroulantes) et les listes types des **mémos types** ; c'est aussi vrai des données et exports de la 1.2 (avant cette version).
- Non repris : journées, planning, « À faire », photos favorites.
- Les anciennes durées (1 semaine, 1 mois, 1 an, à la demande) deviennent « sans limitation » ; les notes éphémères le restent.
- Les sons des mémos vocaux ne sont pas dans les exports de la 1.1.7 : ils y restent.

## Sauvegarde (.json) et synchronisation : ce qui est transporté
| Contenu | Export complet | Export d'une sélection | Synchro |
| --- | --- | --- | --- |
| Documents (tous types, favoris, durée, date Agenda, classement) | oui | les choisis | oui |
| Mémos types | oui | non | oui |
| Classeurs (couleur, icône) | oui | ceux des choisis | oui |
| Coffres-forts, mots de passe propres (jamais le mot de passe), indices | oui | ceux des choisis | oui |
| Mes mots de passe (chiffrés) et leurs catégories | oui | non | oui |
| Sons (mémos vocaux, vocaux dans un texte) | oui | ceux des choisis | oui |
| Notes Améliorations | oui | celles des choisis | oui |
| Réglages Google Agenda (Gmail, agenda, identifiant, « titre seulement ») | oui | non | oui |
| Thème, verrouillage automatique | oui | non | non (propres à l'appareil) |
| Clés mémorisées, connexions Google et synchro, présentation des barres | non | non | non |

- Un son d'un document protégé ne quitte l'appareil que chiffré : si son mot de passe n'est pas saisi, il est signalé et partira (ou sera exporté) après ouverture.
- Synchro : un document de plus de 1 Mo ou un son de plus de 30 Mo est signalé et n'est pas envoyé. Les sons des documents supprimés restent sur le serveur.

## Pas encore repris (à revoir)
- Archivage automatique par niveaux, conservation des notes « À faire ».
- Le bouton « Tout effacer » des Préférences.

## Fichiers
| Fichier | Rôle |
| --- | --- |
| `index.html`, `styles.css`, `main.js` | page, styles, démarrage |
| `core.js` | modèle de données, nettoyage, fusion (sans écran) |
| `app.js` | socle : état, fenêtres, menu, navigation, barre du haut |
| `duree.js` | durée de conservation |
| `rich.js` | mise en forme, sélections multiples, lignes rétractables |
| `affichage.js` | onglet « Affichage », arborescence, modes icônes / liste |
| `glisser.js` | glisser-déposer des classeurs |
| `annuler.js`, `ajouts.js` | annuler / rétablir, éléments ajoutés dans un texte |
| `notes.js` | accueil, page Mémos, page d'une note |
| `memotypes.js` | mémos types |
| `classeurs.js` | classeurs |
| `fiches.js`, `coffre.js`, `voice.js` | anniversaires / web / mails / lieux, documents protégés et coffres-forts, mémos vocaux |
| `vault.js` | chiffrement |
| `mdp.js`, `mfa.js` | « Mes mots de passe », double vérification |
| `quickadd.js`, `library.js` | ＋ Créer, Bibliothèque et Accès rapide |
| `settings.js` | préférences, export / import JSON, PDF, mise à jour |
| `gcal.js` | Google Agenda |
| `calendrier.js`, `cal-core.js` | page Calendrier, calcul des périodes |
| `datees.js`, `periodes.js` | notes datées, Note calendrier, archives ; calcul de leurs périodes |
| `sync.js`, `sync-core.js`, `config.js` | synchronisation Firebase |
| `amelio.js`, `swipe.js`, `sw.js` | Améliorations, glissement entre rubriques, hors ligne |

## Lancer en local
Sur le Mac : double-clic sur **`Lancer AppliMémo.command`** (ouvre `http://localhost:8000`). Ne pas ouvrir `index.html` directement :
en `file://`, Google Agenda est refusé et le mode hors ligne ne fonctionne pas.

```sh
python3 -m http.server 8000     # puis http://localhost:8000
node tests/core.test.js         # données, conservation, fusion, reprise de la 1.1.7
node tests/vault.test.js        # chiffrement du coffre
node tests/sync.test.js         # fusion entre appareils
node tests/cal.test.js          # périodes et jours du calendrier
node tests/periodes.test.js     # notes datées : périodes et saisons
```

## Publier
Aucune étape de compilation. À chaque publication, modifier `CACHE` dans `sw.js` (`am121-v31` → `v32`…) ; si un fichier est ajouté, l'inscrire aussi dans `ASSETS`.

- **Vérification par mail** (gratuite, 5 mails par jour) : dans la console Firebase, Authentication → Méthode de connexion → E-mail / Mot de passe → activer « Lien envoyé par e-mail » ; puis Authentication → Paramètres → Domaines autorisés : l'adresse du site doit y figurer.
- **Google Agenda** : l'adresse du site doit figurer dans les « Origines JavaScript autorisées » du client Google (affichée dans les Préférences).
- **Synchronisation** : mêmes projet Firebase, compte et règles (`firestore.rules`) que la 1.1.7.
