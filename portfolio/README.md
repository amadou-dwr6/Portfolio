# Portfolio Cybersécurité & Réseaux

Portfolio professionnel avec **espace d'administration** intégré pour gérer projets, profil, compétences, certifications, parcours et messages de contact.

- **Aucune dépendance** : uniquement Node.js (≥ 20). Pas de `npm install` nécessaire.
- **Site public** : thème sombre « terminal », animations, filtres de projets, fiche détaillée par projet, formulaire de contact, SEO (balises Open Graph, sitemap, robots.txt).
- **Administration** (`/admin`) : ajout, modification et suppression de projets avec images, gestion de tout le contenu, boîte de réception, sauvegarde et restauration.
- **Sécurité** : mot de passe haché (scrypt), cookie de session HttpOnly/SameSite=Strict, protection CSRF, limitation des tentatives de connexion, en-têtes CSP/HSTS, vérification du contenu des fichiers envoyés, protection contre le path traversal, pot de miel anti-spam.

---

## 1. Lancer en local

```bash
cp .env.example .env        # puis éditez ADMIN_PASSWORD
# en local, mettez NODE_ENV=development (sinon le cookie exige HTTPS)
node server.js
```

- Site : http://localhost:3000
- Administration : http://localhost:3000/admin

Au premier démarrage, la base `data/db.json` est créée à partir de `seed.json` (contenu d'exemple à remplacer depuis l'admin).

## 2. Personnaliser

Tout se fait depuis **/admin** :

| Section | Contenu |
|---|---|
| Profil | nom, titre, accroche, bio, photo, CV (PDF), contact, liens (GitHub, LinkedIn, TryHackMe, HTB, Root-Me…) |
| Projets | titre, catégorie, date, résumé, description (paragraphes et listes avec `- `), technologies, image, liens code/démo, brouillon/publié, mise à la une |
| Compétences | domaines + compétences au format `Nom \| niveau` |
| Certifications | nom, organisme, date, statut (obtenue / en cours / prévue), lien de vérification |
| Parcours | expériences et formations |
| Messages | messages reçus via le formulaire de contact |
| Paramètres | changement du mot de passe, sauvegarde/restauration JSON |

## 3. Déployer

> ⚠️ Les données (base JSON + images) sont stockées dans `DATA_DIR`. Sur un hébergeur, ce dossier **doit être sur un disque persistant**, sinon le contenu sera perdu à chaque redéploiement.

### Option gratuite — Render + stockage GitHub (sans carte bancaire)

Le disque des offres gratuites est effacé à chaque redémarrage : le portfolio stocke donc ses données et images dans un **dépôt GitHub privé** (historique complet de chaque modification).

1. Créez un dépôt **privé** vide, par ex. `portfolio-data` (cochez « Add a README »).
2. Créez un jeton : GitHub → Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → accès au seul dépôt `portfolio-data`, permission **Contents : Read and write**.
3. Sur render.com : New → Web Service → votre dépôt `portfolio` → Language **Node**, Build Command `true`, Start Command `node server.js`, Instance **Free**.
4. Variables d'environnement : `ADMIN_PASSWORD`, `NODE_ENV=production`, `TRUST_PROXY=true`, `GITHUB_REPO=pseudo/portfolio-data`, `GITHUB_TOKEN=…`.
5. Facultatif : un moniteur gratuit (UptimeRobot) qui appelle `https://votre-site.onrender.com/healthz` toutes les 5 minutes évite la mise en veille.

### Option A — VPS (Ubuntu/Debian) avec Docker + HTTPS

```bash
git clone <votre-repo> portfolio && cd portfolio
cp .env.example .env && nano .env      # ADMIN_PASSWORD, SITE_URL…
docker compose up -d --build
```

Puis placez un reverse proxy HTTPS devant. Le plus simple : **Caddy** (certificat Let's Encrypt automatique) :

```
# /etc/caddy/Caddyfile
mon-domaine.com {
    reverse_proxy 127.0.0.1:3000
}
```

Ou Nginx + Certbot :

```nginx
server {
    server_name mon-domaine.com;
    client_max_body_size 10m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
`sudo certbot --nginx -d mon-domaine.com`

### Option B — VPS sans Docker (PM2)

```bash
sudo apt install nodejs   # version 20 ou plus
npm i -g pm2
cp .env.example .env && nano .env
pm2 start server.js --name portfolio && pm2 save && pm2 startup
```

### Option C — Render / Railway / Fly.io

1. Poussez le projet sur GitHub.
2. Créez un service web Node (commande de démarrage : `node server.js`), ou utilisez le `Dockerfile`.
3. Ajoutez les variables d'environnement : `ADMIN_PASSWORD`, `NODE_ENV=production`, `TRUST_PROXY=true`, `SITE_URL`, `DATA_DIR=/data`.
4. **Attachez un volume persistant** monté sur `/data` (Render : « Disk », Railway : « Volume », Fly : `fly volumes create`).

## 4. Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `ADMIN_PASSWORD` | mot de passe initial de l'admin | — (obligatoire) |
| `PORT` | port d'écoute | `3000` |
| `NODE_ENV` | `production` active cookie Secure + HSTS | — |
| `SITE_URL` | URL publique (SEO, sitemap) | déduite de la requête |
| `TRUST_PROXY` | `true` derrière un reverse proxy | `false` |
| `DATA_DIR` | dossier des données | `./data` |
| `GITHUB_REPO` / `GITHUB_TOKEN` | stockage des données dans un dépôt GitHub privé | — (stockage local) |
| `CONTACT_WEBHOOK_URL` | notification Discord/Slack/ntfy à chaque message | — |
| `COOKIE_SECURE` | forcer `true`/`false` | selon `NODE_ENV` |

Une fois le mot de passe changé dans **Paramètres**, il est stocké haché dans la base et remplace `ADMIN_PASSWORD`.

## 5. Sauvegardes

- Depuis l'admin : **Paramètres → Télécharger une sauvegarde** (JSON).
- Côté serveur, sauvegardez le dossier `DATA_DIR` (contient aussi les images) :
  `tar czf portfolio-$(date +%F).tar.gz data/`

## Structure

```
server.js            serveur HTTP + API
seed.json            contenu initial
public/
  index.html         site public
  css/style.css
  js/main.js
  admin/             interface d'administration
data/                (créé automatiquement) db.json + uploads/
```
