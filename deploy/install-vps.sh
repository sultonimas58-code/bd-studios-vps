#!/usr/bin/env bash
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "Jalankan sebagai root: sudo bash deploy/install-vps.sh" >&2
  exit 1
fi

APP_DIR="${APP_DIR:-/var/www/bd-studios-vps}"
REPO_DIR="$(cd "$(dirname "$0")/.." && pwd)"

apt-get update
apt-get install -y nginx curl ca-certificates

if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 20 ? 0 : 1)'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! swapon --show | grep -q /swapfile; then
  if [[ ! -f /swapfile ]]; then
    fallocate -l 4G /swapfile
    chmod 600 /swapfile
    mkswap /swapfile
  fi
  swapon /swapfile || true
fi
grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab

cd "$REPO_DIR"
npm ci
npm run build:vps

install -d "$APP_DIR"
if [[ "$APP_DIR" != "$REPO_DIR" ]]; then
  rm -rf "$APP_DIR/out"
  cp -a "$REPO_DIR/out" "$APP_DIR/out"
fi

install -m 0644 deploy/nginx-bd-studios.conf /etc/nginx/sites-available/bd-studios-vps
rm -f /etc/nginx/sites-enabled/default
rm -f /etc/nginx/sites-enabled/bd-studios
ln -sfn /etc/nginx/sites-available/bd-studios-vps /etc/nginx/sites-enabled/bd-studios-vps
nginx -t
systemctl enable --now nginx
systemctl reload nginx

echo "BD Studios VPS aktif di http://$(hostname -I | awk '{print $1}')"
