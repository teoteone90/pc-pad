#!/usr/bin/env python3
"""PC Pad — server sul PC che esegue i comandi inviati dal tablet.

Solo libreria standard + python3-xlib. Ascolta su 127.0.0.1 (il tablet lo
raggiunge con `adb reverse`) e, solo se esiste il file CONF_DIR/wifi, anche in
rete locale con TLS. Nessun comando libero: ogni
azione passa da `validate_action`, che accetta solo un elenco chiuso.
"""
import hmac
import ipaddress
import json
import os
import re
import secrets
import shlex
import shutil
import ssl
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

VERSION = "1.1"
PORT = int(os.environ.get("PCPAD_PORT", "6090"))
CONF_DIR = Path(os.environ.get("PCPAD_CONF", Path.home() / ".config" / "pcpad"))
SHOT_DIR = Path(os.environ.get("PCPAD_SHOTS", Path.home() / "Immagini" / "Pad"))
APP_DIRS = [Path("/usr/share/applications"), Path("/usr/local/share/applications"),
            Path.home() / ".local/share/applications",
            Path("/var/lib/flatpak/exports/share/applications"),
            Path.home() / ".local/share/flatpak/exports/share/applications"]
MAX_BODY = 16384
MAX_PADS = 60

# ---------------------------------------------------------------- token
def load_token():
    CONF_DIR.mkdir(parents=True, exist_ok=True)
    f = CONF_DIR / "token"
    if not f.exists():
        fd = os.open(f, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
        with os.fdopen(fd, "w") as fh:
            fh.write(secrets.token_hex(16))
    return f.read_text().strip()

# ---------------------------------------------------------------- tasti
MODS = {"ctrl", "alt", "shift", "super"}
NAMED = {"Return", "Escape", "Tab", "BackSpace", "Delete", "Insert", "Up", "Down", "Left", "Right",
         "Home", "End", "Page_Up", "Page_Down", "space", "Print", "Menu", "comma", "period",
         "minus", "plus", "equal", "slash", "backslash", "semicolon", "apostrophe",
         "bracketleft", "bracketright", "grave",
         "XF86AudioPlay", "XF86AudioNext", "XF86AudioPrev", "XF86AudioStop",
         "XF86AudioRaiseVolume", "XF86AudioLowerVolume", "XF86AudioMute"}
FKEYS = {f"F{i}" for i in range(1, 13)}
KEY_RE = re.compile(r"^[A-Za-z0-9]$")


def valid_combo(combo):
    if not isinstance(combo, str) or not combo or len(combo) > 60:
        return False
    parts = combo.split("+") if combo != "+" else ["plus"]
    # "ctrl++" non è ammesso: usare ctrl+plus
    if any(p == "" for p in parts):
        return False
    *mods, key = parts
    if len(set(mods)) != len(mods) or any(m not in MODS for m in mods):
        return False
    return bool(KEY_RE.match(key) or key in NAMED or key in FKEYS)


def clean_text(text):
    if not isinstance(text, str):
        raise ValueError("testo non valido")
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    if len(text) > 500:
        raise ValueError("testo troppo lungo (max 500)")
    for ch in text:
        if ch != "\n" and (ord(ch) < 32 or ord(ch) == 127):
            raise ValueError("carattere non ammesso")
    return text


# ---------------------------------------------------------------- azioni
SIMPLE = {
    "media": {"play_pause": "XF86AudioPlay", "next": "XF86AudioNext", "prev": "XF86AudioPrev",
              "stop": "XF86AudioStop"},
}
WINDOW_OPS = {"maximize", "minimize", "close", "next", "prev", "show_desktop"}
SYSTEM_OPS = {"lock", "screen_off", "screenshot"}
VOLUME_OPS = {"mute", "mic_mute"}

# CLI avviabili dal tablet: elenco chiuso (id, nome, icona, programma, comando).
CLIS = [
    ("claude", "Claude Code", "🟠", "claude", "command claude"),
    ("codex", "Codex", "🟢", "codex", "codex"),
    ("antigravity", "Antigravity", "🚀", "agy", "agy"),
    ("gemini", "Gemini", "🔷", "gemini", "gemini"),
    ("copilot", "Copilot", "🧑‍✈️", "copilot", "copilot"),
    ("hermes", "Hermes", "🪽", "hermes", "hermes"),
    ("openclaw", "OpenClaw", "🦞", "openclaw", "openclaw tui"),
    ("openclaude", "OpenClaude", "🔓", "openclaude", "openclaude"),
    ("opencode", "OpenCode", "📟", "opencode", "opencode"),
    ("aider", "Aider", "🛠️", "aider", "aider"),
    ("goose", "Goose", "🪿", "goose", "goose session"),
    ("qwen", "Qwen Code", "🐉", "qwen", "qwen"),
    ("llm", "LLM chat", "💬", "llm", "llm chat"),
    ("ollama", "Ollama", "🦙", "ollama", "ollama list"),
    ("chats", "Le mie chat", "🗂️", "chat-unificate", "chat-unificate"),
    ("shell", "Terminale", "⌨️", "sh", ""),
]
CLI_DIRS = [Path.home() / ".local/bin", Path.home() / ".npm-global/bin", Path.home() / ".opencode/bin",
            Path.home() / ".cargo/bin", Path("/usr/local/bin")]


def cli_path():
    return os.pathsep.join([str(d) for d in CLI_DIRS] + [os.environ.get("PATH", os.defpath)])


def cli_list():
    out = []
    for i, n, ic, prog, _ in CLIS:
        found = shutil.which(prog, path=cli_path())
        # /usr/bin/copilot di Kali è solo un installatore, non la CLI
        if found and not (i == "copilot" and found == "/usr/bin/copilot"):
            out.append({"id": i, "name": n, "icon": ic})
    return out


def terminal_command(cmd):
    """Riga di comando che apre un terminale; finita la CLI resta la shell."""
    shell = os.environ.get("SHELL") or "/bin/bash"
    inner = [shell]
    if cmd:
        inner += ["-ic", f"{cmd}; exec {shlex.quote(shell)}"]
    if shutil.which("wezterm", path=cli_path()):
        term = ["wezterm", "start", "--always-new-process", "--cwd", str(Path.home()), "--", *inner]
    else:
        term = ["x-terminal-emulator", "-e", *inner]
    # in uno scope a parte: riavviare il servizio non chiude i terminali aperti
    if shutil.which("systemd-run"):
        term = ["systemd-run", "--user", "--scope", "--quiet", "--collect", "--", *term]
    return term


def validate_action(a):
    """Restituisce l'azione normalizzata o solleva ValueError."""
    if not isinstance(a, dict):
        raise ValueError("azione non valida")
    t = a.get("type")
    if t == "media":
        if a.get("op") not in SIMPLE["media"]:
            raise ValueError("operazione multimediale sconosciuta")
        return {"type": t, "op": a["op"]}
    if t == "key":
        if not valid_combo(a.get("combo")):
            raise ValueError("combinazione di tasti non ammessa")
        return {"type": t, "combo": a["combo"]}
    if t == "type":
        return {"type": t, "text": clean_text(a.get("text"))}
    if t == "launch":
        i = a.get("id")
        if not isinstance(i, str) or not re.fullmatch(r"[A-Za-z0-9._+-]{1,120}", i):
            raise ValueError("app non valida")
        return {"type": t, "id": i}
    if t == "cli":
        if a.get("id") not in {c[0] for c in CLIS}:
            raise ValueError("CLI sconosciuta")
        return {"type": t, "id": a["id"]}
    if t == "url":
        u = a.get("url")
        if not isinstance(u, str) or not re.fullmatch(r"https?://[^\s'\"<>`\\]{3,500}", u):
            raise ValueError("indirizzo non valido (solo http/https)")
        return {"type": t, "url": u}
    if t == "volume":
        if a.get("op") in VOLUME_OPS:
            return {"type": t, "op": a["op"]}
        if a.get("op") == "set":
            v = a.get("value")
            if not isinstance(v, int) or isinstance(v, bool) or not 0 <= v <= 100:
                raise ValueError("volume fuori scala (0-100)")
            return {"type": t, "op": "set", "value": v}
        if a.get("op") == "step":
            d = a.get("delta")
            if not isinstance(d, int) or isinstance(d, bool) or not -20 <= d <= 20:
                raise ValueError("passo volume non valido")
            return {"type": t, "op": "step", "delta": d}
        raise ValueError("operazione volume sconosciuta")
    if t == "window":
        if a.get("op") in WINDOW_OPS:
            return {"type": t, "op": a["op"]}
        if a.get("op") == "activate" and isinstance(a.get("id"), str) and re.fullmatch(r"0x[0-9a-f]{1,10}", a["id"]):
            return {"type": t, "op": "activate", "id": a["id"]}
        if a.get("op") == "close_id" and isinstance(a.get("id"), str) and re.fullmatch(r"0x[0-9a-f]{1,10}", a["id"]):
            return {"type": t, "op": "close_id", "id": a["id"]}
        if a.get("op") == "workspace":
            n = a.get("n")
            if not isinstance(n, int) or isinstance(n, bool) or not 0 <= n <= 15:
                raise ValueError("desktop virtuale non valido")
            return {"type": t, "op": "workspace", "n": n}
        raise ValueError("operazione finestra sconosciuta")
    if t == "system":
        if a.get("op") not in SYSTEM_OPS:
            raise ValueError("operazione di sistema sconosciuta")
        return {"type": t, "op": a["op"]}
    if t == "clipboard_set":
        return {"type": t, "text": clean_text(a.get("text"))}
    raise ValueError("tipo di azione sconosciuto")


def validate_input(ev):
    """Evento touchpad: rel / click / down / up / scroll."""
    if not isinstance(ev, dict):
        raise ValueError("evento non valido")
    k = ev.get("k")
    def num(name, lim):
        v = ev.get(name, 0)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or abs(v) > lim:
            raise ValueError("valore non valido")
        return int(round(v))
    if k == "rel":
        return {"k": k, "dx": num("dx", 2000), "dy": num("dy", 2000)}
    if k in ("click", "down", "up"):
        b = ev.get("b", 1)
        if b not in (1, 2, 3):
            raise ValueError("pulsante non valido")
        n = ev.get("n", 1)
        if k == "click" and n not in (1, 2):
            raise ValueError("numero di clic non valido")
        return {"k": k, "b": b, "n": n if k == "click" else 1}
    if k == "scroll":
        return {"k": k, "dy": num("dy", 50), "dx": num("dx", 50)}
    raise ValueError("evento sconosciuto")


# ---------------------------------------------------------------- esecuzione
def env():
    e = dict(os.environ)
    e.setdefault("DISPLAY", ":0.0")
    if "XAUTHORITY" not in e and (Path.home() / ".Xauthority").exists():
        e["XAUTHORITY"] = str(Path.home() / ".Xauthority")
    return e


def run(cmd, timeout=5):
    try:
        r = subprocess.run(cmd, env=env(), capture_output=True, text=True, timeout=timeout)
        return r.returncode, r.stdout
    except (OSError, subprocess.TimeoutExpired):
        return 1, ""


def spawn(cmd):
    subprocess.Popen(cmd, env=env(), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                     stderr=subprocess.DEVNULL, start_new_session=True)


class Pointer:
    """Mouse virtuale via XTest, con connessione persistente."""
    def __init__(self):
        self.lock = threading.Lock()
        self.d = None

    def _conn(self):
        if self.d is None:
            from Xlib import display
            os.environ.setdefault("DISPLAY", ":0.0")
            self.d = display.Display()
        return self.d

    def event(self, ev):
        from Xlib import X
        from Xlib.ext import xtest
        with self.lock:
            for attempt in (0, 1):
                try:
                    d = self._conn()
                    self._do(d, X, xtest, ev)
                    d.sync()
                    return
                except Exception:
                    self.d = None
                    if attempt:
                        raise

    @staticmethod
    def _do(d, X, xtest, ev):
        k = ev["k"]
        if k == "rel":
            xtest.fake_input(d, X.MotionNotify, 1, x=ev["dx"], y=ev["dy"])
        elif k == "down":
            xtest.fake_input(d, X.ButtonPress, ev["b"])
        elif k == "up":
            xtest.fake_input(d, X.ButtonRelease, ev["b"])
        elif k == "click":
            for _ in range(ev["n"]):
                xtest.fake_input(d, X.ButtonPress, ev["b"])
                xtest.fake_input(d, X.ButtonRelease, ev["b"])
        elif k == "scroll":
            for val, (neg, pos) in ((ev["dy"], (4, 5)), (ev["dx"], (6, 7))):
                for _ in range(abs(val)):
                    b = pos if val > 0 else neg
                    xtest.fake_input(d, X.ButtonPress, b)
                    xtest.fake_input(d, X.ButtonRelease, b)


POINTER = Pointer()


def sink_volume():
    rc, out = run(["pactl", "get-sink-volume", "@DEFAULT_SINK@"])
    m = re.search(r"(\d+)%", out)
    return int(m.group(1)) if m else None


def pactl_muted(kind):
    rc, out = run(["pactl", f"get-{kind}-mute", "@DEFAULT_" + kind.upper() + "@"])
    return "yes" in out or "sì" in out


def app_index():
    apps = {}
    for base in APP_DIRS:
        if not base.is_dir():
            continue
        for f in sorted(base.glob("*.desktop")):
            try:
                info = parse_desktop(f)
            except OSError:
                continue
            if info:
                apps[info["id"]] = info
    return sorted(apps.values(), key=lambda x: x["name"].lower())


def parse_desktop(path):
    name = {}
    d = {}
    in_entry = False
    for line in path.read_text(errors="replace").splitlines():
        line = line.strip()
        if line.startswith("["):
            in_entry = line == "[Desktop Entry]"
            continue
        if not in_entry or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.startswith("Name[") :
            name[k[5:-1]] = v
        else:
            d.setdefault(k, v)
    if d.get("Type") != "Application" or d.get("NoDisplay") == "true" or d.get("Hidden") == "true":
        return None
    only = d.get("OnlyShowIn")
    if only and "XFCE" not in only:
        return None
    if not d.get("Exec"):
        return None
    nm = name.get("it") or d.get("Name")
    if not nm:
        return None
    cats = [c for c in d.get("Categories", "").split(";") if c]
    if any(c.startswith("kali-") for c in cats):
        grp = "kali"
    elif any(c in ("Settings", "DesktopSettings", "X-XFCE-SettingsDialog", "X-XFCE-PersonalSettings", "X-XFCE-SystemSettings") for c in cats):
        grp = "settings"
    else:
        grp = "app"
    return {"id": path.stem, "name": nm, "grp": grp}


def mpris_info():
    rc, out = run(["gdbus", "call", "--session", "--dest", "org.freedesktop.DBus", "--object-path",
                   "/org/freedesktop/DBus", "--method", "org.freedesktop.DBus.ListNames"], 2)
    names = re.findall(r"'(org\.mpris\.MediaPlayer2\.[^']+)'", out)
    for n in names:
        rc, out = run(["gdbus", "call", "--session", "--dest", n, "--object-path", "/org/mpris/MediaPlayer2",
                       "--method", "org.freedesktop.DBus.Properties.GetAll", "org.mpris.MediaPlayer2.Player"], 2)
        if not out:
            continue
        st = re.search(r"'PlaybackStatus': <'(\w+)'>", out)
        title = re.search(r"'xesam:title': <'((?:[^'\\]|\\.)*)'>", out)
        art = re.search(r"'xesam:artist': <\['((?:[^'\\]|\\.)*)'", out)
        return {"player": n.rsplit(".", 1)[-1].split(".instance")[0],
                "status": st.group(1) if st else "",
                "title": title.group(1) if title else "",
                "artist": art.group(1) if art else ""}
    return None


_cpu_prev = [None]


def cpu_percent():
    try:
        with open("/proc/stat") as f:
            v = [int(x) for x in f.readline().split()[1:]]
    except OSError:
        return None
    idle, total = v[3] + v[4], sum(v)
    prev, _cpu_prev[0] = _cpu_prev[0], (idle, total)
    if not prev or total == prev[1]:
        return None
    return round(100 * (1 - (idle - prev[0]) / (total - prev[1])))


def temperature():
    best = None
    for p in Path("/sys/class/hwmon").glob("hwmon*/temp*_input"):
        try:
            c = int(p.read_text()) / 1000
        except (OSError, ValueError):
            continue
        if 0 < c < 130 and (best is None or c > best):
            best = c
    return None if best is None else round(best)


def sysinfo():
    mem = {}
    try:
        for line in Path("/proc/meminfo").read_text().splitlines():
            k, v = line.split(":", 1)
            mem[k] = int(v.split()[0])
    except OSError:
        pass
    ram = None
    if mem.get("MemTotal"):
        ram = round(100 * (1 - mem.get("MemAvailable", 0) / mem["MemTotal"]))
    du = shutil.disk_usage("/")
    try:
        up = int(float(Path("/proc/uptime").read_text().split()[0]))
    except OSError:
        up = None
    return {"cpu": cpu_percent(), "ram": ram, "disk": round(100 * du.used / du.total),
            "temp": temperature(), "uptime": up}


_state_cache = {"t": 0, "v": None}
_state_lock = threading.Lock()


def get_state():
    with _state_lock:
        if time.time() - _state_cache["t"] < 0.8 and _state_cache["v"]:
            return _state_cache["v"]
        rc, title = run(["xdotool", "getactivewindow", "getwindowname"], 2)
        rc, desk = run(["wmctrl", "-d"], 2)
        desks = [{"n": int(l.split()[0]), "name": l.split(None, 8)[-1].strip(), "active": l.split()[1] == "*"}
                 for l in desk.splitlines() if l.strip()]
        st = {"version": VERSION, "volume": sink_volume(), "muted": pactl_muted("sink"),
              "mic_muted": pactl_muted("source"), "media": mpris_info(), "active_window": title.strip(),
              "workspaces": desks, **sysinfo()}
        _state_cache.update(t=time.time(), v=st)
        return st


def list_windows():
    rc, out = run(["wmctrl", "-l"], 3)
    wins = []
    for line in out.splitlines():
        p = line.split(None, 3)
        if len(p) >= 3 and p[1] != "-1":
            wins.append({"id": p[0].lower(), "desk": int(p[1]), "title": p[3] if len(p) > 3 else ""})
    return wins


def execute(a):
    """Esegue un'azione già validata. Restituisce un dict di risposta."""
    t = a["type"]
    if t == "media":
        run(["xdotool", "key", SIMPLE["media"][a["op"]]])
    elif t == "key":
        run(["xdotool", "key", "--clearmodifiers", a["combo"]])
    elif t == "type":
        lines = a["text"].split("\n")
        for i, line in enumerate(lines):
            if line:
                run(["xdotool", "type", "--clearmodifiers", "--delay", "6", "--", line], 20)
            if i < len(lines) - 1:
                run(["xdotool", "key", "Return"])
    elif t == "launch":
        ids = {x["id"] for x in app_index()}
        if a["id"] not in ids:
            raise LookupError("app non installata")
        spawn(["gtk-launch", a["id"]])
    elif t == "cli":
        if a["id"] not in {c["id"] for c in cli_list()}:
            raise LookupError("CLI non installata")
        e = env()
        e["PATH"] = cli_path()
        subprocess.Popen(terminal_command(next(c[4] for c in CLIS if c[0] == a["id"])), env=e, cwd=Path.home(),
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    elif t == "url":
        spawn(["xdg-open", a["url"]])
    elif t == "volume":
        op = a["op"]
        if op == "mute":
            run(["pactl", "set-sink-mute", "@DEFAULT_SINK@", "toggle"])
        elif op == "mic_mute":
            run(["pactl", "set-source-mute", "@DEFAULT_SOURCE@", "toggle"])
        elif op == "set":
            run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{a['value']}%"])
        else:
            cur = sink_volume() or 0
            run(["pactl", "set-sink-volume", "@DEFAULT_SINK@", f"{max(0, min(100, cur + a['delta']))}%"])
        _state_cache["t"] = 0
        return {"volume": sink_volume(), "muted": pactl_muted("sink"), "mic_muted": pactl_muted("source")}
    elif t == "window":
        op = a["op"]
        if op == "maximize":
            run(["wmctrl", "-r", ":ACTIVE:", "-b", "toggle,maximized_vert,maximized_horz"])
        elif op == "minimize":
            run(["xdotool", "getactivewindow", "windowminimize"])
        elif op == "close":
            run(["xdotool", "key", "alt+F4"])
        elif op in ("next", "prev"):
            run(["xdotool", "key", "alt+Tab" if op == "next" else "alt+shift+Tab"])
        elif op == "show_desktop":
            rc, out = run(["xprop", "-root", "_NET_SHOWING_DESKTOP"])
            run(["wmctrl", "-k", "off" if "= 1" in out else "on"])
        elif op in ("activate", "close_id"):
            if a["id"] not in {w["id"] for w in list_windows()}:
                raise LookupError("finestra non trovata")
            run(["wmctrl", "-i", "-a" if op == "activate" else "-c", a["id"]])
        elif op == "workspace":
            run(["wmctrl", "-s", str(a["n"])])
        _state_cache["t"] = 0
    elif t == "system":
        op = a["op"]
        if op == "lock":
            spawn(["xflock4"])
        elif op == "screen_off":
            spawn(["sh", "-c", "sleep 1; xset dpms force off"])
        elif op == "screenshot":
            SHOT_DIR.mkdir(parents=True, exist_ok=True)
            f = SHOT_DIR / time.strftime("schermata-%Y%m%d-%H%M%S.png")
            rc, _ = run(["import", "-window", "root", str(f)], 15)
            if rc != 0 or not f.exists():
                raise RuntimeError("cattura non riuscita")
            return {"file": str(f)}
    elif t == "clipboard_set":
        p = subprocess.Popen(["xclip", "-selection", "clipboard", "-i"], env=env(), stdin=subprocess.PIPE,
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        p.stdin.write(a["text"].encode())
        p.stdin.close()
    return {}


# ---------------------------------------------------------------- layout personale
DEFAULT_PADS = [
    {"id": "d1", "label": "Firefox", "icon": "🦊", "color": "orange", "action": {"type": "launch", "id": "firefox-esr"}},
    {"id": "d2", "label": "File", "icon": "📁", "color": "blue", "action": {"type": "launch", "id": "thunar"}},
    {"id": "d3", "label": "Terminale", "icon": "⌨️", "color": "ink", "action": {"type": "launch", "id": "qterminal"}},
    {"id": "d4", "label": "Copia", "icon": "📋", "color": "ink", "action": {"type": "key", "combo": "ctrl+c"}},
    {"id": "d5", "label": "Incolla", "icon": "📌", "color": "ink", "action": {"type": "key", "combo": "ctrl+v"}},
    {"id": "d6", "label": "Annulla", "icon": "↩️", "color": "ink", "action": {"type": "key", "combo": "ctrl+z"}},
]
COLORS = {"orange", "blue", "ink", "green", "red", "violet"}


def validate_pads(data):
    if not isinstance(data, dict) or not isinstance(data.get("pads"), list):
        raise ValueError("layout non valido")
    if len(data["pads"]) > MAX_PADS:
        raise ValueError(f"troppi pulsanti (max {MAX_PADS})")
    out, seen = [], set()
    for p in data["pads"]:
        if not isinstance(p, dict):
            raise ValueError("pulsante non valido")
        pid = p.get("id")
        if not isinstance(pid, str) or not re.fullmatch(r"[A-Za-z0-9_-]{1,24}", pid) or pid in seen:
            raise ValueError("id pulsante non valido")
        seen.add(pid)
        label, icon = p.get("label"), p.get("icon", "")
        if not isinstance(label, str) or not 1 <= len(label) <= 24 or not isinstance(icon, str) or len(icon) > 8:
            raise ValueError("etichetta o icona non valida")
        if any(ord(c) < 32 for c in label + icon):
            raise ValueError("caratteri non ammessi")
        if p.get("color", "ink") not in COLORS:
            raise ValueError("colore non valido")
        out.append({"id": pid, "label": label, "icon": icon, "color": p.get("color", "ink"),
                    "action": validate_action(p.get("action"))})
    return {"pads": out}


def load_pads():
    f = CONF_DIR / "layout.json"
    try:
        return validate_pads(json.loads(f.read_text()))
    except (OSError, ValueError):
        return {"pads": DEFAULT_PADS}


def save_pads(data):
    CONF_DIR.mkdir(parents=True, exist_ok=True)
    tmp = CONF_DIR / "layout.json.tmp"
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    os.replace(tmp, CONF_DIR / "layout.json")


# ---------------------------------------------------------------- HTTP
TOKEN = None
_last_action = [0.0]


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    timeout = 20
    server_version = "PCPad/" + VERSION

    def log_message(self, fmt, *args):
        pass

    def _send(self, code, obj):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _auth(self):
        got = self.headers.get("Authorization", "")
        if hmac.compare_digest(got.encode(), f"Bearer {TOKEN}".encode()):
            return True
        self._send(401, {"error": "non autorizzato"})
        return False

    def _body(self):
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            self.rfile.read(min(n, 1 << 20))
            raise ValueError("richiesta troppo grande")
        raw = self.rfile.read(n) if n else b"{}"
        try:
            return json.loads(raw or b"{}")
        except ValueError:
            raise ValueError("JSON non valido")

    def do_GET(self):
        if not self._auth():
            return
        try:
            path = self.path.split("?")[0]
            if path == "/api/ping":
                self._send(200, {"ok": True, "version": VERSION})
            elif path == "/api/state":
                self._send(200, get_state())
            elif path == "/api/cli":
                self._send(200, {"cli": cli_list()})
            elif path == "/api/apps":
                self._send(200, {"apps": app_index()})
            elif path == "/api/windows":
                self._send(200, {"windows": list_windows()})
            elif path == "/api/layout":
                self._send(200, load_pads())
            elif path == "/api/clipboard":
                rc, out = run(["xclip", "-selection", "clipboard", "-o"], 2)
                self._send(200, {"text": out[:4000], "truncated": len(out) > 4000})
            else:
                self._send(404, {"error": "non trovato"})
        except Exception as e:  # mai chiudere il socket senza risposta
            self._send(500, {"error": f"errore interno: {type(e).__name__}"})

    def do_PUT(self):
        if not self._auth():
            return
        try:
            if self.path != "/api/layout":
                return self._send(404, {"error": "non trovato"})
            data = validate_pads(self._body())
            save_pads(data)
            self._send(200, data)
        except ValueError as e:
            self._send(400, {"error": str(e)})
        except Exception as e:
            self._send(500, {"error": f"errore interno: {type(e).__name__}"})

    def do_POST(self):
        if not self._auth():
            return
        try:
            body = self._body()
            if self.path == "/api/input":
                evs = body.get("events") if isinstance(body, dict) else None
                if not isinstance(evs, list) or len(evs) > 40:
                    raise ValueError("eventi non validi")
                for ev in [validate_input(e) for e in evs]:
                    POINTER.event(ev)
                return self._send(200, {"ok": True})
            if self.path == "/api/do":
                a = validate_action(body)
                if a["type"] == "system" and a["op"] in ("lock", "screen_off"):
                    if time.time() - _last_action[0] < 1.0:
                        return self._send(429, {"error": "troppo veloce"})
                    _last_action[0] = time.time()
                return self._send(200, {"ok": True, **execute(a)})
            self._send(404, {"error": "non trovato"})
        except ValueError as e:
            self._send(400, {"error": str(e)})
        except LookupError as e:
            self._send(404, {"error": str(e)})
        except Exception as e:
            self._send(500, {"error": f"errore interno: {type(e).__name__}"})


# ---------------------------------------------------------------- Wi-Fi (TLS)
WIFI_PORT = int(os.environ.get("PCPAD_WIFI_PORT", "6091"))


def ensure_cert():
    """Certificato autofirmato: l'app ne controlla l'impronta."""
    crt, key = CONF_DIR / "wifi.crt", CONF_DIR / "wifi.key"
    if not crt.exists() or not key.exists():
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650",
                        "-subj", "/CN=PC Pad", "-keyout", str(key), "-out", str(crt)],
                       check=True, capture_output=True)
        os.chmod(key, 0o600)
    return crt, key


class TLSServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, addr, handler, crt, key):
        self.ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        self.ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        self.ctx.load_cert_chain(crt, key)
        super().__init__(addr, handler)

    def get_request(self):
        sock, addr = self.socket.accept()
        sock.settimeout(Handler.timeout)
        # l'handshake avviene nel thread della richiesta: un client lento non blocca gli altri
        return self.ctx.wrap_socket(sock, server_side=True, do_handshake_on_connect=False), addr

    def verify_request(self, request, client_address):
        return ipaddress.ip_address(client_address[0]).is_private  # solo rete di casa

    def handle_error(self, request, client_address):
        pass


