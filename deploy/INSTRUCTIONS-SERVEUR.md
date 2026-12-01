# Préparer le serveur pour le portfolio (déploiement automatique)

> **À l'attention de Claude, qui travaille sur ce serveur.**
> Tu prépares ce serveur **une seule fois** pour recevoir le portfolio de Maxime Verzeletti.
> Le site lui-même n'est **pas** installé à la main ici : il est construit par GitHub Actions,
> puis envoyé par SSH à chaque mise en ligne. Ton rôle est de préparer tout ce qui l'attend.

Dépôt (public) : https://github.com/max-vzlt/Portfolio. Les fichiers cités se trouvent dans `deploy/server/`.

## Règles

- **Demande avant de toucher à ce qui existe déjà** : un site Nginx en place, Apache, Docker, un pare-feu déjà réglé, un service sur les ports 80, 443 ou 3000, un `sshd_config` personnalisé.
- **Aucun secret dans un fichier versionné, ni dans un message**, sauf ce que l'utilisateur doit copier lui-même dans GitHub (étape 11).
- **N'ouvre aucun autre port** que SSH, 80 et 443.
- **Vérifie chaque étape** avant de passer à la suivante. Si quelque chose diffère de ce qui est prévu (système, chemins de `node` ou de `systemctl`, port SSH), adapte et note-le pour le rapport final.

## À demander à Maxime au début

