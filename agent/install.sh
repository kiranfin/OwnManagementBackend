#!/usr/bin/env bash
# Installs, updates or removes om-agent on this server.
#   Connect:  curl -fsSL __OM_URL__/api/agent/i/<code> | sudo bash        (the app shows this command)
#   Update:   curl -fsSL __OM_URL__/api/agent/install.sh | sudo bash      (keeps the connection)
#   Remove:   curl -fsSL __OM_URL__/api/agent/install.sh | sudo bash -s -- --remove
# The agent runs as its own system user "om-agent". Node.js 20 or newer is downloaded into /opt/om-agent/node when the
# server has none.
set -euo pipefail

OM_URL="__OM_URL__"
OM_CODE="__OM_CODE__"
INSTALL_DIR="/opt/om-agent"
NODE_DIR="$INSTALL_DIR/node"
CONFIG_DIR="/etc/om-agent"
CONFIG_FILE="$CONFIG_DIR/agent.env"
UNIT_FILE="/etc/systemd/system/om-agent.service"
AGENT_USER="om-agent"
MIN_NODE_MAJOR=20
NODE_DOWNLOAD="https://nodejs.org/dist/latest-v22.x"
START_WAIT_SECONDS=20

TMP_DIR=""
cleanup() {
  [ -z "$TMP_DIR" ] || rm -rf "$TMP_DIR"
}
trap cleanup EXIT

fail() {
  echo "om-agent: $*" >&2
  exit 1
}

# Tells the app why this stopped, so its checklist shows the reason instead of waiting. Best effort: a missing curl or a
# backend that is not reachable must not hide the real error, and only a connect command (with a code) reports anything.
report_fail() {
  [ -n "$OM_CODE" ] || return 0
  curl -fsS -m 10 -X POST -H "Content-Type: application/json" \
    -d "{\"code\":\"$OM_CODE\",\"stage\":\"failed\",\"reason\":\"$1\"}" \
    "$OM_URL/api/agent/progress" >/dev/null 2>&1 || true
}

# fail with a reason key for the app: die <key> <message>
die() {
  report_fail "$1"
  shift
  fail "$@"
}

[ "$(id -u)" -eq 0 ] || die no_root "Bitte mit sudo ausführen."
[ "$(uname -s)" = "Linux" ] || die not_linux "Der Agent läuft nur auf Linux."
command -v systemctl >/dev/null 2>&1 || die no_systemd "Der Agent braucht systemd (systemctl wurde nicht gefunden)."

if [ "${1:-}" = "--remove" ]; then
  systemctl disable --now om-agent 2>/dev/null || true
  rm -f "$UNIT_FILE"
  rm -rf "$INSTALL_DIR" "$CONFIG_DIR"
  systemctl daemon-reload
  if id "$AGENT_USER" >/dev/null 2>&1; then
    userdel "$AGENT_USER" 2>/dev/null || echo "om-agent: Der Benutzer $AGENT_USER konnte nicht gelöscht werden, bitte von Hand entfernen."
  fi
  echo "om-agent wurde entfernt. Den Server in der App kannst du jetzt löschen."
  exit 0
fi

if [ -z "$OM_CODE" ] && [ ! -f "$CONFIG_FILE" ]; then
  fail "Dieser Server ist noch nicht verbunden. Kopiere den Befehl aus der App (Server > Server verbinden)."
fi

