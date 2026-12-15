"""Read a Theia3D .c3d (4x4 segment transforms) and pull pitch mechanics.

Standard library only. Theia writes no marker points: every segment is a 4x4
pose per frame in the c3d ROTATION section (16 floats + 1 residual), stored
column by column, translation in metres in the last column, z up.

The numbers are provisional until checked against the Visual3D report for the
same pitch. They come from Theia's 20 Hz filtered poses, so peak arm speeds
read lower than a raw marker system would show.
"""
import math
import struct

SEGS_NEEDED = ('pelvis', 'torso', 'r_uarm', 'r_larm', 'r_hand', 'l_uarm', 'l_larm', 'l_hand', 'l_foot', 'r_foot')


def _params(b):
    pblock = b[0]
    p = 512 * (pblock - 1) + 4
    groups, params = {}, {}
    while p < len(b) - 2:
        nch = struct.unpack_from('<b', b, p)[0]
        gid = struct.unpack_from('<b', b, p + 1)[0]
        if nch == 0:
            break
        name = b[p + 2:p + 2 + abs(nch)].decode('latin1').upper()
        q = p + 2 + abs(nch)
        off = struct.unpack_from('<h', b, q)[0]
        if gid < 0:
            groups[-gid] = name
        else:
            r = q + 2
            t = struct.unpack_from('<b', b, r)[0]
            nd = b[r + 1]
            dims = list(b[r + 2:r + 2 + nd])
            r += 2 + nd
            n = 1
            for d in dims:
                n *= d
            raw = b[r:r + n * abs(t)]
            if t == -1:
                w = dims[0] if dims else 0
                val = [raw[i:i + w].decode('latin1').strip() for i in range(0, len(raw), w)] if w else []
            elif t == 4:
                val = list(struct.unpack('<%df' % n, raw))
            elif t == 2:
                val = list(struct.unpack('<%dh' % n, raw))
            else:
                val = list(raw)
            params[(groups.get(gid, str(gid)), name)] = val
        if off == 0:
            break
        p = q + off
    return params


def read(path):
    with open(path, 'rb') as f:
        b = f.read()
    P = _params(b)
    labels = P.get(('ROTATION', 'LABELS'))
    if not labels:
        raise ValueError('no ROTATION section: not a Theia pose file')
    rate = (P.get(('ROTATION', 'RATE')) or P.get(('POINT', 'RATE')) or [300.0])[0]
    start = 512 * (int(P[('ROTATION', 'DATA_START')][0]) - 1)
    nseg = len(labels)
    stride = nseg * 17 * 4
    nfr = (len(b) - start) // stride
    names = [l.replace('_4X4', '').lower() for l in labels]
    segs = {}
    for si, nm in enumerate(names):
        if nm not in SEGS_NEEDED:
            continue
        frames = []
        for f in range(nfr):
            v = struct.unpack_from('<16f', b, start + f * stride + si * 68)
            frames.append(v)
        segs[nm] = frames
    return {'rate': rate, 'frames': nfr, 'segs': segs}


# column-major 4x4: column c is v[4c:4c+3]
def col(v, c):
    return (v[4 * c], v[4 * c + 1], v[4 * c + 2])


def pos(v):
    return col(v, 3)


def _valid(v):
    return v is not None and not any(math.isnan(x) for x in v[:16]) and abs(v[15] - 1) < 1e-3


def _rel_angle(a, b):
    """Angle in degrees of the rotation between two poses (any axis)."""
    # trace(Ra^T Rb) = sum_i dot(col_i(a), col_i(b))
    tr =sum(sum(col(a, i)[k] * col(b, i)[k] for k in range(3)) for i in range(3))
    c = max(-1.0, min(1.0, (tr - 1) / 2))
    return math.degrees(math.acos(c))


def _yaw(v, axis):
    x, y, _ = col(v, axis)
    return math.atan2(y, x)


def _wrap(a):
    while a > math.pi:
        a -= 2 * math.pi
    while a < -math.pi:
        a += 2 * math.pi
    return a


