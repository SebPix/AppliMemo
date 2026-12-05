# AppliMémo 1.2.2

Mes mémos, check-listes et listes. PWA installable, utilisable hors ligne.
Version repartie d'une base épurée : les éléments de la 1.1.7 y sont repris un par un.

## Écrans
- **Barre du bas** : Menu · Classeurs · Mémos · Bibliothèque / Accès rapide · ＋ Créer.
- **Menu** : Classeurs · Mémos · Bibliothèque · Accès rapide · Préférences · ＋ Créer · Améliorations.
- **Classeurs** : tes dossiers, qui peuvent en contenir d'autres. Une note peut en avoir plusieurs ; sans classeur, elle est « non classée ».
- **Onglet Mémos** : Mémos, Liste, Coffres-forts, écritures, anniversaires, adresses web, adresses mail, lieux, mémos vocaux.
- **Mémos** : « Nouveau Mémo », recherche, mémos existants. **Liste** : check-listes et listes (durables ou éphémères), listes types, recherche, listes existantes.
- Ces deux pages peuvent n'**afficher qu'un classeur** (ses sous-classeurs compris) ou les non classés ; ce qu'on crée alors y est proposé.
- **Bibliothèque** (page 1/2) : classeurs et leur contenu, mémos par type, recherche, `#thèmes`, sélection pour export. **Accès rapide** (page 2/2) : favoris, récents, liste complète filtrable.
- Les boutons d'une page (conservation, Google Agenda, PDF…) s'ouvrent en **touchant le titre** ; pour renommer : le nom ✏️ en haut de cette fenêtre.
- **Bande sous la barre du haut** : « Mise en forme » et « Ajouts » (dès qu'il y a un texte à remplir) puis **annuler / rétablir** ↶ ↷ (notes et listes types). Chaque onglet : toucher pour déployer ou rétracter ses 2 lignes ; glisser une poignée pour n'en garder qu'une.

## Ajouts (dans un texte)
| Bouton | Effet |
| --- | --- |
| Puces à cocher | la ligne devient une puce ; cochée, elle est barrée. **Appui d'1 s sur la puce** : barrée ou non, supprimée ou non, taille, couleur |
| Listing | « Ajouter un ou plusieurs éléments » : une ligne = une puce |
| Lien web | sur le texte sélectionné ; peut reprendre un lien des Adresses web, ou l'y enregistrer |
| Vocal | enregistrement nommé (« vocal » par défaut) ; peut reprendre un mémo vocal, ou l'y enregistrer |
| Fenêtre déroulante | une ligne quand elle est rétractée. **Appui d'1 s** (sur la fenêtre rétractée, ou sur son bord gauche) : couleur, état à l'ouverture, raccourci #, copie en note |
| Raccourcis | insère un `#thème` existant ou nouveau |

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
- **Ranger une note existante** : en haut de la note (« Non classée · Classer »), bouton 📁 d'une ligne, « Choisir des notes » dans un classeur, ou plusieurs à la fois dans Mémos ou Liste (cocher puis « Classer »).
- **Sous-classeur** : depuis la page d'un classeur (« Nouveau sous-classeur »). Pour réorganiser : titre → **Déplacer**.
- Supprimer un classeur ne supprime aucune note ; ses sous-classeurs remontent d'un niveau.
- **Couleur et icône** : bouton 🎨 de la page du classeur. 10 couleurs ou une couleur libre ; une icône proposée, un autre émoji, ou une image de l'appareil (réduite en vignette, synchronisée et exportée avec le classeur).

## Durée de conservation
Par défaut, tout est conservé. Pour chaque note : titre → **Conservation**.

| Choix | Effet |
| --- | --- |
| Sans limitation de durée | la note est conservée |
| Éphémère | supprimée dans 24 heures |
| Archivage donné | conservée jusqu'à la date choisie (incluse), puis supprimée |

La suppression a lieu à l'ouverture de l'appli ou à son retour au premier plan (avec la synchro : après avoir reçu les nouveautés).
Une note supprimée à échéance est aussi retirée de Google Agenda à la synchronisation suivante.

## Données, et lien avec la 1.1.7
La 1.2 a son propre stockage sur l'appareil, son propre cache et sa propre synchro (`users/{uid}/data121` dans Firestore).
Elle ne lit ni ne modifie les données de la 1.1.7.

**Reprendre mes données** : dans la 1.1.7, Préférences → *Exporter tout (JSON)* ; dans la 1.2, Préférences → *Importer un fichier*.

- Repris : mémos, check-listes, listes, listes types, versions de check-listes, coffre, notes Améliorations.
- Non repris : journées, planning, « À faire », photos favorites.
- Les anciennes durées (1 semaine, 1 mois, 1 an, à la demande) deviennent « sans limitation » ; les notes éphémères le restent.
- Les sons des mémos vocaux ne sont pas dans les exports de la 1.1.7 : ils y restent.

## Sauvegarde (.json) et synchronisation : ce qui est transporté
| Contenu | Export complet | Export d'une sélection | Synchro |
| --- | --- | --- | --- |
| Documents (tous types, favoris, durée, date Agenda, classement) | oui | les choisis | oui |
| Listes types | oui | non | oui |
| Versions archivées de check-listes | oui | celles des choisies | oui |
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
| `rich.js` | mise en forme, lignes rétractables |
| `annuler.js`, `ajouts.js` | annuler / rétablir, éléments ajoutés dans un texte |
| `notes.js` | accueil, pages Mémos et Liste, page d'une note |
| `checklist.js`, `liste.js`, `lists.js` | check-liste, liste, listes types et versions |
| `classeurs.js` | classeurs |
| `fiches.js`, `coffre.js`, `voice.js` | anniversaires / web / mails / lieux, documents protégés et coffres-forts, mémos vocaux |
| `vault.js` | chiffrement |
| `mdp.js`, `mfa.js` | « Mes mots de passe », double vérification |
| `quickadd.js`, `library.js` | ＋ Créer, Bibliothèque et Accès rapide |
| `settings.js` | préférences, export / import JSON, PDF, mise à jour |
| `gcal.js` | Google Agenda |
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
```

## Publier
Aucune étape de compilation. À chaque publication, modifier `CACHE` dans `sw.js` (`am121-v13` → `v14`…) ; si un fichier est ajouté, l'inscrire aussi dans `ASSETS`.

- **Vérification par mail** (gratuite, 5 mails par jour) : dans la console Firebase, Authentication → Méthode de connexion → E-mail / Mot de passe → activer « Lien envoyé par e-mail » ; puis Authentication → Paramètres → Domaines autorisés : l'adresse du site doit y figurer.
- **Google Agenda** : l'adresse du site doit figurer dans les « Origines JavaScript autorisées » du client Google (affichée dans les Préférences).
- **Synchronisation** : mêmes projet Firebase, compte et règles (`firestore.rules`) que la 1.1.7.
