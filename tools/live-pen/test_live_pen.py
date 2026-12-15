"""Live Pen tests. Standard library only, no player data.  Run:  python -m unittest test_live_pen  (from tools/live-pen)

  - a stand-in QTM real-time server: handshake, version, pushed events
  - a QTM take paired with its capture files and with an Execution Lab pitch
  - the web server: Live Pen screen at /, the Execution Lab from the app's www/, a second copy refused
  - a synthetic Theia .c3d with planted answers: release frame, peak order, separation, stride
"""
import json
import math
import os
import socket
import struct
import tempfile
import threading
import time
import unittest
import urllib.request

from nb_live import captures, qtm, server, theia


# ---------------------------------------------------------------- synthetic Theia file
def _mat(yaw, pos):
    c, s = math.cos(yaw), math.sin(yaw)
    cols = [(c, s, 0.0), (-s, c, 0.0), (0.0, 0.0, 1.0), pos]
    out = []
    for i, v in enumerate(cols):
        out += list(v) + [0.0 if i < 3 else 1.0]
    return out


def write_theia(path, rate=300.0, n=600, rel=420):
    """Right-hander. Pelvis turns first, torso 40 ms later, arm last; hand speed peaks at `rel`."""
    names = ['worldbody', 'pelvis', 'l_thigh', 'l_shank', 'l_foot', 'l_toes', 'r_thigh', 'r_shank', 'r_foot',
             'r_toes', 'head', 'torso', 'l_uarm', 'l_larm', 'l_hand', 'r_uarm', 'r_larm', 'r_hand', 'pelvis_shifted']

    def turn(i, peak, width=25, total=math.radians(100)):
        # smooth turn whose angular speed peaks at frame `peak`
        return total / (1 + math.exp(-(i - peak) / width * 4))

    frames = []
    for i in range(n):
        py, ty, ay = turn(i, rel - 45), turn(i, rel - 33), turn(i, rel + 3, width=8, total=math.radians(160))
        hx = 2.0 / (1 + math.exp(-(i - rel) / 6.0))                      # hand moves fastest at release
        lift = 0.6 * math.exp(-((i - (rel - 250)) / 40.0) ** 2)          # lead-leg lift well before release
        lead_x = 0.0 if i < rel - 250 else min(1.4, (i - (rel - 250)) / 150 * 1.4)
        seg = {
            'pelvis': _mat(py, (0, 0, 1.0)), 'torso': _mat(ty, (0, 0, 1.5)),
            'r_uarm': _mat(ay, (0, 0, 1.4)), 'r_larm': _mat(ay, (0, 0, 1.3)), 'r_hand': _mat(ay, (hx, 0, 1.4)),
            'l_foot': _mat(0, (lead_x, 0.2, 0.1 + lift)), 'r_foot': _mat(0, (0, -0.2, 0.1)),
        }
        frames.append([seg.get(nm, _mat(0, (0, 0, 0))) + [0.0] for nm in names])
    # c3d: header block, one parameter block (block 2), data from block 3
    hdr = bytearray(512)
    hdr[0], hdr[1] = 2, 0x50
    struct.pack_into('<HHHH', hdr, 2, 0, 0, 1, n)
    struct.pack_into('<fHHf', hdr, 12, -1.0, 3, 0, rate)
    par = bytearray(b'\x01\x50\x01\x54')
    lab = [(nm + '_4X4').ljust(20).encode() for nm in names]

    def group(gid, name):
        return struct.pack('<bb', len(name), -gid) + name.encode() + struct.pack('<h', 3) + b'\x00'

    def param(gid, name, body):
        return struct.pack('<bb', len(name), gid) + name.encode() + struct.pack('<h', 2 + len(body) + 1) + body + b'\x00'
    par += group(1, 'ROTATION')
    par += param(1, 'LABELS', struct.pack('<bb', -1, 2) + bytes([20, len(names)]) + b''.join(lab))
    par += param(1, 'RATE', struct.pack('<bbb', 4, 1, 1) + struct.pack('<f', rate))
    par += param(1, 'DATA_START', struct.pack('<bb', 2, 0) + struct.pack('<h', 3))
    par += b'\x00\x00'
    par = par.ljust(512, b'\x00')
    data = b''.join(struct.pack('<17f', *seg) for fr in frames for seg in fr)
    with open(path, 'wb') as f:
        f.write(bytes(hdr) + bytes(par) + data)


class TheiaTest(unittest.TestCase):
    def test_planted_answers(self):
        with tempfile.TemporaryDirectory() as d:
            p = os.path.join(d, 'Pitch RH Markerless 1_Theia.c3d')
            write_theia(p)
            m = theia.mechanics(p, 'R', 1.9)
            self.assertAlmostEqual(m['release_frame'], 420, delta=2)
            self.assertEqual(m['sequence'], ['pelvis', 'torso', 'upper_arm'])
            self.assertTrue(m['sequence_in_order'])
            self.assertAlmostEqual(m['pelvis_peak_ms'], -150, delta=10)
            self.assertAlmostEqual(m['torso_peak_ms'], -110, delta=10)
            self.assertGreater(m['max_separation_deg'], 5)
            self.assertAlmostEqual(m['stride_m'], 1.42, delta=0.1)
            self.assertIn('stride_pct_height', m)


