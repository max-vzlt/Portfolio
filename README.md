# Portfolio — Maxime Verzeletti

Portfolio bilingue (FR / EN) avec back-office intégré, construit avec **Nuxt 4 (Vue 3)**.

- Direction artistique **bleu & blanc uniquement** (`#0037FF`, `#090BD0`, `#C9C7FF`, `#F4F3FF`), typographies Oswald (titres condensés), Mona Sans (texte) et Geist Mono (labels).
- Mise en page sur une **grille de 3 colonnes**, défilement fluide (Lenis), parallaxe sur les images, apparitions au scroll.
- Images rendues en **pixels ronds bleu & blanc** (trame générée dans le navigateur), en **bichromie**, ou telles quelles (tes rendus Blender), avec une **texture papier** (sur les images uniquement). Sur une trace, le survol d'une image révèle ses couleurs d'origine dans un cercle qui part du curseur.
- Transition entre les pages par un rideau bleu, puis animation d'entrée (titres mot par mot, couverture qui se dévoile). Barre de défilement personnalisée.
- Responsive : sur tablette et téléphone, l'en-tête passe en icônes et la grille passe de 3 à 2 puis 1 colonne.
- **Thème sombre** : suit le réglage du navigateur, et un bouton discret dans l'en-tête (et le pied de page) permet de basculer. Le choix est mémorisé (cookie `mv_theme`) et le serveur affiche directement le bon thème. Le changement s'ouvre en cercle de pixels ronds depuis le bouton. Le back-office reste clair.
- **Langue automatique** : à la première visite, français pour les visiteurs francophones, anglais pour les autres (d'après la langue du navigateur). Le choix fait avec le bouton FR | EN est mémorisé. Les robots ne sont jamais redirigés.

## Démarrer en local

Prérequis : Node.js 20.12 ou plus récent.

```bash
npm install
```

```bash
npm run dev
```

- Site : http://localhost:3000 (anglais : http://localhost:3000/en)
- Back-office : http://localhost:3000/admin. En développement, le mot de passe par défaut est `admin`.

Au premier démarrage, le contenu de départ (`seed/` : les 4 traces de l'ancien site, avec leurs images, vidéos et le CV) est copié dans `data/`.

**Compression des vidéos** : si [ffmpeg](https://ffmpeg.org) est installé (Windows : `winget install Gyan.FFmpeg`, macOS : `brew install ffmpeg`, Linux : `apt install ffmpeg`), chaque vidéo envoyée est compressée en arrière-plan (H.264, 1600 px max, environ 5 fois plus légère) avec une image d'aperçu et ses dimensions ; l'original est conservé. Les vidéos déjà présentes sont traitées au démarrage. Sans ffmpeg, elles sont servies telles quelles.

## CV

Le CV est dans `cv/cv.html` (couleurs et typographies du site, une colonne, pensé pour les filtres ATS). Pour le regénérer en PDF après une modification :

```bash
npm run cv
```

Sortie dans `cv/dist/` : `CV-Maxime-Verzeletti-web.pdf` (sans numéro de téléphone, pour le site). Avec `CV_PHONE="06 …" npm run cv`, la version complète `CV-Maxime-Verzeletti.pdf` est aussi créée. Le numéro n'est jamais enregistré dans git. Pour le mettre sur le site : `/admin` → Réglages → CV.

## Tests

```bash
npm test
```

Construit le site puis lance les tests de bout en bout (Playwright) : accueil, thème, langue, visionneuse (clavier et glisser au doigt), référencement, images de partage, et back-office (connexion, blocs de la trace Unity, insertion de blocs, annuler / rétablir, aperçu en direct, brouillon retrouvé, enregistrement). Ils tournent sur une copie temporaire du contenu de départ : `data/` n'est jamais modifié. `npm run test:e2e` relance les tests sans reconstruire. Sur GitHub, ils tournent automatiquement à chaque `git push` (onglet **Actions**).

## Le back-office (`/admin`)

| Page | Ce que tu peux faire |
| --- | --- |
| **Traces** | Créer une trace, la masquer ou l'afficher, la dupliquer, la supprimer, changer l'ordre par glisser-déposer. **Classement des meilleurs projets** : ☆ met une trace en avant, le panneau « Classement » se réordonne par glisser-déposer ; ces traces passent en premier sur le site avec un badge « Top » et un filtre « Sélection ». **Création express** : dépose des images, une trace est créée avec la 1re en couverture et les autres en blocs. |
| **Éditeur de trace** | Grille de 3 colonnes : ajoute des blocs (titre, texte, image, vidéo, lien, citation, séparateur) avec la barre d'ajout (qui reste à l'écran), le **« + » dans la barre d'un bloc** (insère juste après lui, fichiers compris) ou la **dernière case** de la grille ; glisse des fichiers **entre deux blocs** pour les placer à cet endroit (un trait bleu montre où). **Annuler / rétablir** : `Ctrl / Cmd + Z`, `Ctrl / Cmd + Maj + Z`. **Aperçu en direct** : l'onglet ouvert par « Aperçu » suit les modifications, même non enregistrées. Les modifications non enregistrées sont aussi gardées dans le navigateur et **proposées au retour** (onglet fermé, plantage). **Déplace** les blocs avec la poignée ⠿, règle leur **taille** (largeur 1 à 3 colonnes, hauteur 1 à 4 lignes) avec les boutons ou en tirant le coin ↘, **masque** un bloc, glisse des images ou vidéos depuis ton ordinateur directement dans la grille. Catégories, couverture, résumé, taille de la carte sur l'accueil, année, outils, lien externe. `Ctrl / Cmd + S` pour enregistrer. |
| **Accueil** | Toutes les sections de la page d'accueil au même endroit : haut de page (titre, introduction, image), Réalisations, Qui suis-je, **Ma méthode avec l'IA** (étapes : ce que je fais, ce que fait l'IA, outils), **Ce que je peux faire** (savoir-faire orientés résultats), Compétences (masquée par défaut), Contact et réseaux. Réordonne les sections par glisser-déposer, masque-les, modifie leurs textes. Un **aperçu en direct** (ordinateur, tablette, mobile) montre les changements avant l'enregistrement. L'en-tête du site suit l'ordre et la visibilité des sections. |
| **Catégories** | Ce sont les filtres proposés aux visiteurs (ex. Développement web, Photographie, Création visuelle). Renommer, réordonner, supprimer. Une catégorie sans trace visible n'apparaît pas sur le site. |
| **Médiathèque** | Import par glisser-déposer ou depuis l'ordinateur, texte alternatif FR/EN, suppression (avec la liste des endroits où le média est utilisé). Les images sont converties automatiquement en versions webp optimisées. |
| **Réglages** | Nom, métier, CV (PDF) et description pour Google. |

**Rendu des images** (pour chaque image) :
- **Original** : l'image telle quelle. À utiliser pour tes rendus Blender déjà en bleu et blanc.
- **Bichromie** : n'importe quelle image convertie en bleu et blanc.
- **Pixels ronds** : trame de pixels ronds bleu et blanc générée par le site.

Les textes acceptent une mise en forme simple : `**gras**`, `*italique*`, `[lien](https://…)`, une ligne vide pour un nouveau paragraphe, `- ` pour une liste.

## Traduction automatique

Chaque champ a un onglet FR / EN. Le bouton **Traduire en anglais** remplit tous les champs anglais vides d'une trace ou des réglages, et un petit bouton par champ traduit depuis l'autre langue. Le gras et les liens sont conservés.

Le fournisseur se règle dans `.env` (copie `.env.example`) :

1. **DeepL** (recommandé, 500 000 caractères par mois gratuits) : `NUXT_DEEPL_API_KEY=…`
2. **LibreTranslate** (auto-hébergeable) : `NUXT_LIBRETRANSLATE_URL=…`
3. Sans configuration, **MyMemory** (gratuit, quota journalier limité) est utilisé. `NUXT_MYMEMORY_EMAIL` augmente le quota.

## Lisible par les IA et les moteurs de recherche

Sans rien changer au design, le site expose des versions « machine » de son contenu, générées depuis le back-office et donc toujours à jour :

| Adresse | Contenu |
| --- | --- |
| `/llms.txt`, `/en/llms.txt` | Résumé en Markdown : qui tu es, la liste des traces avec leurs liens, ta méthode IA, tes savoir-faire, le contact. |
| `/llms-full.txt`, `/en/llms-full.txt` | Tout le contenu du site en un seul fichier, avec le texte complet de chaque trace. |
| `/index.md`, `/work/<trace>.md` (et `/en/…`) | Chaque page en Markdown, signalée dans le `<head>` par `<link rel="alternate" type="text/markdown">`. |
| JSON-LD dans chaque page | Données schema.org : `Person` (nom, métier, email, réseaux, savoir-faire), `WebSite`, `CreativeWork` pour chaque trace, fil d'Ariane. |
| Profil public | Réglages → « Profil public » : prénom, nom, ville, école, formation, disponibilité, domaines d'expertise. Alimente les données `Person` / `ProfilePage` et la fiche « Profil en bref » de `llms.txt`. |
| SEO | Titres et descriptions par page, Open Graph de type profil / article, `robots` (grands aperçus d'images), nom dans le titre principal (invisible), sitemap avec langues, dates et images. |
| IndexNow | Quand une trace ou l'accueil change, Bing (qui alimente aussi la recherche de ChatGPT et Copilot), Yandex et Seznam sont prévenus automatiquement. Actif en production avec `NUXT_PUBLIC_SITE_URL` en `https://`. |
| Images de partage | `/og/<trace>.png` et `/og/home.png` (`?lang=en`) : carte 1200 × 630 aux couleurs du site (titre, catégories, couverture en pixels ronds), utilisée par LinkedIn, Discord, X… Générée à la demande et gardée en cache dans `data/cache/og/`. |
| `/robots.txt` | Autorise les moteurs, les assistants IA (ChatGPT Search, Claude, Perplexity…) et les robots d'entraînement. `NUXT_AI_TRAINING=false` bloque uniquement les robots d'entraînement (GPTBot, ClaudeBot, CCBot…). |

Pense à remplir le texte alternatif des images dans la Médiathèque : c'est ce qui décrit une image aux outils qui ne la voient pas.

## Connecteur Claude (MCP)

Le site expose un serveur MCP à l'adresse `/mcp/<jeton>`. Ajouté comme connecteur personnalisé dans Claude (**Paramètres → Connecteurs**), il permet de créer ou de modifier une trace depuis n'importe quelle conversation, avec une mise en page automatique sur la grille de 3 colonnes. Les images passées par URL publique sont importées dans la médiathèque.

- Activation et adresse : back-office → **Réglages → Connecteur Claude**. Le jeton peut aussi être fixé avec `NUXT_MCP_TOKEN`.
- Outils : `portfolio_overview`, `get_trace`, `create_trace`, `update_trace`, `upload_media`.
- Les traces créées arrivent masquées (brouillon) : relis-les dans le back-office avant de publier.
- Le site doit être en ligne en https : Claude ne peut pas joindre `localhost`.

## Les données

Tout le contenu se trouve dans `data/`, qui n'est pas versionné dans git :

- `data/db.json` : traces, catégories, réglages, liste des médias.
- `data/uploads/<id>/` : fichiers originaux, versions redimensionnées, vidéos compressées et leurs images d'aperçu.
- `data/cache/` : images de partage générées (peut être supprimé, elles se recréent).

Pour sauvegarder ou déplacer le contenu (par exemple de ton PC vers ton serveur), copie le dossier `data/`. Pour repartir du contenu de départ, supprime `data/` et relance.

`npm run import:legacy` reconstruit `seed/` depuis l'ancien site mverzeletti.com.

## Mise en production sur ton serveur

**Déploiement automatique (recommandé)** : le workflow `.github/workflows/ci.yml` lance les tests, puis, à la demande (Actions → CI → Run workflow) ou à chaque push sur la branche `DEPLOY_BRANCH`, construit le site et l'envoie sur le serveur par SSH. La clé de déploiement ne peut lancer que `portfolio-deploy`, qui installe la version, redémarre le site, vérifie qu'il répond et revient à la version précédente sinon. Préparation du serveur et secrets GitHub : [`deploy/INSTRUCTIONS-SERVEUR.md`](deploy/INSTRUCTIONS-SERVEUR.md). Pour savoir quelle version est en ligne : `curl -sI https://mverzeletti.com | grep -i x-release` (commit de la version construite).

Installation à la main : le guide pas à pas (Nginx, HTTPS, service systemd, sauvegardes, mises à jour, dépannage) est dans [`DEPLOIEMENT.md`](DEPLOIEMENT.md). En résumé :

```bash
npm ci
```

```bash
npm run build
```

```bash
NUXT_ADMIN_PASSWORD='un-mot-de-passe-solide' NUXT_PUBLIC_SITE_URL='https://mverzeletti.com' PORT=3000 node .output/server/index.mjs
```

- Lance la commande **depuis le dossier du projet** : `data/` et `seed/` sont résolus depuis le dossier courant. Sinon, définis `NUXT_DATA_DIR`.
- Garde le processus actif avec pm2 (`pm2 start .output/server/index.mjs --name portfolio`) ou un service systemd, et place un reverse proxy (Nginx, Caddy) devant pour le HTTPS.
- Avec Nginx, autorise les gros envois de vidéos : `client_max_body_size 300m;`.
- En production, le back-office refuse toute connexion tant que `NUXT_ADMIN_PASSWORD` n'est pas défini.

## Aperçu dans Claude (artefact)

`npm run export:artifact` génère dans `.artifact/` une version statique du site public : traces visibles, images en webp, vidéos, FR / EN, filtres, pixels ronds et parallaxe. Elle est publiée comme artefact sur claude.ai pour être consultée depuis l'app Claude. Le back-office n'en fait pas partie, car il a besoin du serveur Node. Après des modifications dans `/admin`, relance l'export et republie l'artefact.

## Structure

```
app/
  pages/[[lang]]/index.vue        accueil (FR sur /, EN sur /en)
  pages/[[lang]]/work/[slug].vue  page d'une trace
  pages/admin/…                   back-office
  components/DotImage.vue         rendu des images (pixels ronds, bichromie, papier, parallaxe)
  components/site/…               en-tête, pied de page, cartes, blocs, lightbox
  components/admin/…              éditeur de blocs, champs bilingues, médias
  assets/css/main.css             design system (couleurs, typo, grille)
  i18n/ui.ts                      textes de l'interface FR / EN
server/
  api/…                           API publique et API d'administration (protégée)
  utils/…                         base JSON, médias (sharp), session, traduction
shared/                           types et utilitaires communs
seed/                             contenu de départ
scripts/import-legacy.mjs         import de l'ancien site
```
