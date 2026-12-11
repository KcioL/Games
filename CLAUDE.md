# jeux-vol : instructions pour Claude

Site de jeux entre amis en français (dépôt `KcioL/Games`, GitHub Pages, clé de suivi `jeux`).
HTML + CSS + modules JavaScript (ES modules), **sans bundler ni build** : ce qui est dans le dépôt est servi tel quel.
Parties en ligne : Firebase Realtime Database `games-12f19` (europe-west1, voir `firebase.js`).

Le propriétaire a aussi un **tableau de bord de statistiques** (dépôt `KcioL/stats-sites`) qui lit les chiffres de
tous ses sites. En session cloud, `.claude/hooks/session-start.sh` le clone tout seul dans `../kciol/stats-sites`
(accès en lecture seule : pour y pousser, il faut l'attacher avec l'accès en écriture).

## Règles de travail (à respecter à chaque modification)

- Répondre **en français**, simplement, sans jargon inutile.
- **Augmenter `VERSION` dans `sw.js`** à chaque modification (`'jeux-vol-vNNN'`), sinon les téléphones gardent l'ancienne version en cache. Tout nouveau fichier du site doit aussi être ajouté à la liste de précache de `sw.js`.
- Le propriétaire modifie lui-même certains fichiers : **ne jamais écraser ni supprimer** sans qu'il le demande :
  - `commun/perso.js`
  - `suivi.js` (suivi des visites et résultats vers son tableau de bord)
  - `culture/questions.txt` (on peut le compléter quand il le demande, par exemple ajouter des variantes de réponses, sans toucher au reste)
  - `undercover/paires.txt`, `petitbac/categories.txt`, `pedantix/articles.txt`
- Il modifie souvent ses sites de son côté (interface web de GitHub, « Upload files ») : **toujours partir de la dernière version** du dépôt, ne jamais écraser ses changements.
- Ne pas ajouter, renommer ni supprimer d'images (cartes, photos de `culture/images/`, etc.).
- Ne pas renommer le Skull King (dossier `cranes/`).
- Kassen (`kassen/`) : aucun nom ni image de The Witcher.
- Pas de reprise d'une partie d'un appareil à l'autre via le pseudo.
- Ne pas faire de commit ni de push sans que le propriétaire le demande.
- Quand il le demande : commit et push **directement sur `main`** (pas de branche ni de pull request, choix du propriétaire le 11/12/2026). `main` est publié tout de suite par GitHub Pages.
- Toujours dire **quel fichier va dans quel dépôt** (Games ou stats-sites) : il s'est déjà trompé de dépôt.
- Tester avant de livrer (voir « Tester ») et expliquer brièvement ce qui a changé.

## Ajouter un jeu : liste à suivre

1. Dossier du jeu, entrée dans l'accueil (`index.html`), fichiers dans le précache de `sw.js`, `VERSION` augmentée.
2. Comptage des parties : par `initSalon` (automatique, au premier coup joué) ou `compterPartie` pour un jeu solo ; vérifier que les pseudos arrivent (`noms`).
   Si le jeu a des manches : l'ajouter dans `MANCHES` (et `FINS_DE_PARTIE` si besoin) de `commun/salon.js`.
3. **Jeu en ligne** : ajouter son bloc dans `database.rules.json` (copie des règles Firebase) et donner au propriétaire **le fichier de règles complet** à coller.
4. **Tableau de bord** (`../kciol/stats-sites/config.js`, site `jeux`) : ajouter le jeu dans `pages` (clé = nom du dossier, nom affiché),
   et selon le cas dans `manches`, `mains` (jeux en « mains » comme Poker, Blackjack) ou `scores` (quiz affichés en score).
5. Tester avec `outils-de-test/`.

## Structure

