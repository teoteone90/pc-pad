#!/usr/bin/env bash
# Accende o spegne il Wi-Fi di PC Pad. Uso: ./wifi.sh [acceso|spento]   (senza argomento: inverte)
set -euo pipefail
CONF=$HOME/.config/pcpad
mkdir -p "$CONF"
if [ -f "$CONF/wifi" ]; then ora=acceso; else ora=spento; fi
voluto=${1:-$([ $ora = acceso ] && echo spento || echo acceso)}
case $voluto in
  acceso) [ -f "$CONF/wifi" ] || { if [ -f "$CONF/wifi.off" ]; then mv "$CONF/wifi.off" "$CONF/wifi"; else touch "$CONF/wifi"; fi; } ;;
  spento) [ ! -f "$CONF/wifi" ] || mv "$CONF/wifi" "$CONF/wifi.off" ;;
  *) echo "Uso: $0 [acceso|spento]"; exit 1 ;;
esac
systemctl --user restart pcpad
echo "Wi-Fi PC Pad: $voluto"
if command -v notify-send >/dev/null; then notify-send "PC Pad" "Wi-Fi $voluto" || true; fi
