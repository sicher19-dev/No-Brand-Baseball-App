"""Watch the QTM project's Data folder for captures and their Theia results.

Layout on the Florida mocap laptop (seen 2026-12-15):
  Documents/Baseball/Data/<PLAYER>/<Session type>/
    <Measurement> <n>_Miqus_<cam>_<serial>.avi   written when the capture is taken
    <Measurement> <n>.qtm / .c3d / .settings.xml  written when the session is processed
    <Measurement> <n>_Theia.c3d                   Theia3D poses, after processing
    session.xml (UTF-16)                          player height, per-pitch comments
Nothing here writes into that folder.
"""
import os
import re
import threading
import time

from . import theia

MEAS_RE = re.compile(r'^(?P<meas>.+?\s\d+)(?:_Miqus_\d+_\d+\.avi|_Theia\.c3d|\.qtm)$', re.I)


def _session_info(folder):
    p = os.path.join(folder, 'session.xml')
    info = {'height_m': None, 'comments': {}}
    try:
        raw = open(p, 'rb').read()
        s = raw.decode('utf-16') if raw[:2] in (b'\xff\xfe', b'\xfe\xff') else raw.decode('utf-8', 'replace')
    except OSError:
        return info
    m = re.search(r'<Height>([\d.]+)</Height>', s)
    if m:
        h = float(m.group(1))
        info['height_m'] = h if 1.2 < h < 2.5 else None
    for mm in re.finditer(r'<Measurement Type="[^"]*" Filename="([^"]+)\.qtm">(.*?)</Measurement>', s, re.S):
        c = re.search(r'<Comments>([^<]*)</Comments>', mm.group(2))
        if c and c.group(1).strip():
            info['comments'][mm.group(1)] = c.group(1).strip()
    return info


class CaptureWatcher(threading.Thread):
    """Polls the Data folder. Reports each new measurement once (video landed) and again when Theia lands."""

    def __init__(self, data_root, on_capture, on_status, poll_s=2.0, lookback_s=6 * 3600):
        super().__init__(daemon=True)
        self.root, self.on_capture, self.on_status = data_root, on_capture, on_status
        self.poll_s, self.lookback = poll_s, lookback_s
        self.seen = {}      # (folder, meas) -> state dict
        self.stop = False
        self.started = time.time()

    def _folders(self):
        out = []
        try:
            for player in os.scandir(self.root):
                if not player.is_dir():
                    continue
                for sess in os.scandir(player.path):
                    if sess.is_dir() and not sess.name.startswith('.'):
                        out.append((player.name, sess.name, sess.path))
        except OSError:
            pass
        return out

    def scan(self, first=False):
        cutoff = time.time() - self.lookback
        for player, sess, path in self._folders():
            try:
                st = os.stat(path)
                if st.st_mtime < cutoff:
                    continue
                entries = list(os.scandir(path))
            except OSError:
                continue
            groups = {}
            for e in entries:
                m = MEAS_RE.match(e.name)
                if not m:
                    continue
                g = groups.setdefault(m.group('meas'), {'videos': 0, 'theia': None, 't_video': None})
                try:
                    mt = e.stat().st_mtime
                except OSError:
                    continue
                if e.name.lower().endswith('.avi'):
                    g['videos'] += 1
                    g['t_video'] = min(mt, g['t_video'] or mt)
                elif e.name.lower().endswith('_theia.c3d'):
                    g['theia'] = (e.path, mt)
            info = None
            for meas, g in groups.items():
                if g['t_video'] is None and g['theia'] is None:
                    continue
                if (g['t_video'] or 0) < cutoff and (g['theia'] or (0, 0))[1] < cutoff:
                    continue
                key = (path, meas)
                prev = self.seen.get(key)
                if prev is None:
                    rec = {'player': player, 'session': sess, 'folder': path, 'measurement': meas,
                           'throws': 'L' if 'left' in sess.lower() else 'R',
                           't_video': g['t_video'], 'cameras': g['videos'], 'mechanics': None,
                           'mech_error': None, 'from_scan_at_start': first}
                    self.seen[key] = rec
                    prev = rec
                    self.on_capture(dict(rec))
                if meas.lower().startswith('static'):
                    continue   # standing calibration trial: no pitch to read
                if g['theia'] and prev.get('theia_mtime') != g['theia'][1]:
                    # wait until the file has stopped growing
                    if time.time() - g['theia'][1] < 2:
                        continue
                    info = info or _session_info(path)
                    prev['theia_mtime'] = g['theia'][1]
                    try:
                        prev['mechanics'] = theia.mechanics(g['theia'][0], prev['throws'], info['height_m'])
                        prev['mech_error'] = None
                    except Exception as e:  # noqa: BLE001
                        prev['mech_error'] = str(e)
                    prev['comment'] = info['comments'].get(meas)
                    self.on_capture(dict(prev))

    def run(self):
        first = True
        while not self.stop:
            ok = os.path.isdir(self.root)
            self.on_status({'data_root': self.root, 'data_root_found': ok})
            if ok:
                self.scan(first)
                first = False
            time.sleep(self.poll_s)
