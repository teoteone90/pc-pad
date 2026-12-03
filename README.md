# PC Pad

Trasforma un tablet Android (provato su Lenovo TB-X306X) in un **pad di controllo USB o Wi-Fi** per un PC Linux/X11 (XFCE): volume e multimedia, touchpad e tastiera, scorciatoie, avvio app, gestione finestre, CLI nel terminale (anche via Wi-Fi cifrato), pulsanti personalizzabili, appunti e screenshot.

![Multimedia](docs/img/multimedia.png)

- **App Android** (`app/`): WebView a schermo intero con l'interfaccia dentro l'APK e un ponte Java verso il PC. Nessuna libreria esterna, nessun permesso oltre a INTERNET e VIBRATE.
- **Server PC** (`server/pcpad_server.py`): Python (libreria standard + `python3-xlib`), ascolta su `127.0.0.1:6090`, raggiunto dal tablet con `adb reverse` via cavo USB; il [Wi-Fi](docs/INSTALLAZIONE.md#uso-senza-cavo-wi-fi) è facoltativo (porta 6091).
- **Sicurezza**: collegamento sempre cifrato (TLS), anche via cavo; il server accetta solo il tablet abbinato, la cui chiave privata resta nel Keystore Android. Azioni da elenco chiuso (nessun comando libero; si possono però aprire terminali e CLI di un elenco fisso, e scriverci come con una tastiera), URL solo http/https, app solo da `.desktop` installati. Nessuna azione di spegnimento/riavvio.

Istruzioni per l'uso: [docs/LIBRETTO.md](docs/LIBRETTO.md) (PDF: [docs/LIBRETTO.pdf](docs/LIBRETTO.pdf)).

## Installazione rapida
Guida passo passo: **[docs/INSTALLAZIONE.md](docs/INSTALLAZIONE.md)**. Puoi anche farlo installare a un agente IA (Claude Code, Codex o altri): [prompt da copiare](docs/INSTALLAZIONE.md#via-più-facile-fallo-fare-a-un-agente-ia).

In breve, con il debug USB attivo e il tablet collegato:
```bash
git clone https://github.com/teoteone90/pc-pad.git ~/pc-pad
cd ~/pc-pad && ./installa.sh
```

Il tablet si abbina col cavo (`./abbina.sh`, già incluso in `installa.sh`). Il Wi-Fi si accende e spegne con `./wifi.sh`.

**Aggiorni da 1.0 o 1.1?** Esegui `git pull && ./installa.sh`: le versioni precedenti usavano un token che altre app del tablet potevano leggere o intercettare. Poi puoi cancellare `~/.config/pcpad/token`.

## Test
```bash
python3 -m pytest tests -q               # 72 test; l'integrazione usa Xvfb (:97)
```

## Licenza

Codice sotto licenza [MIT](LICENSE). I font JetBrains Mono hanno la propria licenza: vedi `app/assets/fonts/LICENSE.txt`.
