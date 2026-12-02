# PC Pad

Trasforma un tablet Android (provato su Lenovo TB-X306X) in un **pad di controllo USB** per un PC Linux/X11 (XFCE): volume e multimedia, touchpad e tastiera, scorciatoie, avvio app, gestione finestre, pulsanti personalizzabili, appunti e screenshot.

![Multimedia](docs/img/multimedia.png)

- **App Android** (`app/`): WebView a schermo intero con l'interfaccia dentro l'APK e un ponte Java verso il PC. Nessuna libreria esterna, nessun permesso oltre a INTERNET e VIBRATE.
- **Server PC** (`server/pcpad_server.py`): Python (libreria standard + `python3-xlib`), ascolta solo su `127.0.0.1:6090`; il tablet lo raggiunge con `adb reverse` via cavo USB.
- **Sicurezza**: token casuale per ogni richiesta, azioni da elenco chiuso (nessuna shell), URL solo http/https, app solo da `.desktop` installati. Nessuna azione di spegnimento/riavvio.

Istruzioni per l'uso: [docs/LIBRETTO.md](docs/LIBRETTO.md) (PDF: [docs/LIBRETTO.pdf](docs/LIBRETTO.pdf)).

## Installazione rapida
Guida passo passo: **[docs/INSTALLAZIONE.md](docs/INSTALLAZIONE.md)**. Puoi anche farlo installare a un agente IA (Claude Code, Codex o altri): [prompt da copiare](docs/INSTALLAZIONE.md#via-più-facile-fallo-fare-a-un-agente-ia).

In breve, con il debug USB attivo e il tablet collegato:
```bash
git clone https://github.com/teoteone90/pc-pad.git ~/pc-pad
cd ~/pc-pad && ./installa.sh
```

Il token si genera al primo avvio del server in `~/.config/pcpad/token` e `build.sh` lo copia nell'APK: ricompila l'app se lo rigeneri.

## Test
```bash
python3 -m pytest tests -q               # 70 test; l'integrazione usa Xvfb (:97)
```

## Licenza

Codice sotto licenza [MIT](LICENSE). I font JetBrains Mono hanno la propria licenza: vedi `app/assets/fonts/LICENSE.txt`.
