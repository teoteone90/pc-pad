#!/usr/bin/env bash
# Installa PC Pad su Debian, Ubuntu, Mint o Kali (sessione grafica X11) e sul tablet collegato in USB.
# Uso: ./installa.sh   (da utente normale, non con sudo). Si può rilanciare senza danni.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
DIR=$PWD; SDK=$HOME/Android/Sdk; CONF=$HOME/.config/pcpad
passo() { printf '\n== %s ==\n' "$1"; }
errore() { printf '\nERRORE: %s\n' "$1" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || errore "lancia lo script senza sudo: la password viene chiesta quando serve"
command -v apt-get >/dev/null || errore "serve una distribuzione con apt (Debian, Ubuntu, Mint, Kali)"
[ "${XDG_SESSION_TYPE:-x11}" != wayland ] || errore "PC Pad funziona solo con X11: al login scegli una sessione X11/Xorg"
[ -n "${DISPLAY:-}" ] || errore "lancia lo script da un terminale del desktop"

passo "1/4 Programmi necessari"
sudo apt-get update
sudo apt-get install -y python3 python3-xlib xdotool wmctrl xclip imagemagick pulseaudio-utils \
  libgtk-3-bin xdg-utils x11-xserver-utils adb default-jdk-headless sdkmanager openssl zip

passo "2/4 Strumenti Android (accetta le licenze con y)"
if [ ! -x "$SDK/build-tools/36.0.0/aapt2" ] || [ ! -f "$SDK/platforms/android-34/android.jar" ]; then
  mkdir -p "$SDK"
  ANDROID_HOME=$SDK sdkmanager --sdk_root="$SDK" "build-tools;36.0.0" "platforms;android-34"
fi

passo "3/4 Server sul PC"
mkdir -p "$HOME/.config/systemd/user"
sed -e "s|%h/Progetti-locali/pc-pad|$DIR|" -e "s|DISPLAY=:0.0|DISPLAY=$DISPLAY|" \
    -e "s|XAUTHORITY=%h/.Xauthority|XAUTHORITY=${XAUTHORITY:-$HOME/.Xauthority}|" \
  server/pcpad.service.example > "$HOME/.config/systemd/user/pcpad.service"
systemctl --user daemon-reload
systemctl --user enable pcpad
systemctl --user restart pcpad
for _ in $(seq 20); do [ -f "$CONF/wifi.crt" ] && break; sleep 0.5; done
[ -f "$CONF/wifi.crt" ] || errore "il server non parte: guarda 'journalctl --user -u pcpad'"

passo "4/4 App sul tablet"
./build.sh
until adb devices | grep -qw device$; do
  echo "Collega il tablet col cavo USB, sbloccalo e accetta 'Consenti debug USB'."
  read -rp "Poi premi Invio (Ctrl+C per uscire)... "
done
[ "$(adb devices | grep -cw 'device$')" -eq 1 ] || errore "più dispositivi collegati: lascia solo il tablet"
adb install -r build/PCPad.apk
./abbina.sh
printf '\nFatto! Apri "PC Pad" sul tablet.\n'
