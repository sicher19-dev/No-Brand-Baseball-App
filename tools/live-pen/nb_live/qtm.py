"""QTM real-time server client: listens for capture events.

Protocol (QTM RT Server Protocol v1.28, docs.qualisys.com/qtm-rt-protocol):
every packet is a 4-byte size (header included) and a 4-byte type; on the
little-endian port (base + 1, default 22223) both are little-endian.
Types: 0 Error, 1 Command, 2 XML, 3 Data, 4 No More Data, 5 C3D, 6 Event,
7 Discover, 8 QTM file. The server greets with "QTM RT Interface connected"
and pushes Event packets (one byte) to every client without being asked.
This client only listens. It never takes control of QTM and never starts or
stops a capture.
"""
import socket
import struct
import threading
import time

EVENTS = {
    1: 'Connected', 2: 'Connection Closed', 3: 'Capture Started', 4: 'Capture Stopped',
    5: 'Fetching Finished', 6: 'Calibration Started', 7: 'Calibration Stopped',
    8: 'RT From File Started', 9: 'RT From File Stopped', 10: 'Waiting For Trigger',
    11: 'Camera Settings Changed', 12: 'QTM Shutting Down', 13: 'Capture Saved',
    14: 'Reprocessing Started', 15: 'Reprocessing Stopped', 16: 'Trigger',
}


def _packet(ptype, payload: bytes) -> bytes:
    return struct.pack('<II', 8 + len(payload), ptype) + payload


def _cmd(text: str) -> bytes:
    return _packet(1, text.encode('ascii') + b'\x00')


class QTMListener(threading.Thread):
    def __init__(self, host, port, on_event, on_status, version='1.25'):
        super().__init__(daemon=True)
        self.host, self.port, self.version = host, port, version
        self.on_event, self.on_status = on_event, on_status
        self.stop = False

    def _recv_exact(self, s, n):
        buf = b''
        while len(buf) < n:
            chunk = s.recv(n - len(buf))
            if not chunk:
                raise ConnectionError('QTM closed the connection')
            buf += chunk
        return buf

    def _read(self, s):
        size, ptype = struct.unpack('<II', self._recv_exact(s, 8))
        if size < 8 or size > 64 * 1024 * 1024:
            raise ConnectionError('bad packet size %d' % size)
        return ptype, self._recv_exact(s, size - 8)

    def run(self):
        while not self.stop:
            try:
                with socket.create_connection((self.host, self.port), timeout=5) as s:
                    s.settimeout(None)
                    ptype, data = self._read(s)
                    greet = data.rstrip(b'\x00').decode('latin1', 'replace')
                    s.sendall(_cmd('Version ' + self.version))
                    ptype, data = self._read(s)
                    ver = data.rstrip(b'\x00').decode('latin1', 'replace')
                    s.sendall(_cmd('QTMVersion'))
                    s.sendall(_cmd('GetState'))
                    self.on_status({'qtm': 'connected', 'greeting': greet, 'version_reply': ver})
                    while not self.stop:
                        ptype, data = self._read(s)
                        if ptype == 6 and data:
                            code = data[0]
                            self.on_event(code, EVENTS.get(code, 'Event %d' % code))
                        elif ptype == 1:
                            txt = data.rstrip(b'\x00').decode('latin1', 'replace')
                            if txt.lower().startswith('qtm version'):
                                self.on_status({'qtm': 'connected', 'qtm_version': txt})
                        elif ptype == 0:
                            self.on_status({'qtm': 'connected', 'qtm_error': data.rstrip(b'\x00').decode('latin1', 'replace')})
            except Exception as e:  # noqa: BLE001 - keep retrying whatever happened
                self.on_status({'qtm': 'not connected', 'qtm_error': str(e)})
                time.sleep(3)