- `index.html`, `menu.css`, `menu.js` : l'accueil (sections : cartes, plateau, ambiance, mots, culture générale).
- Un dossier par jeu (`bataille`, `blackjack`, `cemantix`, `chevaux`, `cluedo`, `cranes`, `culture`, `demineur`, `kassen`, `loupgarou`, `mastermind`, `pays`, `pedantix`, `petitbac`, `poker`, `president`, `puissance4`, `skyjo`, `sutom`, `tokyo`, `undercover`, `uno`, `yams`). En général : `index.html`, `<jeu>.js` (affichage), `regles.js` (règles sans affichage, testables avec Node), `<jeu>.css`.
- `commun/` :
  - `salon.js` : salons en ligne / sur un seul téléphone. `initSalon({ jeu, etatInitial, demarrer, afficher, quiDoitJouer, secret, pseudoObligatoire })`. Chemin Firebase `${jeu}/${code}` (code de 4 lettres). `salon.agir(fn)` = transaction (fn peut être rejouée : pas d'effet de bord dedans). `salon.estLocal()`. La partie en cours est retenue dans `localStorage['jeux-vol:salon:<jeu>']`.
    IDs HTML attendus : `lobby`, `attente`, `jeu`, `pseudo`, `nb-joueurs`, `code-salon`, `btn-creer`, `btn-rejoindre`, `btn-reprendre`, `info-salon`, `code-affiche`, `code-grand`, `liste-places`, `btn-quitter`, onglets `.onglets`, `local-nb`, `local-noms`, `btn-local`, `volet-local`, `regles`, `btn-regles`.
    Comptage : `compterPartie(jeu, mode, manche = 0, joueurs = '', noms = [])` renvoie la référence du journal ; la partie est comptée **au premier coup joué**.
    `MANCHES` = champ de l'état qui numérote les manches (`president/cranes/kassen/petitbac/puissance4/blackjack: 'manche'`, `skyjo: 'round'`, `poker: 'mainNo'`, `demineur/culture/pays: 'partie'`).
    `FINS_DE_PARTIE` = statuts qui terminent une partie ; `demineur`, `puissance4`, `culture`, `pays` → `[]` : « Rejouer » = nouvelle manche de la même partie.
    `compoJoueurs(s)` (ex. `'3+1'`), `nomsJoueurs(s)` (« (bot) » pour les bots), `suivreManches`, `noterDuree` / `partieFinie`.
  - `pseudo.js` : `pseudo()`, `pseudoValide`, `demanderPseudo`, `assurerPseudo`, `boutonPseudo`. Pseudo obligatoire pour Sutom, Pédantix, Cémantix, Culture G, Pays.
  - `dernier.js` : le 💩 du dernier (`noterDefaites`, `badgeDefaites`, `surveillerDefaites` → écran « LOOSER » avec `commun/looser.gif`).
  - `decompte.js` : compte à rebours 3, 2, 1 avant les parties avec chrono (`decompte(cle)` renvoie l'heure de fin, `enDecompte()`).
  - `local-db.js`, `cartes.js`, `relais.js`, `nettoyage.js`, `mots/` (familles de mots pour Pédantix).
- Jeux solo qui comptent eux-mêmes : Pédantix/Cémantix `compterPartie(jeu, 'telephone', 0, '1', [pseudo()])` ; Pays solo (`pays/pays.js`, variable `suiviSolo`). UNO (`uno/script.js`) compte avec `suivi.action(..., { j, noms })`.
- Clés `localStorage` : toujours préfixées `jeux-vol:` et **jamais** `jeux-vol:<nom d'un jeu du salon>` seul (collision avec l'ancienne clé de session).

## Suivi (`suivi.js`) et résultats vers le tableau de bord

Balise : `<script src="suivi.js" data-site="jeux" data-base="https://…firebasedatabase.app" defer></script>`. La version de
référence de `suivi.js` est celle de `stats-sites` (les deux doivent rester identiques).
Écritures REST (`PATCH` multi-chemins, `{".sv":{"increment":1}}`) sous `stats/jeux/…` ; filtre anti-robots (user-agent, `navigator.webdriver`).

API `window.suivi` :
- `action(nom, page, details)` → référence de journal ; les parties sont des actions `parties-telephone` / `parties-en-ligne`.
- `manches(ref, n, joueurs)`, `partie(ref, { d: secondes, x: true })`.
- `resultat(page, { n, e, s, g, m, k, i })` : `n` pseudo, `g` ∈ `trouve | rate | abandon`, `e` essais ou bonnes réponses,
  `i` indices/erreurs, `s` secondes, `k` numéro du défi du jour, `m` = mode : **2 à 10 lettres minuscules, sans tiret**, sinon le résultat est refusé.

## Règles Firebase (`database.rules.json`)

`database.rules.json` est la copie des règles publiées dans la console Firebase de `games-12f19`. Elles ne se publient pas
seules : le propriétaire colle **le fichier complet** dans Firebase (Realtime Database → Règles → Publier).
Quand on change les règles : partir de ce fichier, le mettre à jour, et lui donner le fichier complet.
S'il dit avoir modifié les règles de son côté, lui demander la dernière version avant d'y toucher.

- Chaque jeu en ligne a un bloc qui liste ses statuts autorisés, par exemple `newData.child('status').val().matches(/^(waiting|jeu|fin)$/)`.
  **Ajouter un jeu en ligne ou un nouveau statut = mettre à jour ce fichier.**
- Le bloc `stats` doit couvrir tout ce que `suivi.js` écrit. Il sert aussi au Portfolio (même base).
- **Référence pour le bloc `stats` : celui de `database.rules.json`** (c'est celui appliqué à la base, confirmé par le propriétaire le 10/12/2026). `stats-sites/regles.json` en est une variante différente (plus stricte sur le format des joueurs, la durée, le direct ; journal jusqu'à 40 caractères) : ne pas la recopier dans les règles du site de jeux.

## Notes par jeu

- **Culture G** (`culture/`) :
  - Format de `questions.txt` : `question | réponse / variante / … | image.webp`. `[Catégorie]` pour commencer une catégorie. `| ?` à la fin = question qui attend son image (non tirée).
  - Les réponses sont reconnues par `regles.js` → `ressemble()` / `reconnue()`. Accents, majuscules et articles ignorés, fautes tolérées selon la longueur des mots, au moins 60 % des mots de la réponse. Question sur une personne (liste `SUR_QUELQUUN`) : le prénom ou le nom seul suffit. Sigles reconnus par leurs initiales.
  - Bonne réponse refusée : le plus souvent, ajouter une variante dans `questions.txt`, puis vérifier avec Node (`reconnue`).
  - Tirage (`tirerQuestions`) : d'abord les questions jamais vues, puis les moins récemment vues, catégorie par catégorie. Mémoire dans `localStorage['jeux-vol:culture'].vues`.
  - `editeur.html` : outil d'ajout de questions par glisser-déposer (compression webp, export zip).
- **Explorateur de pays** (`pays/`) : `questions.js` (données, carte, questions) partagé entre `pays.js` (seul) et `amis.js` (entre amis) ; `ligne.js` : règles du jeu en ligne ; données `donnees.json`, carte `carte.json`.
- **Pédantix**, **Cémantix**, **Sutom** : jeux de mots du jour.

## Problèmes déjà réglés (ne pas les réintroduire)

- Démineur : « Rejouer » comptait plusieurs parties → comptage au premier coup, nouvelles grilles = manches.
- Pédantix « Cannot read properties of null (addEventListener) » → garde sur `btn-indice`.
- Pseudos des joueurs perdus en repartant d'une ancienne version → vérifier `nomsJoueurs` / `noms` dans `salon.js`, `pedantix.js`, `cemantix.js`, `pays.js`, `uno/script.js`.

## Tester

- Serveur local : `python3 -m http.server 8765` à la racine, puis `http://localhost:8765/<jeu>/`.
- Les `regles.js` s'importent dans Node pour tester la logique.
- `outils-de-test/` (Playwright, déjà installé dans les sessions cloud) : `node outils-de-test/test-pays.js`, etc.
  - `faux-firebase.js` remplace la Realtime Database et applique `database.rules.json` (`simulateur-regles.js`) : `fb.base.donnees`, `fb.refus`.
  - `chemins.js` : le site, les règles et le tableau de bord (`../kciol/stats-sites`, ou variable `STATS_SITES`).
  - Tests : `test-noms.js` (pseudos dans le journal + tableau de bord), `test-pays.js`, `test-pays-amis.js`, `test-quiz.js`, `test-rejouer.js` (long, plusieurs minutes), `quiz.js` (tableau de bord en mode démo, captures dans `outils-de-test/captures/`).
  - Pièges : user-agent réaliste et `navigator.webdriver = false` (sinon le filtre anti-robots bloque tout) ; faux domaine `site.test` ; `commun/perso.js` et `culture/questions.txt` factices servis par des routes ; `page.clock` pour les minuteurs.
  - Dans le cloud, `www.gstatic.com` (SDK Firebase) et `flagcdn.com` (drapeaux) sont bloqués : sans conséquence pour ces tests.
- Le mode en ligne ne peut pas être testé avec le vrai Firebase. Tester le mode « sur ce téléphone » et le dire au propriétaire.
- Tableau de bord : `index.html?demo` affiche des données inventées.
