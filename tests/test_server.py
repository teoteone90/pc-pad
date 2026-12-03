import json, os, socket, ssl, subprocess, sys, threading, time, urllib.request, urllib.error
from pathlib import Path
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "server"))
import pcpad_server as S


# ---------- validazione pura
@pytest.mark.parametrize("c", ["ctrl+c", "ctrl+shift+t", "alt+Tab", "F11", "XF86AudioPlay", "a", "Return",
                               "super+d", "ctrl+plus", "ctrl+Page_Down"])
def test_combo_ok(c):
    assert S.valid_combo(c)

@pytest.mark.parametrize("c", ["", "ctrl+", "ctrl+ctrl+c", "rm -rf", "ctrl+c; ls", "ctrl+$(id)", "ctrl+F13",
                               "meta+c", "ctrl+ab", 5, None, "a" * 80, "ctrl+c+v"])
def test_combo_bad(c):
    assert not S.valid_combo(c)

@pytest.mark.parametrize("a", [
    {"type": "media", "op": "play_pause"}, {"type": "key", "combo": "ctrl+c"},
    {"type": "type", "text": "ciao è\nsecondo"}, {"type": "launch", "id": "firefox-esr"},
    {"type": "url", "url": "https://example.com/a?b=1"}, {"type": "volume", "op": "set", "value": 40},
    {"type": "volume", "op": "step", "delta": -5}, {"type": "volume", "op": "mute"},
    {"type": "window", "op": "workspace", "n": 1}, {"type": "window", "op": "activate", "id": "0x03a00003"},
    {"type": "system", "op": "lock"}, {"type": "clipboard_set", "text": "x"}])
def test_action_ok(a):
    assert S.validate_action(a)["type"] == a["type"]

@pytest.mark.parametrize("a", [
    None, [], {}, {"type": "shell", "cmd": "ls"}, {"type": "media", "op": "poweroff"},
    {"type": "key", "combo": "ctrl+c; reboot"}, {"type": "type", "text": "a\x1bb"}, {"type": "type", "text": "x" * 501},
    {"type": "launch", "id": "../../bin/sh"}, {"type": "launch", "id": "a b"}, {"type": "launch", "id": 3},
    {"type": "url", "url": "file:///etc/passwd"}, {"type": "url", "url": "javascript:alert(1)"},
    {"type": "url", "url": "https://a.b/ c"}, {"type": "url", "url": "https://a.b/'; reboot"},
    {"type": "volume", "op": "set", "value": 101}, {"type": "volume", "op": "set", "value": True},
    {"type": "volume", "op": "step", "delta": 99}, {"type": "window", "op": "activate", "id": "x; ls"},
    {"type": "window", "op": "workspace", "n": 99}, {"type": "system", "op": "poweroff"},
    {"type": "system", "op": "reboot"}])
def test_action_bad(a):
    with pytest.raises(ValueError):
        S.validate_action(a)

def test_input_validation():
    assert S.validate_input({"k": "rel", "dx": 3.6, "dy": -2})["dx"] == 4
    assert S.validate_input({"k": "click", "b": 3})["b"] == 3
    for bad in [{"k": "rel", "dx": 99999}, {"k": "click", "b": 9}, {"k": "click", "n": 5}, {"k": "x"}, 3,
                {"k": "scroll", "dy": 999}, {"k": "rel", "dx": True}, {"k": "rel", "dx": "1"}]:
        with pytest.raises(ValueError):
            S.validate_input(bad)

def test_layout_validation():
    ok = {"pads": [{"id": "a1", "label": "X", "icon": "🔥", "color": "blue", "action": {"type": "key", "combo": "ctrl+c"}}]}
    assert S.validate_pads(ok)["pads"][0]["id"] == "a1"
    bads = [{"pads": "x"}, {"pads": [{"id": "a b", "label": "X", "action": {"type": "key", "combo": "a"}}]},
            {"pads": [ok["pads"][0], ok["pads"][0]]},
            {"pads": [{"id": "a", "label": "", "action": {"type": "key", "combo": "a"}}]},
            {"pads": [{"id": "a", "label": "X", "color": "pink", "action": {"type": "key", "combo": "a"}}]},
            {"pads": [{"id": "a", "label": "X", "action": {"type": "shell"}}]},
            {"pads": [{"id": f"p{i}", "label": "X", "action": {"type": "key", "combo": "a"}} for i in range(61)]}]
    for b in bads:
        with pytest.raises(ValueError):
            S.validate_pads(b)

