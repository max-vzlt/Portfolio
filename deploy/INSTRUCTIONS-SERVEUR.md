# Préparer le serveur pour le portfolio (déploiement automatique)

> **À l'attention de Claude, qui travaille sur ce serveur.**
> Tu prépares ce serveur **une seule fois** pour recevoir le nouveau portfolio de Maxime Verzeletti, sur **mverzeletti.com**.
> Le site lui-même n'est **pas** installé à la main ici : il est construit par GitHub Actions, puis envoyé par SSH à chaque mise en ligne. Ton rôle est de préparer tout ce qui l'attend.

Dépôt (public) : https://github.com/max-vzlt/Portfolio. Les fichiers cités se trouvent dans `deploy/server/`.

## Ce qu'on sait déjà

- Le domaine est **mverzeletti.com**. L'ancien site (une seule page statique) y est servi aujourd'hui par **Apache 2.4 sur Debian**, en HTTPS. `www.mverzeletti.com` répond aussi.
- L'adresse finale sera **https://mverzeletti.com**. `www.` redirigera vers elle.
- Les anciens liens restent valables : `/index.html` et `/CV - Verzeletti Maxime.pdf` redirigent déjà vers les nouvelles pages.
- **Plan sans coupure** :
  1. préparer le serveur ;
  2. tester le nouveau site sur **nouveau.mverzeletti.com** ;
  3. une fois validé, faire pointer mverzeletti.com dessus. C'est l'étape 13.

## Règles

- **Demande avant de toucher à ce qui existe déjà** : la configuration Apache de l'ancien site, ses fichiers, d'autres sites, Docker, le pare-feu, `sshd_config`, un service sur le port 3000.
- **Sauvegarde avant de modifier.** Garde une copie de chaque fichier de configuration modifié, et une archive de l'ancien site.
- **Aucun secret dans un fichier versionné, ni dans un message**, sauf ce que Maxime doit copier lui-même dans GitHub (étape 11).
- **N'ouvre aucun autre port** que SSH, 80 et 443.
- **Ne touche pas aux enregistrements DNS de messagerie** (MX, SPF, DKIM) si tu as à modifier le DNS.
- **Vérifie chaque étape** avant de passer à la suivante. Si quelque chose diffère de ce qui est prévu, adapte et note-le pour le rapport final.

## À demander à Maxime au début

