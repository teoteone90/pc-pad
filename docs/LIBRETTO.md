---
title: "PC Pad — libretto d'istruzioni"
subtitle: "Il tablet Lenovo M10 diventa il pad di controllo del tuo PC"
lang: it
---

# 1. Che cos'è

**PC Pad** trasforma il tablet in un pannello di controllo per il PC Kali (iMac): volume e musica, touchpad e tastiera, scorciatoie, avvio di app, gestione delle finestre e pulsanti tutti tuoi. Il tablet si collega al PC con il cavo USB oppure, se lo attivi, tramite il Wi-Fi di casa cifrato: nessun account e nessun servizio esterno.

Funziona così: l'app sul tablet mostra i pulsanti e li invia al **server PC Pad**, un piccolo programma che gira sul PC (servizio `pcpad`) ed esegue solo azioni da un elenco chiuso e controllato.

![Schermata Multimedia](img/multimedia.png)

# 2. Cosa serve

- Il tablet **Lenovo TB-X306X** con l'app **PC Pad** installata (icona arancione con i quadratini).
- Il cavo USB tra tablet e PC, con **debug USB** attivo sul tablet e autorizzato.
- Il servizio sul PC acceso (parte da solo all'accesso). Per controllarlo: `systemctl --user status pcpad`.

Non serve altro. Con il cavo, il tablet non deve essere sulla stessa rete del PC.

# 3. Primo avvio

1. Sblocca il tablet e collega il cavo USB al PC.
2. Apri **PC Pad**. L'app si mette a schermo intero in orizzontale e tiene lo schermo acceso.
3. Controlla in alto a sinistra la **spia**: arancione = collegato al PC; spenta = PC non raggiunto.
4. Il **display scuro in alto** mostra la pagina attuale, l'ultimo messaggio (per esempio «✓ Copia»), la finestra in primo piano sul PC, CPU, RAM, temperatura e l'ora.

Se compare «PC non raggiunto», vedi il capitolo *Problemi frequenti*.

# 4. Le otto pagine

Le pagine si scelgono dalla colonna a sinistra. Ogni pulsante vibra leggermente al tocco (si può spegnere in *Sistema*).

## 4.1 Multimedia

![](img/multimedia.png)

- **Fader del volume** (a sinistra): tocca o trascina. Il numero sotto è la percentuale. Diventa grigio se l'audio è muto.
- **Indietro, Play / Pausa, Avanti, Stop**: funzionano con qualsiasi lettore sul PC (Firefox, VLC, Spotify…).
- **Muto** e **Microfono muto**: la spia sul pulsante si accende quando attivi.
- **Volume − / +**: tieni premuto per ripetere.
- Il pannello grande mostra il brano in riproduzione, se il lettore lo comunica.

## 4.2 Touchpad e tastiera

![](img/touchpad.png)

| Gesto | Effetto sul PC |
|---|---|
| Un dito che si muove | Sposta il puntatore (più veloce = più lungo) |
| Un tocco | Clic sinistro |
| Doppio tocco | Doppio clic |
| Tocco e subito di nuovo giù + trascina | Trascinamento (rilascia per lasciare) |
| Tocco lungo (circa mezzo secondo) | Clic destro |
| Due dita che scorrono | Scorrimento |
| Un tocco con due dita | Clic destro |

- La **striscia a destra** del pad scorre su e giù con un dito.
- I tre pulsanti a destra sono **clic sinistro, centrale e destro**; puoi tenerne premuto uno e muovere il puntatore con l'altro dito per trascinare.
- **Tastiera**: apre il campo di scrittura e la tastiera del tablet. Ciò che scrivi arriva **subito** nella finestra attiva del PC (accenti compresi). Sotto il campo ci sono ⌫, Invio, Esc, Tab, le frecce, Canc, Home e Fine.
- **Ctrl, Alt, Shift, Super**: toccali per attivarli (si accende la spia), poi tocca una lettera: parte la combinazione (per esempio Ctrl + C). Si disattivano da soli dopo l'uso.

## 4.3 Scorciatoie

Circa quaranta combinazioni pronte, a gruppi: **Modifica** (copia, incolla, taglia, annulla, ripeti, seleziona tutto), **Documento e pagina** (salva, trova, stampa, aggiorna, schermo intero, zoom), **Browser** (schede, barra indirizzi, indietro/avanti), **Finestre e desktop** (cambia finestra, chiudi, desktop successivo/precedente, menu, stampa schermo), **Testo** (inizio/fine riga, parole, cancella, invio, Esc, Tab). Scorri la pagina per vederle tutte.

![](img/scorciatoie.png)

## 4.4 App

Elenco delle app installate sul PC. In alto: il campo **Cerca** (scrivi per filtrare) e tre filtri: **App** (quelle di uso comune, con le preferite per prime), **Impostazioni** e **Strumenti Kali**. Tocca un'app per avviarla sul PC.

## 4.5 Terminale

![Terminale](img/terminale.png)

La pagina **Terminale** apre sul PC un terminale con la CLI scelta (Claude Code, Codex, Gemini, Hermes e le altre installate) e offre i tasti per rispondere: frecce, Invio, Esc, numeri, Ctrl+C. Per scrivere usa la tastiera della pagina Touchpad. Per l'uso senza cavo vedi [Installazione](INSTALLAZIONE.md#uso-senza-cavo-wi-fi).

## 4.6 Finestre

- A sinistra, le **finestre aperte**: tocca il titolo per portarla in primo piano; tocca ✕ per chiuderla (chiede conferma).
- A destra, i comandi per la **finestra attiva**: Ingrandisci, Riduci, Cambia, Chiudi, e **Mostra / nascondi desktop**.
- Sotto, i **desktop virtuali**: tocca il numero per passare a quel desktop (la spia indica quello attuale).

## 4.7 Il mio pad

![](img/mio-pad.png)

Qui crei i **tuoi pulsanti**. Sono salvati sul PC e restano anche se reinstalli l'app.

1. Tocca **Modifica pulsanti**, poi **＋ Aggiungi** (oppure tocca un pulsante esistente per cambiarlo).
2. Scrivi il **nome**, scegli **icona** e **colore**.
3. Scegli l'**azione**:
   - **Scorciatoia**: attiva i modificatori (Ctrl, Alt, Maiusc, Super) e scrivi il tasto, oppure scegli un tasto speciale dall'elenco. «Invierà: …» mostra la combinazione finale.
   - **Testo**: scrive un testo fisso (fino a 500 caratteri), ad esempio una firma.
   - **App**: avvia un'app scelta dall'elenco.
   - **Sito**: apre un indirizzo `http://` o `https://` nel browser.
   - **Multimedia**: play/pausa, avanti, indietro, stop.
4. **Prova** esegue l'azione subito senza salvare. **Salva** conferma. **Elimina** toglie il pulsante.
5. Tocca **Fine modifica**. Fuori dalla modifica, un tocco usa il pulsante e un **tocco lungo** apre la modifica.

Si possono creare fino a 60 pulsanti.

## 4.8 Sistema

![](img/sistema.png)

- **Misure**: processore, memoria, disco, temperatura massima e tempo di accensione del PC.
- **Blocca schermo** (chiede conferma), **Spegni schermo**, **Schermata** (salva una PNG in `~/Immagini/Pad`).
- **Appunti del PC**: scrivi un testo e **Invia agli appunti** lo mette negli appunti del PC; **Leggi appunti del PC** porta sul tablet ciò che hai copiato sul PC (primi 4000 caratteri); **Incolla sul PC** preme Ctrl + V.
- **Preferenze**: vibrazione, scorrimento naturale (il contenuto segue le dita) e velocità del puntatore.

# 5. Sicurezza: cosa può e cosa non può fare

- Di norma il server ascolta **solo sul PC stesso** (`127.0.0.1`) e il tablet lo raggiunge attraverso il cavo USB. Se attivi il Wi-Fi apre anche la porta 6091 alla rete locale. Il collegamento è sempre cifrato e il PC accetta **solo il tablet abbinato**, con una chiave che non può uscire dal tablet.
- Esegue **solo azioni di un elenco chiuso**: tasti, testo, app installate, indirizzi web, volume, finestre, blocco/spegnimento schermo, screenshot, appunti. **Non esegue comandi liberi.**
- **Spegni, Riavvia ed Esci non esistono**, volutamente: il PC fa anche da server dei dischi per altri computer di casa.
- Se reinstalli l'app o cambi tablet, collega il cavo e lancia `./abbina.sh`: il tablet precedente non entra più.
- Il Wi-Fi si accende e si spegne con `./wifi.sh`.

# 6. Problemi frequenti

| Sintomo | Cosa fare |
|---|---|
| «PC non raggiunto», spia spenta | Controlla il cavo USB; sul tablet verifica che il debug USB sia attivo e autorizzato (`adb devices` sul PC deve mostrare «device»); poi `systemctl --user restart pcpad`. L'app riprova da sola ogni due secondi. |
| Il tablet è bloccato dopo un po' | Lo schermo del tablet si spegne come sempre: sbloccalo e l'app riprende. |
| La tastiera si chiude quando tocco un tasto | Usa i tasti della barra sotto il campo (non chiudono la tastiera); il tasto «Indietro» del tablet la chiude. |
| Il puntatore è troppo veloce/lento | *Sistema → Velocità del puntatore*. |
| Lo scorrimento va al contrario | *Sistema → Scorrimento naturale*. |
| Un'app non compare in «App» | Cerca per nome nel campo di ricerca; i filtri Impostazioni e Strumenti Kali contengono le altre. |
| Il blocco schermo non risponde | Il PC deve avere `xflock4` (XFCE). |

# 7. Per chi vuole modificare l'app

Il progetto sta in `~/Progetti-locali/pc-pad` (e su GitHub).

- `server/pcpad_server.py`: il server (solo libreria standard Python + `python3-xlib`).
- `app/`: app Android (WebView + ponte Java) e interfaccia in `app/assets`.
- `./build.sh` compila e firma `build/PCPad.apk`; `adb install -r build/PCPad.apk` lo installa.
- `python3 -m pytest tests -q` esegue i test (72, anche su display virtuale).
- Il servizio utente è `~/.config/systemd/user/pcpad.service`.
