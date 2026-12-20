#!/usr/bin/env bash
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then echo "Jalankan sebagai root: sudo bash deploy/install-worker-vps.sh" >&2; exit 1; fi
APP_DIR=${APP_DIR:-/var/www/bd-studios-vps}
REPO_DIR=$(cd "$(dirname "$0")/.." && pwd)
apt-get update
apt-get install -y ffmpeg nginx build-essential
id -u bd-studios >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin bd-studios
install -d -o bd-studios -g bd-studios -m 0750 /var/lib/bd-studios-vps/jobs
install -d -m 0700 /etc/bd-studios-vps
if [[ ! -f /etc/bd-studios-vps/auth.env ]]; then
  read -r -p "Username [@bangdjack.real]: " AUTH_USERNAME_INPUT
  AUTH_USERNAME_INPUT=${AUTH_USERNAME_INPUT:-@bangdjack.real}
  while [[ -z ${AUTH_PASSWORD_INPUT:-} ]]; do
    read -r -s -p "Password: " AUTH_PASSWORD_INPUT
    printf '\n' >&2
    [[ -n "$AUTH_PASSWORD_INPUT" ]] || echo "Password tidak boleh kosong." >&2
  done
  umask 077
  printf 'AUTH_USERNAME=%q\nAUTH_PASSWORD=%q\n' "$AUTH_USERNAME_INPUT" "$AUTH_PASSWORD_INPUT" > /etc/bd-studios-vps/auth.env
  unset AUTH_USERNAME_INPUT AUTH_PASSWORD_INPUT
fi
chmod 600 /etc/bd-studios-vps/auth.env
install -d "$APP_DIR"
if [[ "$APP_DIR" != "$REPO_DIR" ]]; then
  cp -a "$REPO_DIR/server" "$APP_DIR/"
  cp -a "$REPO_DIR/out" "$APP_DIR/"
  cp -a "$REPO_DIR/public" "$APP_DIR/"
  cp "$REPO_DIR/package.json" "$REPO_DIR/package-lock.json" "$APP_DIR/"
fi
(cd "$APP_DIR" && npm ci --omit=dev)
chown -R bd-studios:bd-studios "$APP_DIR/server" "$APP_DIR/out" 2>/dev/null || true
install -m 0644 "$REPO_DIR/deploy/bd-studios-worker.service" /etc/systemd/system/bd-studios-worker.service
install -m 0644 "$REPO_DIR/deploy/bd-studios-jobs-api.service" /etc/systemd/system/bd-studios-jobs-api.service
install -m 0644 "$REPO_DIR/deploy/nginx-bd-studios-proxy.conf" /etc/nginx/sites-available/bd-studios-vps-proxy
rm -f /etc/nginx/sites-enabled/default /etc/nginx/sites-enabled/bd-studios-vps
ln -sfn /etc/nginx/sites-available/bd-studios-vps-proxy /etc/nginx/sites-enabled/bd-studios-vps-proxy
nginx -t
systemctl daemon-reload
systemctl enable --now bd-studios-jobs-api
systemctl enable --now bd-studios-worker
systemctl enable --now nginx
systemctl reload nginx
echo "Worker aktif. Health check: curl http://127.0.0.1/api/health"
