#!/usr/bin/env bash
# Installation automatique du portfolio sur un serveur Ubuntu (Oracle Cloud, VPS…)
set -euo pipefail
cd "$(dirname "$0")"
if [ "$(id -u)" -ne 0 ]; then exec sudo bash "$0" "$@"; fi

echo ""
echo "=============================================="
echo "   Installation du portfolio"
echo "=============================================="
echo ""
read -rp "Votre nom de domaine (ex. monnom.duckdns.org) : " DOMAIN
DOMAIN="$(echo "$DOMAIN" | tr -d '[:space:]' | sed -E 's#^https?://##; s#/.*$##')"
[ -n "$DOMAIN" ] || { echo "❌ Domaine vide."; exit 1; }

while true; do
  read -rsp "Mot de passe admin (12 caractères min., sans espace ni \$ \" ' \` \\) : " PW; echo
  if [ ${#PW} -lt 12 ]; then echo "❌ Trop court."; continue; fi
  if [[ "$PW" =~ [[:space:]\$\"\'\`\\] ]]; then echo "❌ Caractère non autorisé."; continue; fi
  read -rsp "Confirmez le mot de passe : " PW2; echo
  [ "$PW" = "$PW2" ] && break || echo "❌ Les mots de passe ne correspondent pas."
done

echo ""
echo "→ Installation de Docker (si nécessaire)…"
if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable --now docker >/dev/null 2>&1 || true

echo "→ Ouverture des ports 80 et 443 dans le pare-feu du serveur…"
if ! iptables -C INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT 2>/dev/null; then
  iptables -I INPUT -p tcp -m multiport --dports 80,443 -j ACCEPT
fi
if command -v netfilter-persistent >/dev/null 2>&1; then netfilter-persistent save >/dev/null 2>&1 || true; fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then ufw allow 80/tcp; ufw allow 443/tcp; fi

echo "→ Création de la configuration (.env)…"
cat > .env <<ENVEOF
ADMIN_PASSWORD=$PW
NODE_ENV=production
TRUST_PROXY=true
SITE_URL=https://$DOMAIN
DOMAIN=$DOMAIN
ENVEOF
chmod 600 .env

echo "→ Construction et démarrage (2 à 5 minutes)…"
docker compose -f docker-compose.prod.yml up -d --build

echo ""
echo "✅ Terminé !"
echo "   Site public    : https://$DOMAIN"
echo "   Administration : https://$DOMAIN/admin"
echo ""
echo "   (Le certificat HTTPS peut prendre 1 à 2 minutes à s'activer.)"
echo "   Logs en cas de souci : sudo docker compose -f docker-compose.prod.yml logs -f"