1. **Le nom de domaine**, et s'il veut aussi `www.`. Le DNS (enregistrement A, et AAAA s'il y a de l'IPv6) doit déjà pointer vers ce serveur.
2. **Une adresse email** pour les certificats HTTPS (Let's Encrypt).
3. **Le mot de passe du back-office** (`/admin`). Il peut aussi te demander d'en générer un : tu le lui montres alors une seule fois.
4. **Le contenu** : soit il importe son contenu actuel (le dossier `data/` de son PC, étape 9), soit il part du contenu de départ.

## Étape 0 — État des lieux

```bash
cat /etc/os-release; uname -m; free -h; df -h /var
sudo ss -ltnp | grep -E ':(22|80|443|3000)\b' || true
systemctl is-active nginx apache2 docker 2>/dev/null || true
sudo sshd -T 2>/dev/null | grep -E '^(port|allowusers|allowgroups|passwordauthentication) ' || true
sudo ufw status 2>/dev/null || true
getent ahosts <domaine>      # doit donner l'IP publique de ce serveur
```

- **Prévu pour** Debian 12+ ou Ubuntu 22.04+, en x86_64 ou aarch64.
- **Arrête-toi et demande** si :
  - Apache occupe les ports 80 ou 443 ;
  - le port 3000 est déjà pris ;
  - le domaine ne pointe pas encore vers ce serveur.

## Étape 1 — Paquets

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git rsync nginx certbot python3-certbot-nginx ffmpeg
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v                     # v22.x attendu
command -v node systemctl   # attendus : /usr/bin/node et /usr/bin/systemctl
ffmpeg -version | head -1   # sert à compresser les vidéos envoyées
```

Si `node` ou `systemctl` sont ailleurs, corrige les chemins dans `portfolio.service`, `sudoers-portfolio-deploy` et `portfolio-deploy`.

## Étape 2 — Récupérer les fichiers de configuration

```bash
rm -rf /tmp/portfolio-src
git clone --depth 1 https://github.com/max-vzlt/Portfolio.git /tmp/portfolio-src
ls /tmp/portfolio-src/deploy/server
# portfolio-deploy  portfolio.service  nginx-portfolio.conf  sudoers-portfolio-deploy  env.example
```

Lis-les avant de les installer.

## Étape 3 — Utilisateurs et dossiers

```bash
# "portfolio" fait tourner le site ; "deploy" reçoit les nouvelles versions (clé SSH limitée)
sudo useradd --system --home-dir /var/lib/portfolio --create-home --shell /usr/sbin/nologin portfolio
sudo useradd --create-home --shell /bin/bash deploy
sudo passwd -l deploy

sudo install -d -o root -g root -m 755 /var/www/portfolio /var/www/portfolio/shared
sudo install -d -o deploy -g deploy -m 755 /var/www/portfolio/app /var/www/portfolio/app/releases
sudo install -d -o portfolio -g portfolio -m 750 /var/www/portfolio/shared/data
```

Organisation finale :

```
/var/www/portfolio/
├── app/                    (deploy)     versions du site envoyées par GitHub
│   ├── current -> releases/<date>-<commit>
│   └── releases/           les 5 dernières
└── shared/                 (root)
    ├── .env                (root, 600)  réglages et secrets du site
    └── data/               (portfolio)  le contenu : traces, images, réglages
```

## Étape 4 — Réglages du site (`.env`)

```bash
sudo install -o root -g root -m 600 /tmp/portfolio-src/deploy/server/env.example /var/www/portfolio/shared/.env
openssl rand -hex 32        # valeur de NUXT_SESSION_SECRET
sudo nano /var/www/portfolio/shared/.env
```

Remplis :
- `NUXT_PUBLIC_SITE_URL=https://<domaine>` ;
- `NUXT_ADMIN_PASSWORD` : évite les espaces, `#`, `$` et les guillemets. Par exemple : `openssl rand -base64 18 | tr -d '/+='` ;
- `NUXT_SESSION_SECRET` : la valeur générée ci-dessus.

Laisse `NUXT_DATA_DIR`, `HOST` et `PORT` tels quels.

## Étape 5 — Script de déploiement et droit de redémarrer

```bash
sudo install -o root -g root -m 755 /tmp/portfolio-src/deploy/server/portfolio-deploy /usr/local/bin/portfolio-deploy
sudo install -o root -g root -m 440 /tmp/portfolio-src/deploy/server/sudoers-portfolio-deploy /etc/sudoers.d/portfolio-deploy
sudo visudo -cf /etc/sudoers.d/portfolio-deploy
sudo -l -U deploy           # seule ligne attendue : (root) NOPASSWD: /usr/bin/systemctl restart portfolio
```

`portfolio-deploy` reçoit une archive du site, la décompresse dans `releases/` et fait pointer `current` dessus. Ensuite :
- il redémarre le service et vérifie que le site répond ;
- **si le site ne répond pas, il revient tout seul à la version précédente.**

Commandes : `deploy <commit>`, `rollback`, `status`.

## Étape 6 — Service

```bash
sudo install -o root -g root -m 644 /tmp/portfolio-src/deploy/server/portfolio.service /etc/systemd/system/portfolio.service
sudo systemctl daemon-reload
sudo systemctl enable portfolio
```

**Ne le démarre pas maintenant** : aucune version n'est encore installée. Le premier déploiement le lancera.

## Étape 7 — Clé SSH de déploiement (utilisée uniquement par GitHub)

```bash
sudo ssh-keygen -t ed25519 -N "" -C "github-actions-portfolio" -f /root/portfolio-deploy-key
sudo install -d -o deploy -g deploy -m 700 /home/deploy/.ssh
echo "restrict,command=\"/usr/local/bin/portfolio-deploy\" $(sudo cat /root/portfolio-deploy-key.pub)" \
  | sudo tee -a /home/deploy/.ssh/authorized_keys >/dev/null
sudo chown deploy:deploy /home/deploy/.ssh/authorized_keys
sudo chmod 600 /home/deploy/.ssh/authorized_keys
```

Avec `restrict,command=…`, cette clé ne peut **rien faire d'autre** que lancer `portfolio-deploy` : pas de terminal, pas de redirection de ports.

**Si `sshd_config` contient `AllowUsers` ou `AllowGroups`**, demande avant d'y ajouter `deploy`.

Test (depuis le serveur) :

```bash
sudo ssh -i /root/portfolio-deploy-key -o StrictHostKeyChecking=accept-new -p <port-ssh> deploy@localhost status
# attendu : "version : aucune" (ou équivalent), puis l'état du service
sudo ssh -i /root/portfolio-deploy-key -p <port-ssh> deploy@localhost "ls /"
# attendu : refusé ("usage : deploy <sha> | rollback | status")
```

## Étape 8 — Nginx et HTTPS

```bash
sudo cp /tmp/portfolio-src/deploy/server/nginx-portfolio.conf /etc/nginx/sites-available/portfolio
sudo sed -i 's/exemple\.fr/<domaine>/g' /etc/nginx/sites-available/portfolio
#   (sans www : retirer "www.<domaine>" de server_name)
sudo ln -s /etc/nginx/sites-available/portfolio /etc/nginx/sites-enabled/portfolio
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d <domaine> -d www.<domaine> --redirect -m <email> --agree-tos -n
#   (sans www : un seul -d)
sudo ufw status | grep -q active && sudo ufw allow 'Nginx Full' || true
```

- La configuration coupe les journaux d'accès pour `/mcp/`, car l'adresse du connecteur Claude contient un secret.
- Tant que rien n'est déployé, le site répond « 502 Bad Gateway ». C'est normal.

## Étape 9 — Contenu

**A. Importer le contenu actuel.** Maxime lance cette commande sur son PC, depuis le dossier du projet (PowerShell ou terminal) :

```bash
scp -r data <utilisateur>@<serveur>:/tmp/portfolio-data
```

Puis, sur le serveur :

```bash
sudo rsync -a --delete /tmp/portfolio-data/ /var/www/portfolio/shared/data/
sudo chown -R portfolio:portfolio /var/www/portfolio/shared/data
sudo rm -rf /tmp/portfolio-data
```

Au premier démarrage, les vidéos sont compressées en arrière-plan, ce qui prend quelques minutes de calcul.

**B. Partir du contenu de départ.** Rien à faire : le site le copie tout seul dans `data/` au premier démarrage.

## Étape 10 — Sauvegardes quotidiennes du contenu

```bash
sudo install -d -m 700 /var/backups/portfolio
echo '30 3 * * * root tar czf /var/backups/portfolio/data-$(date +\%F).tgz --exclude=./cache -C /var/www/portfolio/shared/data . && find /var/backups/portfolio -name "data-*.tgz" -mtime +14 -delete' \
  | sudo tee /etc/cron.d/portfolio-backup >/dev/null
```

## Étape 11 — Ce que Maxime doit mettre dans GitHub

Dans le dépôt : **Settings → Secrets and variables → Actions**.

**Secrets** (onglet *Secrets*, « New repository secret ») :

| Nom | Valeur |
| --- | --- |
| `DEPLOY_HOST` | Le domaine (ou l'IP) du serveur. Exactement le même nom que dans `DEPLOY_KNOWN_HOSTS`. |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_PORT` | Le port SSH, **seulement s'il n'est pas 22**. |
| `DEPLOY_KNOWN_HOSTS` | La sortie de `ssh-keyscan -p <port-ssh> <valeur de DEPLOY_HOST> 2>/dev/null`. Empêche GitHub de parler à un faux serveur. |
| `DEPLOY_SSH_KEY` | La clé **privée** générée à l'étape 7 (voir ci-dessous). |

Pour la clé privée, **Maxime l'affiche lui-même**, copie tout (lignes `BEGIN` et `END` comprises) dans le secret, puis la supprime du serveur :

```bash
sudo cat /root/portfolio-deploy-key
sudo shred -u /root/portfolio-deploy-key     # une fois copiée dans GitHub (la .pub reste)
```

**Variables** (onglet *Variables*) :

| Nom | Valeur |
| --- | --- |
| `DEPLOY_ARCH` | `arm64` si `uname -m` donne `aarch64`. Sinon, ne pas la créer. |
| `DEPLOY_BRANCH` | *Optionnel* : une branche dont chaque push est mis en ligne automatiquement. Sans elle, la mise en ligne se fait seulement à la main. |

**Premier déploiement** : onglet **Actions → CI → Run workflow**, choisir la branche `claude/funny-edison-g4kryn`. Le workflow lance les tests, construit le site, l'envoie, puis le démarre.

**Vérifier ensuite** :

```bash
sudo -u deploy /usr/local/bin/portfolio-deploy status
sudo journalctl -u portfolio -n 50 --no-pager
curl -sI https://<domaine> | head -1           # HTTP/2 200
```

Ensuite, dans `https://<domaine>/admin` :
- se connecter ;
- remplir **Réglages → Profil public** ;
- activer, si voulu, **Réglages → Connecteur Claude**.

## Étape 12 — Rapport final à donner à Maxime

Termine par un court rapport qu'il pourra transmettre :

- le système, l'architecture (`uname -m`) et la version de Node ;
- le domaine (avec ou sans `www`) et le port SSH ;
- le contenu importé, ou le contenu de départ ;
- tout ce qui diffère de ces instructions : chemins, utilisateurs, configuration Nginx existante, pare-feu ;
- ce qui reste à faire de son côté : les secrets et variables GitHub, puis le premier « Run workflow ».

Ne mets **jamais** dans ce rapport ni la clé privée, ni le mot de passe du back-office, ni `NUXT_SESSION_SECRET`.