# ---------------------------------------------------------------- stand-in QTM
class FakeQTM:
    def __init__(self):
        self.srv = socket.socket()
        self.srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.srv.bind(('127.0.0.1', 0))
        self.srv.listen()
        self.port = self.srv.getsockname()[1]
        self.clients, self.got = [], []
        threading.Thread(target=self._accept, daemon=True).start()

    @staticmethod
    def pk(t, p):
        return struct.pack('<II', 8 + len(p), t) + p

    def _accept(self):
        while True:
            try:
                c, _ = self.srv.accept()
            except OSError:
                return
            self.clients.append(c)
            threading.Thread(target=self._serve, args=(c,), daemon=True).start()

    def _serve(self, c):
        c.sendall(self.pk(1, b'QTM RT Interface connected\x00'))
        while True:
            h = c.recv(8)
            if len(h) < 8:
                return
            n, _ = struct.unpack('<II', h)
            d = c.recv(n - 8)
            self.got.append(d)
            if d.startswith(b'Version'):
                c.sendall(self.pk(1, b'Version set to 1.25\x00'))
            elif d.startswith(b'QTMVersion'):
                c.sendall(self.pk(1, b'QTM Version is 2026.2\x00'))

    def event(self, code):
        for c in self.clients:
            c.sendall(self.pk(6, bytes([code])))

    def close(self):
        self.srv.close()


def wait(cond, t=5.0):
    end = time.time() + t
    while time.time() < end:
        if cond():
            return True
        time.sleep(0.05)
    return False


class LiveTest(unittest.TestCase):
    def test_take_capture_pitch(self):
        with tempfile.TemporaryDirectory() as d:
            hub = server.Hub(os.path.join(d, 'logs'))
            q = FakeQTM()
            qtm.QTMListener('127.0.0.1', q.port, hub.qtm_event, hub.set_status).start()
            self.assertTrue(wait(lambda: hub.status.get('qtm') == 'connected' and q.clients))
            self.assertTrue(any(g.startswith(b'Version 1.25') for g in q.got))
            q.event(3)
            self.assertTrue(wait(lambda: hub.takes))
            # a pitch lands from the Execution Lab while QTM is recording
            p = hub.pitch({'sid': 's1', 'seq': 1, 'type': 'SL', 't': [0, 2], 'a': [0.1, 2.1], 'arrived': time.time()})
            self.assertEqual(p['take'], 1)
            q.event(4)
            q.event(13)
            self.assertTrue(wait(lambda: hub.takes[-1]['t_saved']))
            # its capture files land
            folder = os.path.join(d, 'Data', 'TEST PITCHER', 'Baseball Markerless Right-handed')
            os.makedirs(folder)
            for c in (1, 2):
                with open(os.path.join(folder, 'Pitch RH Markerless 1_Miqus_%d_1000%d.avi' % (c, c)), 'wb') as f:
                    f.write(b'0')
            write_theia(os.path.join(folder, 'Pitch RH Markerless 1_Theia.c3d'))
            old = time.time() - 5
            os.utime(os.path.join(folder, 'Pitch RH Markerless 1_Theia.c3d'), (old, old))
            w = captures.CaptureWatcher(os.path.join(d, 'Data'), hub.capture, hub.set_status, poll_s=0.2)
            w.start()
            key = folder + '|Pitch RH Markerless 1'
            self.assertTrue(wait(lambda: hub.captures.get(key, {}).get('mechanics')))
            self.assertEqual(hub.captures[key]['take'], 1)
            self.assertEqual(hub.captures[key]['cameras'], 2)
            log = os.listdir(os.path.join(d, 'logs'))
            self.assertEqual(len(log), 1)
            w.stop = True
            q.close()

    def test_web_roots_and_single_copy(self):
        app_www = server.find_app_www()
        self.assertIsNotNone(app_www, 'run this from a checkout of the app repo')
        with tempfile.TemporaryDirectory() as d:
            hub = server.Hub(os.path.join(d, 'logs'))
            httpd = server.serve(hub, 0, app_www)
            port = httpd.server_address[1]
            threading.Thread(target=httpd.serve_forever, daemon=True).start()
            get = lambda p: urllib.request.urlopen('http://127.0.0.1:%d%s' % (port, p)).read().decode()
            self.assertIn('Live Pen', get('/'))
            with open(os.path.join(app_www, 'lab', 'execution', 'pen.html'), encoding='utf-8') as f:
                self.assertEqual(get('/lab/execution/pen.html'), f.read())
            self.assertIn('export function score', get('/lab/execution/engine.js'))
            self.assertIn('NBB_CONFIG', get('/config.js'))
            with self.assertRaises(urllib.error.HTTPError):
                get('/../README.md')
            st = json.loads(get('/api/state'))
            self.assertIn('status', st)
            with self.assertRaises(OSError):
                server.serve(hub, port, app_www)
            httpd.shutdown()
            httpd.server_close()


if __name__ == '__main__':
    unittest.main()
