#!/usr/bin/env bash
# Builds and installs the PuttLuck SELinux policy module, labels the
# game port and the installed files.
#
# Usage: sudo deploy/selinux/build.sh [-p PORT]... [--build-only [-o FILE]] [--remove]
#   -p PORT       tcp port(s) to label puttluck_port_t (repeatable;
#                 default 8098). Ports 80 and 443 are http_port_t already
#                 and allowed by the module.
#   --build-only  compile the module only, do not install it
#   -o FILE       where --build-only writes it (default ./puttluck.pp)
#   --remove      remove the module and the port labels
#   -h, --help    this help
#
# Requires selinux-policy-devel (Fedora/RHEL) or selinux-policy-dev (Debian),
# and policycoreutils(-python-utils) for semanage.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd)

usage() { awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"; }
ports=() build_only=0 remove=0 out=./puttluck.pp
while [ $# -gt 0 ]; do
  case "$1" in
    -p) [ $# -ge 2 ] || { usage >&2; exit 2; }; ports+=("$2"); shift ;;
    --build-only) build_only=1 ;;
    -o) [ $# -ge 2 ] || { usage >&2; exit 2; }; out=$2; shift ;;
    --remove) remove=1 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done
[ ${#ports[@]} -gt 0 ] || ports=(8098)
for p in "${ports[@]}"; do
  if ! [[ "$p" =~ ^[0-9]{1,5}$ ]] || [ "$p" -lt 1 ] || [ "$p" -gt 65535 ]; then
    echo "invalid port: $p" >&2
    exit 2
  fi
done

if [ "$remove" -eq 1 ]; then
  for p in "${ports[@]}"; do semanage port -d -t puttluck_port_t -p tcp "$p" 2>/dev/null || true; done
  semodule -r puttluck 2>/dev/null || true
  echo "SELinux module puttluck removed."
  exit 0
fi

makefile=/usr/share/selinux/devel/Makefile
if ! command -v make >/dev/null || [ ! -f "$makefile" ]; then
  echo "error: SELinux policy development files not found ($makefile)." >&2
  echo "       Install selinux-policy-devel (Fedora/RHEL) or selinux-policy-dev (Debian)." >&2
  exit 1
fi

if [ "$build_only" -eq 0 ] && [ "$(id -u)" -ne 0 ]; then
  echo "run as root to install the module (or use --build-only)" >&2
  exit 1
fi

# build in a scratch directory, so the source tree stays clean
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp "$src/puttluck.te" "$src/puttluck.fc" "$src/puttluck.if" "$work/"
make -C "$work" -f "$makefile" puttluck.pp
if [ "$build_only" -eq 1 ]; then
  cp "$work/puttluck.pp" "$out"
  echo "built $out"
  exit 0
fi
semodule -i "$work/puttluck.pp"

for p in "${ports[@]}"; do
  case "$p" in 80|443) continue ;; esac  # http_port_t
  if ! semanage port -a -t puttluck_port_t -p tcp "$p" 2>/dev/null; then
    # already defined (by us or another type): re-label it
    semanage port -m -t puttluck_port_t -p tcp "$p"
  fi
done

for path in /usr/local/bin/puttluck /etc/puttluck /var/lib/puttluck; do
  if [ -e "$path" ]; then restorecon -RF "$path"; fi
done
for unit in /etc/systemd/system/puttluck*; do
  if [ -e "$unit" ]; then restorecon -F "$unit"; fi
done

cat <<MSG
SELinux module puttluck installed; tcp port(s) ${ports[*]} labelled.
Check:
  semodule -l | grep puttluck
  semanage port -l | grep puttluck
  ps -eZ | grep puttluck            (should show puttluck_t)
  ausearch -m AVC -ts recent -c puttluck
MSG
