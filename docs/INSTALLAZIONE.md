# Installare PC Pad

Tempo: circa 15 minuti. Non serve saper programmare.

## Cosa serve
- Un PC Linux basato su Debian (Debian, Ubuntu, Mint, Kali) con sessione grafica **X11**. Provato su Kali con XFCE. Non funziona con Wayland, Windows o macOS.
- Un tablet Android 6 o successivo (provato su Lenovo TB-X306X).
- Un cavo USB **che trasporta dati** (alcuni caricano soltanto).
- Internet e la password di amministratore del PC.

## 1. Prepara il tablet (una volta sola)
1. **Impostazioni → Informazioni sul tablet** e tocca **7 volte** «Numero build».
2. **Impostazioni → Sistema → Opzioni sviluppatore** e attiva **Debug USB**.
3. Collega il tablet al PC, sbloccalo e, quando compare «Consenti debug USB?», spunta «Consenti sempre» e tocca **OK**.

I nomi dei menu cambiano un po' da una marca all'altra.

## 2. Scarica il progetto
Scegli una cartella che non sposterai più, perché il server gira da lì. Apri un terminale e incolla:

```bash
sudo apt-get update && sudo apt-get install -y git
git clone https://github.com/teoteone90/pc-pad.git ~/pc-pad
```

In alternativa scarica lo [ZIP](https://github.com/teoteone90/pc-pad/archive/refs/heads/main.zip) ed estrailo.

## 3. Installa
```bash
cd ~/pc-pad
./installa.sh
```

(Con lo ZIP la cartella si chiama `pc-pad-main`.)

Lo script chiede la password del PC, fa scaricare gli strumenti Android (rispondi `y` alle licenze), avvia il server, crea l'app e la installa sul tablet.

## 4. Usa il pad
Apri **PC Pad** sul tablet. La spia in alto a sinistra arancione vuol dire collegato. Il server riparte da solo a ogni accesso. Le funzioni sono spiegate nel [libretto](LIBRETTO.md).

## Se qualcosa non va
| Problema | Soluzione |
|---|---|
| Lo script continua a chiedere il tablet | Cambia cavo o porta; sblocca il tablet; `adb devices` deve mostrare `device`, non `unauthorized` |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Sul tablet c'è un PC Pad firmato altrove: disinstallalo e rilancia lo script |
| «PC non raggiunto» | `systemctl --user restart pcpad`, poi `journalctl --user -u pcpad` |
| Hai spostato la cartella | Rilancia `./installa.sh` dalla nuova posizione |

## Aggiornare
`cd ~/pc-pad && git pull && ./installa.sh`

## Disinstallare
```bash
systemctl --user disable --now pcpad
rm ~/.config/systemd/user/pcpad.service
adb uninstall it.teo.pcpad
rm -rf ~/.config/pcpad ~/pc-pad
```

## Una nota di sicurezza
L'app che crei contiene la chiave che comanda **il tuo** PC: non passare il file APK ad altri. Chi vuole PC Pad deve seguire questa guida sul proprio computer. Il debug USB dà al PC collegato ampio controllo del tablet: autorizza solo computer tuoi.
