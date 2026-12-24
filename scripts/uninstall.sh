#!/usr/bin/env bash
# Removes PuttLuck installed by scripts/install.sh.
#
# Usage: sudo scripts/uninstall.sh [--purge] [-n]
#   --purge       also delete the configuration and TLS files
#                 (/etc/puttluck), the data with scores and shared courses
#                 (/var/lib/puttluck), the Let's Encrypt deploy hook
#                 and the system user. Without it they are kept.
#   -n, --dry-run print what would be done
#   -h, --help    this help
set -euo pipefail

root=$(cd "$(dirname "$0")/.." && pwd)
usage() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; }
purge=0 dry=0
while [ $# -gt 0 ]; do
  case "$1" in
    --purge) purge=1 ;;
    -n|--dry-run) dry=1 ;;
    -h|--help) usage; exit 0 ;;
    *) usage >&2; exit 2 ;;
  esac
  shift
done
run() {
  if [ "$dry" -eq 1 ]; then echo "+ $*"; else "$@"; fi
}
[ "$dry" -eq 1 ] || [ "$(id -u)" -eq 0 ] || { echo "uninstall: run as root (sudo)" >&2; exit 1; }

units=(puttluck.service puttluck-certs-reload.path puttluck-certs-reload.service)
if [ -d /run/systemd/system ]; then
  run systemctl disable --now puttluck-certs-reload.path puttluck.service 2>/dev/null || true
fi
for u in "${units[@]}"; do run rm -f "/etc/systemd/system/$u"; done
if [ -d /run/systemd/system ]; then run systemctl daemon-reload; fi

run rm -f /usr/local/bin/puttluck
run rm -rf /usr/local/share/doc/puttluck

if command -v semodule >/dev/null && semodule -l 2>/dev/null | grep -qw puttluck; then
  run "$root/deploy/selinux/build.sh" --remove
fi
if [ -f /etc/apparmor.d/usr.local.bin.puttluck ]; then
  if command -v apparmor_parser >/dev/null; then
    run apparmor_parser -R /etc/apparmor.d/usr.local.bin.puttluck 2>/dev/null || true
  fi
  run rm -f /etc/apparmor.d/usr.local.bin.puttluck
fi

if [ "$purge" -eq 1 ]; then
  run rm -rf /etc/puttluck /var/lib/puttluck
  run rm -f /etc/letsencrypt/renewal-hooks/deploy/puttluck.sh
  if getent passwd puttluck >/dev/null; then run userdel puttluck; fi
  if getent group puttluck >/dev/null; then run groupdel puttluck 2>/dev/null || true; fi
  echo "PuttLuck removed, including configuration, data and the system user."
  echo "A Let's Encrypt certificate, if any, remains in /etc/letsencrypt (certbot delete --cert-name DOMAIN)."
else
  echo "PuttLuck removed. Kept: /etc/puttluck (configuration, TLS) and"
  echo "/var/lib/puttluck (scores, courses), and the user puttluck. Use --purge to delete them."
fi
