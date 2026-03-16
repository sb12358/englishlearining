#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <ssh_user> <server_ip> [ssh_port]"
  exit 1
fi

SSH_USER="$1"
SERVER_IP="$2"
SSH_PORT="${3:-22}"
APP_DIR="/opt/kindergarten-english-review"
PORT="${PORT:-8503}"
SERVICE_NAME="${SERVICE_NAME:-kindergarten-review-${PORT}}"

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

echo "Uploading site files to ${SSH_USER}@${SERVER_IP}:${APP_DIR} ..."
rsync -avz --delete -e "ssh -p ${SSH_PORT}" \
  --exclude '.DS_Store' \
  --exclude '.git' \
  "${ROOT_DIR}/public/" "${SSH_USER}@${SERVER_IP}:${APP_DIR}/public/"

rsync -avz -e "ssh -p ${SSH_PORT}" \
  "${ROOT_DIR}/server.py" "${SSH_USER}@${SERVER_IP}:${APP_DIR}/server.py"

echo "Restarting remote service ..."
ssh -p "${SSH_PORT}" "${SSH_USER}@${SERVER_IP}" "sudo systemctl restart ${SERVICE_NAME} && sudo systemctl status ${SERVICE_NAME} --no-pager"

echo "Done: http://${SERVER_IP}:${PORT}"
