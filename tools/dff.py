"""Minimal RenderWare .dff reader for segmented (one mesh per bone) characters.
read(path) -> frames {name: 4x4 world matrix}, parts [(bone, tris Nx3x3 world positions, uvs Nx3x2)]"""
import struct
import numpy as np
def read(path):
    b = open(path, 'rb').read()
    def kids(p, e):
        while p + 12 <= e: t, s, v = struct.unpack_from('<III', b, p); yield t, p + 12, p + 12 + s, v; p += 12 + s
    _, cs, ce, _ = next(kids(0, len(b))); frames, names, geos, atoms = [], [], [], []
    for t, s, e, v in kids(cs, ce):
        if t == 14:
            for t2, s2, e2, _ in kids(s, e):
                if t2 == 1:
                    for i in range(struct.unpack_from('<I', b, s2)[0]): f = struct.unpack_from('<12fii', b, s2 + 4 + i * 56); m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = f[0:3], f[3:6], f[6:9], f[9:12]; frames.append((m, f[12]))
                elif t2 == 3:
                    nm = ''
                    for t3, s3, e3, _ in kids(s2, e2):
                        if t3 == 0x253f2fe: nm = b[s3:e3].split(b'\0')[0].decode('latin1').lower()
                    names.append(nm)
        elif t == 26:
            for t2, s2, e2, _ in kids(s, e):
                if t2 != 15: continue
                p = next(kids(s2, e2))[1]; fl, nt, nv, nm = struct.unpack_from('<IIII', b, p); p += 16 + (12 if v < 0x1003FFFF else 0)
                if fl & 8: p += 4 * nv
                uv = np.zeros((nv, 2)); sets = (fl >> 16 & 255) or (1 if fl & 4 else 0)
                if sets: uv = np.frombuffer(b, '<f4', nv * 2, p).reshape(-1, 2); p += 8 * nv * sets
                tri = np.frombuffer(b, '<u2', nt * 4, p).reshape(-1, 4)[:, [1, 0, 3]]; p += 8 * nt + 16 + 8; geos.append((np.frombuffer(b, '<f4', nv * 3, p).reshape(-1, 3), uv, tri))
        elif t == 20: atoms.append(struct.unpack_from('<II', b, next(kids(s, e))[1]))
    W = []
    for m, p in frames: W.append(m if p < 0 else W[p] @ m)
    parts = [(names[f], (geos[g][0] @ W[f][:3, :3].T + W[f][:3, 3])[geos[g][2]], geos[g][1][geos[g][2]]) for f, g in atoms]
    return {n: w for n, w in zip(names, W)}, parts
