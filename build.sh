#!/usr/bin/env bash
# Compila e firma PC Pad. Uso: ./build.sh   → build/PCPad.apk
set -euo pipefail
cd "$(dirname "$0")"
SDK=$HOME/Android/Sdk; BT=$SDK/build-tools/36.0.0; JAR=$SDK/platforms/android-34/android.jar
CONF=$HOME/.config/pcpad; B=build/stage
[ -f "$CONF/token" ] || { echo "Avvia prima il server una volta (crea il token)"; exit 1; }
if [ ! -f "$CONF/signing.keystore" ]; then
  openssl rand -hex 16 > "$CONF/signing-password"; chmod 600 "$CONF/signing-password"
  keytool -genkeypair -keystore "$CONF/signing.keystore" -storepass "$(cat $CONF/signing-password)" -keypass "$(cat $CONF/signing-password)" \
    -alias pcpad -keyalg RSA -keysize 2048 -validity 9125 -dname "CN=PC Pad" >/dev/null 2>&1
  chmod 600 "$CONF/signing.keystore"
fi
rm -rf $B; mkdir -p $B/classes $B/assets
cp -r app/assets/. $B/assets/; cp "$CONF/token" $B/assets/token.txt
if [ -f "$CONF/wifi" ]; then
  [ -f "$CONF/wifi.crt" ] || { echo "Riavvia il server (systemctl --user restart pcpad) per creare il certificato Wi-Fi"; exit 1; }
  # indirizzi del PC: quelli scritti in $CONF/wifi, altrimenti gli IPv4 privati attuali
  HOSTS=$(grep -E '^[A-Za-z0-9.-]+$' "$CONF/wifi" || ip -4 -o addr show scope global | awk '$2 !~ /^(docker|lxc|br-|veth|virbr|tun|wg|tailscale|waydroid)/ {sub(/\/.*/,"",$4); print $4}')
  { openssl x509 -in "$CONF/wifi.crt" -outform DER | sha256sum | cut -d' ' -f1
    for h in $HOSTS; do echo "$h:6091"; done; } > $B/assets/wifi.txt
fi
$BT/aapt2 compile --dir app/res -o $B/res.zip
$BT/aapt2 link -o $B/base.apk --manifest app/AndroidManifest.xml -I $JAR -A $B/assets $B/res.zip --version-code 2 --version-name 1.1
javac --release 8 -Xlint:-options -cp $JAR -d $B/classes $(find app/src -name '*.java')
$BT/d8 --lib $JAR --min-api 23 --output $B $(find $B/classes -name '*.class')
(cd $B && zip -q -j base.apk classes.dex)
$BT/zipalign -f 4 $B/base.apk $B/aligned.apk
$BT/apksigner sign --ks "$CONF/signing.keystore" --ks-pass file:"$CONF/signing-password" --ks-key-alias pcpad --out build/PCPad.apk $B/aligned.apk
$BT/apksigner verify build/PCPad.apk && echo "OK: build/PCPad.apk ($(du -h build/PCPad.apk | cut -f1))"