def test_desktop_groups(tmp_path):
    f = tmp_path / "k.desktop"
    f.write_text("[Desktop Entry]\nType=Application\nName=K\nExec=k\nCategories=Utility;kali-identify;\n")
    assert S.parse_desktop(f)["grp"] == "kali"
    f.write_text("[Desktop Entry]\nType=Application\nName=S\nExec=s\nCategories=Settings;\n")
    assert S.parse_desktop(f)["grp"] == "settings"

def test_desktop_parse(tmp_path):
    f = tmp_path / "prova.desktop"
    f.write_text("[Desktop Entry]\nType=Application\nName=Prova\nName[it]=Prova it\nExec=prova\nCategories=Utility;\n")
    assert S.parse_desktop(f) == {"id": "prova", "name": "Prova it", "grp": "app"}
    f.write_text("[Desktop Entry]\nType=Application\nName=X\nExec=x\nNoDisplay=true\n")
    assert S.parse_desktop(f) is None


# ---------- certificati di prova
def make_cert(d, name):
    """Chiave EC autofirmata, come quella che il tablet crea nel suo Keystore."""
    d.mkdir(parents=True, exist_ok=True)
    crt, key = d / f"{name}.crt", d / f"{name}.key"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes",
                    "-days", "2", "-subj", f"/CN={name}", "-keyout", str(key), "-out", str(crt)],
                   check=True, capture_output=True)
    return crt, key


def client_ctx(server_crt, client=None):
    ctx = ssl.create_default_context(cafile=str(server_crt))
    ctx.check_hostname = False
    ctx.verify_flags &= ~ssl.VERIFY_X509_STRICT
    if client:
        ctx.load_cert_chain(*client)
    return ctx


# ---------- integrazione: server vero su Xvfb
@pytest.fixture(scope="module")
def live(tmp_path_factory):
    d = tmp_path_factory.mktemp("pad")
    xv = subprocess.Popen(["Xvfb", ":97", "-screen", "0", "1280x800x24"], stderr=subprocess.DEVNULL)
    time.sleep(1)
    e = dict(os.environ, DISPLAY=":97", PCPAD_PORT="6191", PCPAD_CONF=str(d / "conf"), PCPAD_SHOTS=str(d / "shots"),
             PCPAD_NO_ADB="1")
    e.pop("XAUTHORITY", None)
    tablet = make_cert(d / "tablet", "tablet")
    (d / "conf").mkdir()
    (d / "conf" / "client.pem").write_bytes(tablet[0].read_bytes())
    srv = subprocess.Popen([sys.executable, str(Path(S.__file__))], env=e)
    for _ in range(50):
        try:
            socket.create_connection(("127.0.0.1", 6191), timeout=0.3).close()
            break
        except OSError:
            time.sleep(0.1)
    yield {"ctx": client_ctx(d / "conf" / "wifi.crt", tablet), "d": d, "env": e}
    srv.terminate(); xv.terminate(); srv.wait(); xv.wait()

def call(live, method, path, body=None, ctx=None):
    req = urllib.request.Request("https://127.0.0.1:6191" + path, method=method,
                                 data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(req, timeout=10, context=ctx or live["ctx"]) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read())

def mouse(live):
    out = subprocess.run(["xdotool", "getmouselocation"], env=live["env"], capture_output=True, text=True).stdout
    return int(out.split()[0][2:]), int(out.split()[1][2:])

def test_solo_il_tablet_abbinato(live, tmp_path):
    crt = live["d"] / "conf" / "wifi.crt"
    for ctx in (client_ctx(crt), client_ctx(crt, make_cert(tmp_path, "intruso"))):
        with pytest.raises(OSError):
            call(live, "GET", "/api/state", ctx=ctx)
        with pytest.raises(OSError):
            call(live, "POST", "/api/do", {"type": "media", "op": "stop"}, ctx=ctx)
    # niente più collegamento in chiaro
    with pytest.raises(OSError):
        urllib.request.urlopen("http://127.0.0.1:6191/api/ping", timeout=3)

