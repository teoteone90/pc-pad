#!/usr/bin/env bash
# Abbina il tablet (collegato col cavo) a questo PC. Da quel momento il server accetta solo lui.
# La chiave privata resta nel tablet: qui arriva soltanto il certificato pubblico.
set -euo pipefail
CONF=$HOME/.config/pcpad
F=/sdcard/Android/data/it.teo.pcpad/files/client.pem
mkdir -p "$CONF"
adb shell am start -n it.teo.pcpad/.MainActivity >/dev/null
for _ in $(seq 20); do adb shell "[ -s $F ]" && break; sleep 0.5; done
adb pull "$F" "$CONF/client.pem.nuovo" >/dev/null
openssl x509 -in "$CONF/client.pem.nuovo" -noout || { echo "Certificato del tablet non valido"; exit 1; }
mv "$CONF/client.pem.nuovo" "$CONF/client.pem"
systemctl --user restart pcpad
echo "Tablet abbinato."
