"""Edgertronic live view, passed through the Live Pen so pages on this computer can use it as a camera.

The camera's own web page shows its live view by asking for one JPEG at a time (any name under /images/
returns the newest frame). The Live Pen asks for the same frames and serves them at /edger/frame.jpg, so the
Execution Lab can draw them on a canvas and record them like a webcam. Going through this server keeps the
frames on the same origin as the page; a frame fetched straight from the camera could not be recorded.

Only reads from the camera: it never changes a setting, triggers, or saves.

With "edger_record_dir" set, a background thread also keeps a picture from the live view every
"edger_record_every" seconds in that folder (one subfolder per day), for testing automatic glove targets.
It stops by itself after "edger_record_hours" hours of pictures so it cannot fill the disk.
"""
import os
import threading
import time
import urllib.request
from datetime import datetime

FRESH = 0.04      # a frame younger than this is shared between requests instead of asking the camera again
TIMEOUT = 2.0


class Edger:
    def __init__(self, host):
        self.host = (host or '').strip()
        self.lock = threading.Lock()
        self.frame = None
        self.t_frame = 0.0
        self.t_try = 0.0
        self.err = ''
        self.n = 0

    def _get(self, path):
        with urllib.request.urlopen('http://%s%s' % (self.host, path), timeout=TIMEOUT) as r:
            return r.read()

    def latest(self):
        """The newest frame as JPEG bytes, or None if the camera cannot be reached."""
        if not self.host:
            return None
        with self.lock:
            now = time.time()
            if self.frame is not None and now - self.t_frame < FRESH:
                return self.frame
            if not self.frame and now - self.t_try < 1.0:
                return None   # it just failed: do not queue up requests while it is unplugged
            self.t_try = now
            self.n += 1
            try:
                b = self._get('/images/livepen%d.jpg' % self.n)
                if b[:2] != b'\xff\xd8':
                    raise ValueError('not a picture')
                self.frame, self.t_frame, self.err = b, time.time(), ''
            except Exception as e:  # noqa: BLE001
                self.frame, self.err = None, str(e) or e.__class__.__name__
            return self.frame

    def record(self, folder, every=0.5, hours=4.0):
        """Keep a frame every `every` seconds under folder/<date>/ until `hours` hours of frames are saved."""
        if not self.host or not folder:
            return
        limit = int(hours * 3600 / every)

        def run():
            saved = 0
            while saved < limit:
                t = time.time()
                b = self.latest()
                if b:
                    now = datetime.now()
                    d = os.path.join(folder, now.strftime('%Y-%m-%d'))
                    try:
                        os.makedirs(d, exist_ok=True)
                        with open(os.path.join(d, now.strftime('%H%M%S_') + '%03d.jpg' % (now.microsecond // 1000)), 'wb') as f:
                            f.write(b)
                        saved += 1
                    except OSError:
                        pass
                time.sleep(max(0.05, every - (time.time() - t)) if b else 5.0)
        threading.Thread(target=run, name='edger-record', daemon=True).start()

    def status(self):
        if not self.host:
            return {'ok': False, 'host': '', 'error': 'No Edgertronic set in settings.json'}
        b = self.latest()
        return {'ok': b is not None, 'host': self.host, 'error': '' if b else self.err}