1. Une **adresse email** pour les certificats HTTPS (Let's Encrypt), si certbot n'en a pas déjà une.
2. Le **mot de passe du back-office** (`/admin`). Il peut aussi te demander d'en générer un : tu le lui montres alors une seule fois.
3. Le **contenu** : soit il importe son contenu actuel (le dossier `data/` de son PC, étape 9), soit il part du contenu de départ.
4. **Où gérer le DNS** de mverzeletti.com (chez qui), pour ajouter `nouveau.mverzeletti.com`. Selon les cas, c'est lui ou toi qui le fais.

## Étape 0 — État des lieux

```bash
cat /etc/os-release; uname -m; free -h; df -h /var
hostname -I                                   # IP(s) de ce serveur
getent ahosts mverzeletti.com                 # l'ancien site est-il sur CE serveur ?
sudo ss -ltnp | grep -E ':(22|80|443|3000)\b' || true
systemctl is-active apache2 nginx docker 2>/dev/null || true
sudo apache2ctl -S 2>/dev/null                # vhosts Apache : lequel sert mverzeletti.com, ses fichiers
sudo certbot certificates 2>/dev/null         # certificats existants
sudo sshd -T 2>/dev/null | grep -E '^(port|allowusers|allowgroups|passwordauthentication) ' || true
sudo ufw status 2>/dev/null || true
```

- **Cas A, attendu : l'ancien site est servi par l'Apache de ce serveur.** On garde Apache et on s'en sert de relais vers le nouveau site. **N'installe pas Nginx.**
- **Cas B : mverzeletti.com pointe ailleurs**, chez un hébergeur. On utilise Nginx (ou Apache) ici. À l'étape 13, on change seulement les enregistrements A/AAAA de `mverzeletti.com` et `www` pour l'IP de ce serveur.
- **Dans tous les cas, arrête-toi et demande** si le port 3000 est déjà pris.

## Étape 1 — Paquets

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git rsync ffmpeg certbot
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs
node -v                     # v22.x attendu
command -v node systemctl   # attendus : /usr/bin/node et /usr/bin/systemctl
ffmpeg -version | head -1   # sert à compresser les vidéos envoyées
```

Puis le serveur web :

- **cas A (Apache)** :

  ```bash
  sudo apt-get install -y python3-certbot-apache
  sudo a2enmod proxy proxy_http headers rewrite ssl
  ```

- **cas B sans Apache** :

  ```bash
  sudo apt-get install -y nginx python3-certbot-nginx
  ```

Si `node` ou `systemctl` sont ailleurs, corrige les chemins dans `portfolio.service`, `sudoers-portfolio-deploy` et `portfolio-deploy`.

## Étape 2 — Récupérer les fichiers de configuration

```bash
rm -rf /tmp/portfolio-src
git clone --depth 1 https://github.com/max-vzlt/Portfolio.git /tmp/portfolio-src
ls /tmp/portfolio-src/deploy/server
```

Fichiers attendus :
- `portfolio-deploy`, `portfolio.service`, `sudoers-portfolio-deploy` et `env.example` ;
- `apache-nouveau.conf` et `apache-portfolio.conf` pour Apache ;
- `nginx-portfolio.conf` pour Nginx.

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
- `NUXT_ADMIN_PASSWORD` : évite les espaces, `#`, `$` et les guillemets. Par exemple : `openssl rand -base64 18 | tr -d '/+='` ;
- `NUXT_SESSION_SECRET` : la valeur générée ci-dessus.

Laisse `NUXT_PUBLIC_SITE_URL=https://mverzeletti.com` dès maintenant, même pendant le test sur `nouveau.` : les liens canoniques pointent ainsi déjà vers l'adresse finale. Laisse aussi `NUXT_DATA_DIR`, `HOST` et `PORT` tels quels.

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

## Étape 8 — Adresse de test : nouveau.mverzeletti.com

1. **DNS** : ajouter un enregistrement A `nouveau` → IP publique de ce serveur, plus AAAA s'il a de l'IPv6. Vérifie avec `getent ahosts nouveau.mverzeletti.com`.
2. **Cas A (Apache)** :

   ```bash
   sudo cp /tmp/portfolio-src/deploy/server/apache-nouveau.conf /etc/apache2/sites-available/portfolio-nouveau.conf
   sudo a2ensite portfolio-nouveau
   sudo apache2ctl configtest && sudo systemctl reload apache2
   sudo certbot --apache -d nouveau.mverzeletti.com --redirect -m <email> --agree-tos -n
   ```

3. **Cas B (Nginx)** : copie `nginx-portfolio.conf` dans `/etc/nginx/sites-available/portfolio` avec `server_name nouveau.mverzeletti.com;`. Ajoute `add_header X-Robots-Tag "noindex, nofollow" always;`, active le site, puis lance `certbot --nginx -d nouveau.mverzeletti.com --redirect`.
4. **Pare-feu** : si ufw est actif, autorise 80 et 443 (`'Apache Full'` ou `'Nginx Full'`).

L'adresse de test n'est pas indexée par les moteurs de recherche (`X-Robots-Tag: noindex`). La configuration coupe aussi le journal d'accès pour `/mcp/`, car l'adresse du connecteur Claude contient un secret.

Tant que rien n'est déployé, cette adresse répond « 503 » ou « 502 ». C'est normal.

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
| `DEPLOY_HOST` | **L'IP publique du serveur.** Elle ne change pas quand le DNS de mverzeletti.com bascule. |
| `DEPLOY_USER` | `deploy` |
| `DEPLOY_PORT` | Le port SSH, **seulement s'il n'est pas 22**. |
| `DEPLOY_KNOWN_HOSTS` | La sortie de `ssh-keyscan -p <port-ssh> <IP du serveur> 2>/dev/null`. Empêche GitHub de parler à un faux serveur. |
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

## Étape 12 — Premier déploiement et vérification sur nouveau.mverzeletti.com

Dans GitHub : onglet **Actions → CI → Run workflow**, branche `claude/funny-edison-g4kryn`. Le workflow lance les tests, construit le site, l'envoie, puis le démarre.

Ensuite :

```bash
sudo -u deploy /usr/local/bin/portfolio-deploy status
sudo journalctl -u portfolio -n 50 --no-pager
curl -sI https://nouveau.mverzeletti.com | head -1     # HTTP/2 200
```

Maxime vérifie ensuite `https://nouveau.mverzeletti.com` et `/admin` :
- connexion à l'admin ;
- traces, vidéos et thème ;
- **Réglages → Profil public**.

## Étape 13 — Bascule : mverzeletti.com montre le nouveau site

**Seulement quand Maxime valide le test.**

**Cas A (Apache sur ce serveur)**

1. **Archive l'ancien site.** Récupère son `DocumentRoot` avec `apache2ctl -S` puis la configuration du vhost, et archive-le :

   ```bash
   sudo tar czf /var/backups/portfolio/ancien-site-$(date +%F).tgz <DocumentRoot de mverzeletti.com>
   ```

   Garde aussi une copie de ses fichiers `.conf` (et `-le-ssl.conf`).
2. **Désactive l'ancien vhost** de mverzeletti.com (`a2dissite <ancien>` et son `-le-ssl`). Ne supprime rien.
3. **Active le nouveau** :

   ```bash
   sudo cp /tmp/portfolio-src/deploy/server/apache-portfolio.conf /etc/apache2/sites-available/portfolio.conf
   sudo a2ensite portfolio
   sudo apache2ctl configtest && sudo systemctl reload apache2
   sudo certbot --apache -d mverzeletti.com -d www.mverzeletti.com --redirect -m <email> --agree-tos -n
   ```

   Certbot réutilise le certificat existant s'il couvre déjà ces noms. S'il propose de le réinstaller, accepte.

**Cas B (DNS chez un hébergeur)**

1. Configure d'abord Nginx (ou Apache) ici pour `mverzeletti.com` et `www`.
2. Change ensuite **uniquement** les enregistrements A/AAAA de `mverzeletti.com` et `www` vers ce serveur. Les autres enregistrements, la messagerie surtout, restent tels quels.
3. Lance certbot une fois la propagation faite.

**Vérifier** :

```bash
curl -sI https://mverzeletti.com | head -1                      # HTTP/2 200
curl -sI https://www.mverzeletti.com | grep -i '^location'       # → https://mverzeletti.com/
curl -sI "https://mverzeletti.com/CV%20-%20Verzeletti%20Maxime.pdf" | grep -i '^location'   # → /cv
```

**Puis** : désactive `portfolio-nouveau` (`a2dissite portfolio-nouveau`, recharge Apache). Tu peux aussi supprimer l'enregistrement DNS `nouveau`.

**Retour arrière si besoin** : réactive l'ancien vhost et désactive `portfolio`. L'ancien site revient en une commande.

## Étape 14 — Rapport final à donner à Maxime

Termine par un court rapport qu'il pourra transmettre :

- le système, l'architecture (`uname -m`), la version de Node et l'IP du serveur ;
- le cas A ou B, le serveur web utilisé et le port SSH ;
- ce qui a été sauvegardé : ancien site, configurations ;
- le contenu importé, ou le contenu de départ ;
- tout ce qui diffère de ces instructions ;
- ce qui reste à faire de son côté : secrets et variables GitHub, premier « Run workflow », validation sur `nouveau.`, puis la bascule.

Ne mets **jamais** dans ce rapport ni la clé privée, ni le mot de passe du back-office, ni `NUXT_SESSION_SECRET`.