def mechanics(path, throws='R', height_m=None):
    d = read(path)
    rate, n, S = d['rate'], d['frames'], d['segs']
    side = 'r' if throws != 'L' else 'l'
    lead = 'l' if throws != 'L' else 'r'
    hand, uarm, larm = S.get(side + '_hand'), S.get(side + '_uarm'), S.get(side + '_larm')
    pelvis, torso = S.get('pelvis'), S.get('torso')
    if not (hand and pelvis and torso):
        raise ValueError('missing segments')
    dt = 1.0 / rate

    def speed(seg, i):
        a, b = seg[i - 1], seg[i + 1]
        if not (_valid(a) and _valid(b)):
            return None
        pa, pb = pos(a), pos(b)
        return math.dist(pa, pb) / (2 * dt)

    def angvel(seg, i):
        a, b = seg[i - 1], seg[i + 1]
        if not (_valid(a) and _valid(b)):
            return None
        return _rel_angle(a, b) / (2 * dt)

    hs = [None] + [speed(hand, i) for i in range(1, n - 1)] + [None]
    rel = max((i for i in range(n) if hs[i] is not None), key=lambda i: hs[i], default=None)
    if rel is None:
        raise ValueError('no hand data')
    # look for the body peaks in the half second before release and a tenth after
    lo, hi = max(1, rel - int(0.5 * rate)), min(n - 2, rel + int(0.1 * rate))

    def peak(seg):
        if not seg:
            return None, None
        best = (None, None)
        for i in range(lo, hi + 1):
            w = angvel(seg, i)
            if w is not None and (best[0] is None or w > best[0]):
                best = (w, i)
        return best

    out = {'frames': n, 'rate': rate, 'release_frame': rel,
           'hand_speed_mph': round(hs[rel] * 2.23694, 1)}
    seq = []
    for key, seg in (('pelvis', pelvis), ('torso', torso), ('upper_arm', uarm), ('forearm', larm)):
        w, i = peak(seg)
        if w is None:
            continue
        ms = round((i - rel) * 1000 / rate)
        out[key + '_peak_dps'] = round(w)
        out[key + '_peak_ms'] = ms
        seq.append((key, ms))
    # Sequence: pelvis -> torso -> arm. Upper arm and forearm both peak on internal rotation within a few
    # milliseconds of each other at 300 Hz, so their order is not read.
    seq3 = [(k, ms) for k, ms in seq if k in ('pelvis', 'torso', 'upper_arm')]
    order = [k for k, _ in sorted(seq3, key=lambda t: t[1])]
    out['sequence'] = order
    out['sequence_in_order'] = order == ['pelvis', 'torso', 'upper_arm']

    # Hip-shoulder separation: pelvis heading against torso heading in the ground plane (segment x axis),
    # positive when the pelvis is ahead in the direction it turns. Largest value before release.
    ok = [i for i in range(lo, rel + 1) if _valid(pelvis[i]) and _valid(torso[i])]
    if len(ok) > 2:
        turn = _wrap(_yaw(pelvis[ok[-1]], 0) - _yaw(pelvis[ok[0]], 0))
        sgn = 1 if turn >= 0 else -1
        sep = [(sgn * math.degrees(_wrap(_yaw(pelvis[i], 0) - _yaw(torso[i], 0))), i) for i in ok]
        s, i = max(sep)
        out['max_separation_deg'] = round(s)
        out['max_separation_ms'] = round((i - rel) * 1000 / rate)

    # Stride: lead foot at release against the back foot at the balance point (highest lead-foot lift in the
    # second and a half before release, when the back foot is on the rubber), in the ground plane.
    lf, bf = S.get(lead + '_foot'), S.get(side + '_foot')
    if lf and bf:
        win = [i for i in range(max(0, rel - int(1.5 * rate)), rel) if _valid(lf[i]) and _valid(bf[i])]
        bal = max(win, key=lambda i: pos(lf[i])[2], default=None)
        # the lift has to be inside the capture: a peak on the first frames means the capture began after it
        if bal is not None and win and (bal - win[0] < int(0.1 * rate) or rel - bal < int(0.5 * rate)):
            out['stride_note'] = 'no set leg lift in this capture (shuffle, run-up, or capture started late)'
            bal = None
        b0 = pos(bf[bal]) if bal is not None else None
        if bal is not None:
            out['balance_ms'] = round((bal - rel) * 1000 / rate)
        l1 = pos(lf[rel]) if _valid(lf[rel]) else None
        if b0 and l1:
            m = math.hypot(l1[0] - b0[0], l1[1] - b0[1])
            out['stride_m'] = round(m, 2)
            if height_m:
                out['stride_pct_height'] = round(100 * m / height_m)
    return out


if __name__ == '__main__':
    import json
    import sys
    print(json.dumps(mechanics(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else 'R',
                               float(sys.argv[3]) if len(sys.argv) > 3 else None), indent=1))
