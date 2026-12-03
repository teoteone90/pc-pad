#!/usr/bin/env bash
# Abbina il tablet (collegato col cavo) a questo PC. Da quel momento il server accetta solo lui.
# La chiave privata resta nel tablet: qui arriva soltanto il certificato pubblico.
set -euo pipefail
CONF=$HOME/.config/pcpad
F=/sdcard/Android/data/it.teo.pcpad/files/client.pem
mkdir -p "$CONF"
# il certificato passa dalla cartella dell'app su /sdcard: solo da Android 11 le altre app non possono scriverci
SDK=$(adb shell getprop ro.build.version.sdk | tr -dc 0-9)
[ "${SDK:-0}" -ge 30 ] || { echo "Abbinamento non sicuro prima di Android 11: tablet non abbinato"; exit 1; }
adb shell am start -n it.teo.pcpad/.MainActivity >/dev/null
for _ in $(seq 20); do adb shell "[ -s $F ]" && break; sleep 0.5; done
adb pull "$F" "$CONF/client.pem.nuovo" >/dev/null
# un solo certificato, riscritto da openssl: nel file di fiducia non entra altro
[ "$(grep -c -- '-----BEGIN' "$CONF/client.pem.nuovo")" -eq 1 ] &&
  openssl x509 -in "$CONF/client.pem.nuovo" -out "$CONF/client.pem.pulito" || { echo "Certificato del tablet non valido"; exit 1; }
mv "$CONF/client.pem.pulito" "$CONF/client.pem"
rm "$CONF/client.pem.nuovo"
systemctl --user restart pcpad
echo "Tablet abbinato."
