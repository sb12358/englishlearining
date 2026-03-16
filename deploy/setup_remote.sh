#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/kindergarten-english-review}"
PORT="${PORT:-8503}"
SERVICE_NAME="${SERVICE_NAME:-kindergarten-review-${PORT}}"

sudo mkdir -p "${APP_DIR}" "${APP_DIR}/data"
sudo chown -R "$USER":"$USER" "${APP_DIR}"

cat <<SERVICE | sudo tee "/etc/systemd/system/${SERVICE_NAME}.service" >/dev/null
[Unit]
Description=Kindergarten English Review Site on port ${PORT}
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
ExecStart=/usr/bin/python3 ${APP_DIR}/server.py
Restart=always
RestartSec=3
User=$USER
Environment=PORT=${PORT}

[Install]
WantedBy=multi-user.target
SERVICE

sudo systemctl daemon-reload
sudo systemctl enable "${SERVICE_NAME}"
sudo systemctl restart "${SERVICE_NAME}"
sudo systemctl status "${SERVICE_NAME}" --no-pager

echo "Remote service ready on port ${PORT}."
