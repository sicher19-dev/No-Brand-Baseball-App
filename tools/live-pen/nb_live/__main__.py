"""No Brand Baseball Analytics - Live Pen.  Run:  python -m nb_live"""
import json
import os
import sys
import threading
import time
import webbrowser

from .captures import CaptureWatcher
from .edger import Edger
from .qtm import QTMListener
from .server import Hub, find_app_www, serve

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULTS = {
    'data_root': os.path.join(os.path.expanduser('~'), 'Documents', 'Baseball', 'Data'),
    'qtm_host': '127.0.0.1',
    'qtm_port': 22223,
    'port': 8765,
    'log_dir': os.path.join(HERE, 'sessions'),
    'open_browser': True,
    'edger_host': '10.11.12.13',
    'edger_record_dir': '',
    'edger_record_every': 0.5,
    'edger_record_hours': 4,
    'app_www': None,
}


def _already_running(port):
    import urllib.request
    try:
        with urllib.request.urlopen('http://127.0.0.1:%d/api/state' % port, timeout=2) as r:
            return b'"status"' in r.read(4000)
    except Exception:  # noqa: BLE001
        return False


def load_settings():
    s = dict(DEFAULTS)
    p = os.path.join(HERE, 'settings.json')
    try:
        with open(p, encoding='utf-8-sig') as f:
            s.update({k: v for k, v in json.load(f).items() if not k.startswith('_')})
    except FileNotFoundError:
        pass
    except ValueError as e:
        print('settings.json could not be read (%s); using defaults' % e)
    for k in ('data_root', 'log_dir', 'edger_record_dir'):
        s[k] = os.path.expandvars(os.path.expanduser(s[k]))
    return s


def main():
    s = load_settings()
    hub = Hub(s['log_dir'])
    hub.set_status({'settings': {k: s[k] for k in ('data_root', 'qtm_host', 'qtm_port', 'port')},
                    'python': sys.version.split()[0]})
    app_www = find_app_www(s.get('app_www'))
    hub.set_status({'execution_lab_from': app_www or 'bundled copy'})
    try:
        edger = Edger(s.get('edger_host'))
        httpd = serve(hub, s['port'], app_www, edger=edger)
    except OSError as e:
        url = 'http://localhost:%d/' % s['port']
        if _already_running(s['port']):
            # a Live Pen is already up: just bring its screen up and go away
            print('The Live Pen is already running. Opening its screen:', url)
            webbrowser.open(url)
            return 0
        print('Could not open port %s: %s' % (s['port'], e))
        print('Something else on this computer is using that port. Change "port" in settings.json.')
        return 1
    QTMListener(s['qtm_host'], int(s['qtm_port']), hub.qtm_event, hub.set_status).start()
    CaptureWatcher(s['data_root'], hub.capture, hub.set_status).start()
    if s.get('edger_record_dir'):
        edger.record(s['edger_record_dir'], float(s['edger_record_every']), float(s['edger_record_hours']))
        print('Keeping Edgertronic pictures in:', s['edger_record_dir'])
    url = 'http://localhost:%d/' % s['port']
    print('No Brand Live Pen is running:', url)
    print('Captures folder:', s['data_root'])
    print('QTM real-time:', '%s:%s' % (s['qtm_host'], s['qtm_port']))
    print('Edgertronic:', s.get('edger_host') or 'off')
    print('Session log:', s['log_dir'])
    print('Execution Lab from:', app_www or 'the copy bundled with this Live Pen')
    print('Keep this window open. Close it to stop.')
    if s.get('open_browser'):
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    return 0


if __name__ == '__main__':
    sys.exit(main())
