#!/usr/bin/env bash
# Installs, updates or removes om-agent on this server. The app shows the exact command with your token:
#   curl -fsSL __OM_URL__/api/agent/install.sh | sudo bash -s -- <token>
# Run it again to update the agent (the token is kept when you leave it out), or remove it with:
#   curl -fsSL __OM_URL__/api/agent/install.sh | sudo bash -s -- --remove
# The agent runs as the user who called sudo (or OM_USER), so it can read the process names of that user's backends.
set -euo pipefail

OM_URL="__OM_URL__"
INSTALL_DIR="/opt/om-agent"
CONFIG_DIR="/etc/om-agent"
CONFIG_FILE="$CONFIG_DIR/agent.env"
UNIT_FILE="/etc/systemd/system/om-agent.service"
MIN_NODE_MAJOR=20

fail() {
  echo "om-agent: $*" >&2
  exit 1
}

[ "$(id -u)" -eq 0 ] || fail "run this with sudo"
command -v systemctl >/dev/null 2>&1 || fail "systemd is needed (systemctl not found)"

if [ "${1:-}" = "--remove" ]; then
  systemctl disable --now om-agent 2>/dev/null || true
  rm -f "$UNIT_FILE"
  rm -rf "$INSTALL_DIR" "$CONFIG_DIR"
  systemctl daemon-reload
  echo "om-agent removed"
  exit 0
fi

TOKEN="${1:-}"
if [ -z "$TOKEN" ] && [ ! -f "$CONFIG_FILE" ]; then
  fail "the token is missing, copy the full command from the app (Server > Agent einrichten)"
fi

NODE_BIN="$(command -v node || true)"
[ -n "$NODE_BIN" ] || fail "Node.js $MIN_NODE_MAJOR or newer is needed, install it first (https://nodejs.org/en/download) and run this again"
NODE_MAJOR="$("$NODE_BIN" -p 'process.versions.node.split(".")[0]')"
[ "$NODE_MAJOR" -ge "$MIN_NODE_MAJOR" ] || fail "Node.js $MIN_NODE_MAJOR or newer is needed, found $("$NODE_BIN" -v) at $NODE_BIN"

RUN_USER="${OM_USER:-${SUDO_USER:-root}}"
id "$RUN_USER" >/dev/null 2>&1 || fail "user $RUN_USER does not exist"

echo "Downloading the agent from $OM_URL"
rm -f "$INSTALL_DIR"/*.js
mkdir -p "$INSTALL_DIR"
curl -fsSL "$OM_URL/api/agent/bundle" | "$NODE_BIN" -e '
const fs = require("fs");
let data = "";
process.stdin.on("data", (chunk) => (data += chunk)).on("end", () => {
  const bundle = JSON.parse(data);
  for (const [name, content] of Object.entries(bundle.files)) {
    if (!/^[a-z0-9-]+\.js$/.test(name)) throw new Error("unexpected file " + name);
    fs.writeFileSync(process.argv[1] + "/" + name, content);
  }
  console.log("Installed om-agent " + bundle.version);
});
' "$INSTALL_DIR"

install -d -m 755 "$CONFIG_DIR"
if [ -n "$TOKEN" ]; then
  # A DOCKER_HOST line from an earlier install stays.
  KEEP="$(grep -E '^DOCKER_HOST=' "$CONFIG_FILE" 2>/dev/null || true)"
  (
    umask 077
    printf 'OM_URL=%s\nOM_TOKEN=%s\n' "$OM_URL" "$TOKEN" >"$CONFIG_FILE"
    [ -z "$KEEP" ] || echo "$KEEP" >>"$CONFIG_FILE"
  )
fi
chown "$RUN_USER" "$CONFIG_FILE"
chmod 600 "$CONFIG_FILE"

cat >"$UNIT_FILE" <<UNIT
[Unit]
Description=OwnManagement agent
After=network-online.target
Wants=network-online.target

[Service]
User=$RUN_USER
ExecStart=$NODE_BIN $INSTALL_DIR/index.js
Restart=always
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=full
ProtectHome=read-only

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable om-agent >/dev/null 2>&1
systemctl restart om-agent
sleep 2
if systemctl is-active --quiet om-agent; then
  echo "om-agent is running as $RUN_USER. The server turns green in the app within a minute."
else
  fail "the agent did not start, see: journalctl -u om-agent -n 30"
fi
