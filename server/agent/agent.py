"""
Sentinel Admin — Windows Monitoring Agent v2.1
Runs silently in background. Takes screenshots & sends to Sentinel server.
"""
import os, sys, json, time, socket, platform, base64, io, subprocess
from datetime import datetime, timezone
from pathlib import Path

# ── Paths ──────────────────────────────────────────────────────
APPDATA     = Path(os.environ.get('APPDATA', os.path.expanduser('~')))
CONFIG_DIR  = APPDATA / 'SentinelAgent'
CONFIG_FILE = CONFIG_DIR / 'config.json'
LOG_FILE    = CONFIG_DIR / 'agent.log'
CONFIG_DIR.mkdir(parents=True, exist_ok=True)

# ── Helpers ─────────────────────────────────────────────────────
def load_config():
    if CONFIG_FILE.exists():
        with open(CONFIG_FILE, encoding='utf-8') as f:
            return json.load(f)
    return {}

def log(msg):
    line = f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}"
    print(line)
    try:
        with open(LOG_FILE, 'a', encoding='utf-8') as f:
            f.write(line + '\n')
            # Keep log under 2MB
            if LOG_FILE.stat().st_size > 2_000_000:
                lines = f.readlines()
                f.seek(0); f.writelines(lines[-500:]); f.truncate()
    except: pass

def take_screenshot():
    try:
        from PIL import ImageGrab
        img = ImageGrab.grab(all_screens=False)
        w, h = img.size
        new_w = min(w, 1280)
        new_h = int(h * new_w / w)
        img = img.resize((new_w, new_h))
        buf = io.BytesIO()
        img.save(buf, format='JPEG', quality=60)
        return base64.b64encode(buf.getvalue()).decode('utf-8')
    except Exception as e:
        log(f"Screenshot error: {e}")
        return None

def get_active_app():
    try:
        if platform.system() == 'Windows':
            import ctypes, psutil
            hwnd = ctypes.windll.user32.GetForegroundWindow()
            pid  = ctypes.c_ulong()
            ctypes.windll.user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if pid.value:
                return psutil.Process(pid.value).name().replace('.exe','').replace('.EXE','')
    except: pass
    return 'Unknown'

def get_window_title():
    try:
        if platform.system() == 'Windows':
            import ctypes
            hwnd = ctypes.windll.user32.GetForegroundWindow()
            n    = ctypes.windll.user32.GetWindowTextLengthW(hwnd)
            if n > 0:
                buf = ctypes.create_unicode_buffer(n + 1)
                ctypes.windll.user32.GetWindowTextW(hwnd, buf, n + 1)
                return buf.value or 'Unknown'
    except: pass
    return 'Unknown'

def send_screenshot(cfg, b64, app, title):
    import requests
    url = cfg['serverUrl'].rstrip('/') + '/api/agent/screenshot'
    r = requests.post(url, json={
        'deviceId':    cfg['deviceId'],
        'password':    cfg.get('agentPassword', ''),
        'screenshot':  b64,
        'appName':     app,
        'windowTitle': title,
        'timestamp':   datetime.now(timezone.utc).isoformat(),
        'os':          platform.system() + ' ' + platform.version()[:30],
        'hostname':    socket.gethostname(),
    }, timeout=30)
    r.raise_for_status()
    return r.json()

def send_heartbeat(cfg):
    try:
        import requests
        url = cfg['serverUrl'].rstrip('/') + f"/api/devices/{cfg['deviceId']}/heartbeat"
        requests.post(url, json={}, timeout=10)
    except: pass

# ── Main Loop ──────────────────────────────────────────────────
def main():
    cfg = load_config()
    if not cfg.get('serverUrl') or not cfg.get('deviceId'):
        log("Not configured. Run Setup again.")
        sys.exit(1)

    interval    = int(cfg.get('interval', 120))
    retry_delay = 30
    heartbeat_t = 0

    log(f"Agent started | {cfg['serverUrl']} | every {interval}s | ID: {cfg['deviceId']}")

    while True:
        try:
            # Heartbeat every 60s
            if time.time() - heartbeat_t > 60:
                send_heartbeat(cfg)
                heartbeat_t = time.time()

            b64 = take_screenshot()
            if b64:
                app   = get_active_app()
                title = get_window_title()
                send_screenshot(cfg, b64, app, title)
                log(f"Sent | {app} | {title[:60]}")
                retry_delay = 30

            time.sleep(interval)

        except Exception as e:
            log(f"Error: {e} — retry in {retry_delay}s")
            time.sleep(retry_delay)
            retry_delay = min(retry_delay * 2, 300)

if __name__ == '__main__':
    main()
