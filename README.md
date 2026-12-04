# AppliMémo 1.2.1

Mes mémos, check-listes et listes. PWA installable, utilisable hors ligne.
Version repartie d'une base épurée : les éléments de la 1.1.7 y sont repris un par un.

## Écrans
- **Barre du bas** : Menu · Classeurs · Mémos · Bibliothèque / Accès rapide · ＋ Créer.
- **Menu** : Classeurs · Mémos · Bibliothèque · Accès rapide · Préférences · ＋ Créer · Améliorations.
- **Classeurs** : tes dossiers, qui peuvent en contenir d'autres. Une note peut en avoir plusieurs ; sans classeur, elle est « non classée ».
- **Onglet Mémos** : Mémos, Liste, mots de passe, écritures, anniversaires, adresses web, adresses mail, lieux, mémos vocaux.
- **Mémos** : « Nouveau Mémo », recherche, mémos existants. **Liste** : check-listes et listes (durables ou éphémères), listes types, recherche, listes existantes.
- Ces deux pages peuvent n'**afficher qu'un classeur** (ses sous-classeurs compris) ou les non classés ; ce qu'on crée alors y est proposé.
- **Bibliothèque** (page 1/2) : classeurs et leur contenu, mémos par type, recherche, `#thèmes`, sélection pour export. **Accès rapide** (page 2/2) : favoris, récents, liste complète filtrable.
- Les boutons d'une page (conservation, Google Agenda, PDF…) s'ouvrent en **touchant le titre**.
- **Mise en forme** : bande sous la barre du haut dès qu'il y a un texte à remplir ; 2 lignes rétractables en glissant leur poignée.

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
La 1.2.1 a son propre stockage sur l'appareil, son propre cache et sa propre synchro (`users/{uid}/data121` dans Firestore).
Elle ne lit ni ne modifie les données de la 1.1.7.

**Reprendre mes données** : dans la 1.1.7, Préférences → *Exporter tout (JSON)* ; dans la 1.2.1, Préférences → *Importer un fichier*.

- Repris : mémos, check-listes, listes, listes types, versions de check-listes, coffre, notes Améliorations.
- Non repris : journées, planning, « À faire », photos favorites.
- Les anciennes durées (1 semaine, 1 mois, 1 an, à la demande) deviennent « sans limitation » ; les notes éphémères le restent.
- Les sons des mémos vocaux ne sont pas dans les exports : ils restent dans la 1.1.7.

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
| `rich.js` | mise en forme |
| `notes.js` | accueil, pages Mémos et Liste, page d'une note |
| `checklist.js`, `liste.js`, `lists.js` | check-liste, liste, listes types et versions |
| `classeurs.js` | classeurs |
| `fiches.js`, `coffre.js`, `voice.js` | anniversaires / web / mails / lieux, mots de passe, mémos vocaux |
| `vault.js` | chiffrement du coffre |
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
Aucune étape de compilation. À chaque publication, modifier `CACHE` dans `sw.js` (`am121-v5` → `v6`…) ; si un fichier est ajouté, l'inscrire aussi dans `ASSETS`.

- **Google Agenda** : l'adresse du site doit figurer dans les « Origines JavaScript autorisées » du client Google (affichée dans les Préférences).
- **Synchronisation** : mêmes projet Firebase, compte et règles (`firestore.rules`) que la 1.1.7.