# A Node that the agent user can run: found on the server, or the one this script downloaded before.
usable_node() {
  local candidate major
  for candidate in "$NODE_DIR/bin/node" "$(command -v node || true)"; do
    [ -n "$candidate" ] && [ -x "$candidate" ] || continue
    # The unit hides /home and /root from the agent, so a Node installed there would not start.
    case "$candidate" in /home/* | /root/*) continue ;; esac
    major="$("$candidate" -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
    if [ "$major" -ge "$MIN_NODE_MAJOR" ]; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

download_node() {
  local arch line expected file actual
  case "$(uname -m)" in
    x86_64 | amd64) arch="x64" ;;
    aarch64 | arm64) arch="arm64" ;;
    armv7l) arch="armv7l" ;;
    *) die unsupported_arch "Für die Prozessor-Architektur $(uname -m) gibt es kein Node.js zum Herunterladen. Installiere Node.js $MIN_NODE_MAJOR oder neuer und führe den Befehl noch einmal aus." ;;
  esac

  echo "Node.js $MIN_NODE_MAJOR oder neuer fehlt, lade Node.js 22 herunter (nur für den Agenten)"
  TMP_DIR="$(mktemp -d)"
  curl -fsSL "$NODE_DOWNLOAD/SHASUMS256.txt" -o "$TMP_DIR/SHASUMS256.txt" || die node_download "Node.js konnte nicht von nodejs.org geladen werden."
  line="$(grep -E "  node-v[0-9.]+-linux-$arch\.tar\.gz\$" "$TMP_DIR/SHASUMS256.txt" || true)"
  [ -n "$line" ] || die node_download "Für $arch fand sich kein Node.js in der Prüfsummenliste von nodejs.org."
  expected="${line%% *}"
  file="${line##* }"

  curl -fsSL "$NODE_DOWNLOAD/$file" -o "$TMP_DIR/$file" || die node_download "Node.js konnte nicht von nodejs.org geladen werden."
  actual="$(sha256sum "$TMP_DIR/$file" | cut -d' ' -f1)"
  [ "$actual" = "$expected" ] || die node_download "Die Prüfsumme von Node.js stimmt nicht, es wurde nichts installiert."

  rm -rf "$NODE_DIR"
  mkdir -p "$NODE_DIR"
  tar -xzf "$TMP_DIR/$file" -C "$NODE_DIR" --strip-components=1
  "$NODE_DIR/bin/node" -v >/dev/null 2>&1 || die node_unusable "Das heruntergeladene Node.js läuft auf diesem System nicht (zu altes Linux?). Installiere Node.js $MIN_NODE_MAJOR oder neuer selbst."
}

NODE_BIN="$(usable_node || true)"
if [ -z "$NODE_BIN" ]; then
  download_node
  NODE_BIN="$NODE_DIR/bin/node"
fi

if ! id "$AGENT_USER" >/dev/null 2>&1; then
  command -v useradd >/dev/null 2>&1 || die user_create "useradd wurde nicht gefunden, der Benutzer $AGENT_USER kann nicht angelegt werden."
  useradd --system --no-create-home --shell "$(command -v nologin || echo /usr/sbin/nologin)" "$AGENT_USER" || die user_create "Der Benutzer $AGENT_USER konnte nicht angelegt werden."
fi

echo "Lade den Agenten von $OM_URL"
mkdir -p "$INSTALL_DIR"
rm -f "$INSTALL_DIR"/*.js
curl -fsSL "$OM_URL/api/agent/bundle" | "$NODE_BIN" -e '
const fs = require("fs");
let data = "";
process.stdin.on("data", (chunk) => (data += chunk)).on("end", () => {
  const bundle = JSON.parse(data);
  for (const [name, content] of Object.entries(bundle.files)) {
    if (!/^[a-z0-9-]+\.js$/.test(name)) throw new Error("unexpected file " + name);
    fs.writeFileSync(process.argv[1] + "/" + name, content);
  }
  console.log("om-agent " + bundle.version + " installiert");
});
' "$INSTALL_DIR" || die bundle_download "Der Agent konnte nicht von $OM_URL geladen werden."
chmod 755 "$INSTALL_DIR"
chmod 644 "$INSTALL_DIR"/*.js

SERVER_NAME=""
if [ -n "$OM_CODE" ]; then
  # Runs as root, before the service exists, so a wrong or expired command shows up right here in the terminal.
  SERVER_NAME="$(OM_AGENT_ENV="$CONFIG_FILE" "$NODE_BIN" "$INSTALL_DIR/index.js" enroll "$OM_URL" "$OM_CODE" </dev/null)" || {
    report_fail enroll_failed
    exit 1
  }
fi
chown "$AGENT_USER" "$CONFIG_FILE"
chmod 755 "$CONFIG_DIR"
chmod 600 "$CONFIG_FILE"

cat >"$UNIT_FILE" <<UNIT
[Unit]
Description=OwnManagement agent
After=network-online.target
Wants=network-online.target

[Service]
User=$AGENT_USER
ExecStart=$NODE_BIN $INSTALL_DIR/index.js
Restart=always
RestartSec=5
# Needed to see which process listens on a port (/proc/<pid>/fd of other users) for "Prozess läuft nicht".
AmbientCapabilities=CAP_SYS_PTRACE CAP_DAC_READ_SEARCH
CapabilityBoundingSet=CAP_SYS_PTRACE CAP_DAC_READ_SEARCH
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable om-agent >/dev/null 2>&1
systemctl restart om-agent

waited=0
until systemctl is-active --quiet om-agent; do
  waited=$((waited + 1))
  [ "$waited" -le "$START_WAIT_SECONDS" ] || die service_not_active "Der Agent startet nicht. Details: journalctl -u om-agent -n 30"
  sleep 1
done
# A crash right after the start shows up as "activating (auto-restart)", so look once more.
sleep 3
systemctl is-active --quiet om-agent || die service_not_active "Der Agent startet nicht. Details: journalctl -u om-agent -n 30"

if [ -n "$SERVER_NAME" ]; then
  echo "Verbunden als $SERVER_NAME. Du kannst die App wieder öffnen."
else
  echo "om-agent ist aktualisiert und läuft."
fi