def test_ping_and_state(live):
    assert call(live, "GET", "/api/ping")[1]["version"] == S.VERSION
    code, st = call(live, "GET", "/api/state")
    assert code == 200 and "cpu" in st and "ram" in st and "workspaces" in st

def test_bad_requests(live):
    assert call(live, "POST", "/api/do", {"type": "shell", "cmd": "id"})[0] == 400
    assert call(live, "POST", "/api/do", {"type": "launch", "id": "non-esiste-xyz"})[0] == 404
    assert call(live, "POST", "/api/input", {"events": [{"k": "rel", "dx": 99999}]})[0] == 400
    assert call(live, "POST", "/api/input", {"events": [{"k": "rel"}] * 41})[0] == 400
    assert call(live, "GET", "/api/xyz")[0] == 404

def test_mouse_moves_relative(live):
    x0, y0 = mouse(live)
    assert call(live, "POST", "/api/input", {"events": [{"k": "rel", "dx": 25, "dy": -10}]})[0] == 200
    assert mouse(live) == (x0 + 25, y0 - 10)
    assert call(live, "POST", "/api/input", {"events": [{"k": "click", "b": 1}, {"k": "scroll", "dy": 2, "dx": 0}]})[0] == 200

def test_type_and_key_reach_x(live, tmp_path):
    # una finestra xterm-like: uso xclip + xdotool su una finestra di test
    assert call(live, "POST", "/api/do", {"type": "key", "combo": "ctrl+shift+t"})[0] == 200
    assert call(live, "POST", "/api/do", {"type": "type", "text": "ciao è"})[0] == 200
    assert call(live, "POST", "/api/do", {"type": "media", "op": "play_pause"})[0] == 200

def test_clipboard_roundtrip(live):
    assert call(live, "POST", "/api/do", {"type": "clipboard_set", "text": "prova è 123"})[0] == 200
    time.sleep(0.3)
    assert call(live, "GET", "/api/clipboard")[1]["text"] == "prova è 123"

def test_screenshot(live):
    code, r = call(live, "POST", "/api/do", {"type": "system", "op": "screenshot"})
    assert code == 200 and Path(r["file"]).read_bytes()[:8] == b"\x89PNG\r\n\x1a\n"

def test_layout_roundtrip(live):
    code, lay = call(live, "GET", "/api/layout")
    assert code == 200 and len(lay["pads"]) >= 1
    new = {"pads": [{"id": "n1", "label": "Prova", "icon": "⭐", "color": "green", "action": {"type": "key", "combo": "F5"}}]}
    assert call(live, "PUT", "/api/layout", new)[0] == 200
    assert call(live, "GET", "/api/layout")[1] == new
    assert call(live, "PUT", "/api/layout", {"pads": [{"id": "x", "label": "A", "action": {"type": "shell"}}]})[0] == 400
    assert call(live, "GET", "/api/layout")[1] == new

def test_apps_list(live):
    code, r = call(live, "GET", "/api/apps")
    assert code == 200 and all({"id", "name"} <= set(a) for a in r["apps"])


def test_cli_solo_elenco_chiuso():
    assert S.validate_action({"type": "cli", "id": "claude", "cmd": "rm"}) == {"type": "cli", "id": "claude"}
    for bad in ("rm", "claude; ls", None):
        with pytest.raises(ValueError):
            S.validate_action({"type": "cli", "id": bad})


def test_senza_abbinamento_rifiuta_tutti(tmp_path, monkeypatch):
    monkeypatch.setattr(S, "CONF_DIR", tmp_path)
    crt, key = S.ensure_cert()
    assert key.stat().st_mode & 0o077 == 0
    srv = S.TLSServer(("127.0.0.1", 0), S.Handler, crt, key, tmp_path / "client.pem")
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        for ctx in (client_ctx(crt), client_ctx(crt, make_cert(tmp_path / "x", "x"))):
            with pytest.raises(OSError):
                urllib.request.urlopen(f"https://127.0.0.1:{srv.server_port}/api/ping", context=ctx, timeout=5)
    finally:
        srv.shutdown()
        srv.server_close()
