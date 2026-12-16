"""Live Pen hub: one local web server on this computer.

  /                      the Live Pen screen (mocap + Execution Lab side by side)
  everything else        the No Brand app's own www/ folder (in a checkout of the app repo, the one two
                         levels up from tools/live-pen), so /lab/execution/pen.html is the Execution Lab
                         exactly as it is in the repo, served from this origin so it shares browser storage
                         with the Live Pen screen. A copy that is not in a checkout falls back on
                         nb_live/web/, which then has to carry its own copy of those files.
  /api/state             everything the screen needs, polled once a second
  /edger/frame.jpg       the Edgertronic's newest live-view frame, for the Execution Lab's live camera
  /edger/status          whether the Edgertronic answers
  /api/pitch  (POST)     the screen reports an Execution Lab pitch as it lands; the server pairs it with a take

Listens on 127.0.0.1 only: nothing on the network can reach it, and Windows does not ask about the firewall.
"""
import json
import mimetypes
import os
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

WEB = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'web')
REPO_WWW = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'www'))


def find_app_www(configured=None):
    """The app's www/ folder: settings.json app_www, else the checkout this tool sits in, else none."""
    for c in (configured, REPO_WWW):
        if c and os.path.isfile(os.path.join(c, 'lab', 'execution', 'pen.html')):
            return os.path.normpath(c)
    return None
mimetypes.add_type('text/javascript', '.js')
mimetypes.add_type('text/javascript', '.mjs')


class Hub:
    def __init__(self, log_dir):
        self.lock = threading.Lock()
        self.status = {'qtm': 'starting', 'started_at': time.time()}
        self.events = []          # [{t, code, name}]
        self.takes = []           # QTM captures by event: {id, t_start, t_stop, t_saved, measurement key}
        self.captures = {}        # key -> capture record from the folder watcher
        self.pitches = {}         # pitch key -> {sid, seq, play, type, t, a, arrived, take}
        self.log_dir = log_dir
        os.makedirs(log_dir, exist_ok=True)
        self.version = 0

    # ---- log ----
    def _log(self, kind, obj):
        day = datetime.now().strftime('%Y-%m-%d')
        try:
            with open(os.path.join(self.log_dir, 'live-pen-%s.jsonl' % day), 'a', encoding='utf-8') as f:
                f.write(json.dumps({**obj, 'logged_at': time.time(), 'kind': kind}, default=str) + '\n')
        except OSError:
            pass

    # ---- inputs ----
    def set_status(self, d):
        with self.lock:
            changed = any(self.status.get(k) != v for k, v in d.items())
            self.status.update(d)
            if changed:
                self.version += 1
                if 'qtm' in d:
                    self._log('status', d)

    def qtm_event(self, code, name):
        now = time.time()
        with self.lock:
            self.events.append({'t': now, 'code': code, 'name': name})
            self.events = self.events[-200:]
            if code == 3:      # Capture Started
                self.takes.append({'id': len(self.takes) + 1, 't_start': now, 't_stop': None, 't_saved': None, 'capture': None})
            elif code in (4, 13) and self.takes:
                tk = self.takes[-1]
                if code == 4 and tk['t_stop'] is None:
                    tk['t_stop'] = now
                if code == 13:
                    tk['t_saved'] = now
                    tk['t_stop'] = tk['t_stop'] or now
            self.status['capturing'] = code == 3 or (self.status.get('capturing') and code not in (4, 13, 2, 12))
            self.version += 1
            self._log('qtm_event', {'code': code, 'name': name})

    def capture(self, rec):
        key = rec['folder'] + '|' + rec['measurement']
        with self.lock:
            rec['key'] = key
            old = self.captures.get(key)
            if old and old.get('take'):
                rec['take'] = old['take']
            self.captures[key] = rec
            # pair a fresh capture with the QTM take it came from: video lands within a minute of the stop
            if not rec.get('take') and rec.get('t_video'):
                best = None
                for tk in self.takes:
                    if tk['capture'] or tk['t_stop'] is None:
                        continue
                    gap = rec['t_video'] - tk['t_stop']
                    if -10 <= gap <= 90 and (best is None or abs(gap) < abs(best[0])):
                        best = (gap, tk)
                if best:
                    best[1]['capture'] = key
                    rec['take'] = best[1]['id']
            self.version += 1
            self._log('capture', {k: v for k, v in rec.items() if k != 'folder'} | {'folder': rec['folder']})

    def pitch(self, p):
        """An Execution Lab pitch reported by the screen. Pair it with the take whose window holds its arrival."""
        key = '%s#%s' % (p.get('sid'), p.get('seq'))
        with self.lock:
            old = self.pitches.get(key, {})
            p['arrived'] = old.get('arrived') or p.get('arrived') or time.time()
            p['take'] = old.get('take')
            if p['take'] is None:
                t = p['arrived']
                for tk in reversed(self.takes):
                    end = tk['t_stop'] or time.time()
                    if tk['t_start'] - 2 <= t <= end + 15:
                        p['take'] = tk['id']
                        break
                if p['take'] is None:
                    # no QTM events (QTM not connected): fall back on when the video landed
                    for rec in self.captures.values():
                        if rec.get('t_video') and abs(rec['t_video'] - t) <= 20 and not rec.get('from_scan_at_start'):
                            p['capture_guess'] = rec['key']
                            break
            self.pitches[key] = p
            self.version += 1
            self._log('pitch', p)
            return p

    def state(self):
        with self.lock:
            caps = sorted(self.captures.values(), key=lambda r: r.get('t_video') or r.get('theia_mtime') or 0)
            return {
                'version': self.version, 'now': time.time(), 'status': self.status,
                'events': self.events[-30:], 'takes': self.takes[-100:],
                'captures': [{k: v for k, v in r.items()} for r in caps[-150:]],
                'pitches': list(self.pitches.values())[-300:],
            }


