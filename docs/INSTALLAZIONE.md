# Installare PC Pad

Tempo: circa 15 minuti. Non serve saper programmare.

## Via più facile: fallo fare a un agente IA
Puoi usare **Claude Code**, **Codex CLI** o un altro agente che esegue comandi nel terminale **del tuo PC** (una chat nel browser non basta). Prima prepara il tablet (punto 1 qui sotto) e collegalo, poi apri l'agente in un terminale del desktop e incolla:

```text
Installa PC Pad sul mio PC e sul mio tablet Android collegato in USB.
Progetto: https://github.com/teoteone90/pc-pad

1. Leggi README.md, docs/INSTALLAZIONE.md, installa.sh, build.sh e server/pcpad_server.py e dimmi in breve cosa verrà installato.
2. Controlla i requisiti: distribuzione basata su Debian, sessione X11, spazio su disco, tablet visibile con adb. Se qualcosa non va, fermati e spiegamelo.
3. Clona il progetto in ~/pc-pad (se esiste già, aggiornalo senza cancellare nulla).
4. Esegui ./installa.sh. Quando serve la password di sudo, una conferma o un tocco sul tablet, chiedilo a me: non chiedermi di scrivere la password in chat.
5. Se un passo fallisce, trova la causa e proponi la correzione prima di cambiare altro sul sistema.
6. Verifica che il servizio pcpad sia attivo e che l'app sia sul tablet, poi chiedimi di aprirla e confermare che la spia è arancione.

Non pubblicare e non mostrare le chiavi (di firma e del PC) o l'APK. Rispondimi in italiano, in modo semplice.
```

Lascia attive le richieste di conferma dell'agente e leggi i comandi prima di approvarli. Se `sudo` non funziona dentro l'agente, esegui tu `./installa.sh` in un terminale normale.

## Cosa serve
- Un PC Linux basato su Debian (Debian, Ubuntu, Mint, Kali) con sessione grafica **X11**. Provato su Kali con XFCE. Non funziona con Wayland, Windows o macOS.
- Un tablet Android 11 o successivo (provato su Lenovo TB-X306X).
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

Lo script chiede la password del PC, fa scaricare gli strumenti Android (rispondi `y` alle licenze), avvia il server, crea l'app, la installa sul tablet e **abbina** il tablet al PC (tienilo sbloccato).

## 4. Usa il pad
Apri **PC Pad** sul tablet. La spia in alto a sinistra arancione vuol dire collegato. Il server riparte da solo a ogni accesso. Le funzioni sono spiegate nel [libretto](LIBRETTO.md).

## Uso senza cavo (Wi-Fi)
Facoltativo. Tablet e PC devono stare sulla stessa rete di casa.
```bash
./wifi.sh acceso     # ./wifi.sh spento per chiuderlo
```
Poi stacca il cavo: l'app passa da sola al Wi-Fi. Il server apre la porta 6091 agli indirizzi di rete locale, ma risponde solo al tablet abbinato. Dai al PC un IP fisso: se cambia, rilancia `./installa.sh`. Per scegliere gli indirizzi scrivili nel file `~/.config/pcpad/wifi`, uno per riga, e rilancia `./installa.sh`.

## Se qualcosa non va
| Problema | Soluzione |
|---|---|
| Lo script continua a chiedere il tablet | Cambia cavo o porta; sblocca il tablet; `adb devices` deve mostrare `device`, non `unauthorized` |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Sul tablet c'è un PC Pad firmato altrove: disinstallalo e rilancia lo script |
| «PC non raggiunto» | `systemctl --user restart pcpad`, poi `journalctl --user -u pcpad` |
| Hai reinstallato l'app o cambiato tablet | Col cavo collegato lancia `./abbina.sh` |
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
Il collegamento è cifrato e il server accetta **un solo tablet**: quello abbinato col cavo. La sua chiave privata resta nel Keystore Android e l'APK non contiene segreti (solo l'impronta del certificato e gli indirizzi del PC). Il debug USB dà al PC collegato ampio controllo del tablet: autorizza solo computer tuoi. L'abbinamento richiede Android 11 o successivo: sulle versioni più vecchie viene rifiutato, perché un'altra app potrebbe sostituire il certificato mentre lo copi.