def adb_reverse_loop():
    while True:
        rc, out = run(["adb", "devices"], 5)
        for line in out.splitlines()[1:]:
            p = line.split()
            if len(p) >= 2 and p[1] == "device":
                run(["adb", "-s", p[0], "reverse", f"tcp:{PORT}", f"tcp:{PORT}"], 5)
        time.sleep(10)


def main():
    global TOKEN
    TOKEN = load_token()
    try:
        local = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError as e:
        sys.exit(f"bind 127.0.0.1:{PORT} non riuscito: {e}")
    local.daemon_threads = True
    where = f"127.0.0.1:{PORT}"
    if (CONF_DIR / "wifi").exists():
        try:
            wifi = TLSServer(("0.0.0.0", WIFI_PORT), Handler, *ensure_cert())
            threading.Thread(target=wifi.serve_forever, daemon=True).start()
            where += f" e rete locale (TLS) porta {WIFI_PORT}"
        except (OSError, subprocess.CalledProcessError) as e:
            print(f"Wi-Fi non attivato: {e}", file=sys.stderr)
    if not os.environ.get("PCPAD_NO_ADB"):
        threading.Thread(target=adb_reverse_loop, daemon=True).start()
    print(f"PC Pad {VERSION} in ascolto su {where}", flush=True)
    local.serve_forever()


if __name__ == "__main__":
    main()