def _inside(root, rel):
    full = os.path.normpath(os.path.join(root, rel))
    return full if (full == root or full.startswith(root + os.sep)) and os.path.isfile(full) else None


def make_handler(hub, app_www=None, edger=None):
    class H(BaseHTTPRequestHandler):
        server_version = 'NoBrandLivePen/1'

        def log_message(self, *a):
            pass

        def _send(self, code, body, ctype='application/json', extra=None):
            if isinstance(body, (dict, list)):
                body = json.dumps(body, default=str).encode()
            elif isinstance(body, str):
                body = body.encode()
            self.send_response(code)
            self.send_header('Content-Type', ctype)
            self.send_header('Content-Length', str(len(body)))
            self.send_header('Cache-Control', 'no-store')
            for k, v in (extra or {}).items():
                self.send_header(k, v)
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            path = urlparse(self.path).path
            if path == '/api/state':
                return self._send(200, hub.state())
            if path == '/edger/status':
                return self._send(200, edger.status() if edger else {'ok': False, 'error': 'off'})
            if path == '/edger/frame.jpg':
                b = edger.latest() if edger else None
                return self._send(200, b, 'image/jpeg') if b else self._send(503, {'error': 'Edgertronic not answering'})
            rel = path.lstrip('/')
            if path in ('/', '/index.html'):
                full = _inside(WEB, 'index.html')          # the Live Pen screen, never the app's own index
            else:
                full = (app_www and _inside(app_www, rel)) or _inside(WEB, rel)
            if not full:
                return self._send(404, {'error': 'not found'})
            ctype = mimetypes.guess_type(full)[0] or 'application/octet-stream'
            with open(full, 'rb') as f:
                self._send(200, f.read(), ctype)

        def do_POST(self):
            path = urlparse(self.path).path
            n = int(self.headers.get('Content-Length') or 0)
            if n > 1_000_000:
                return self._send(413, {'error': 'too big'})
            try:
                body = json.loads(self.rfile.read(n) or b'{}')
            except ValueError:
                return self._send(400, {'error': 'bad json'})
            if path == '/api/pitch' and isinstance(body, dict):
                return self._send(200, hub.pitch(body))
            return self._send(404, {'error': 'not found'})

    return H


class _OneServer(ThreadingHTTPServer):
    # Windows lets a second program open a port that is already open unless told not to;
    # without this a second Live Pen starts quietly and the browser keeps talking to the first.
    allow_reuse_address = False

    def server_bind(self):
        import socket
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def serve(hub, port, app_www=None, edger=None):
    httpd = _OneServer(('127.0.0.1', port), make_handler(hub, app_www, edger))
    httpd.daemon_threads = True
    return httpd
