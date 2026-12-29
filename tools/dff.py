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

def _kids(b, p, e):
    while p + 12 <= e: t, s, v = struct.unpack_from('<III', b, p); yield t, p + 12, min(p + 12 + s, len(b)), v; p += 12 + s
def model(path):
    """General reader: [{name, parent, local 4x4, world 4x4, pos, nor|None, uv, tri, mat, mats:[(rgba, texture)]}] - one entry per frame."""
    b = open(path, 'rb').read(); _, cs, ce, _ = next(_kids(b, 0, len(b))); fr, names, geos, atoms = [], [], [], []
    def name(s, e):
        for t, a, z, _ in _kids(b, s, e):
            if t == 0x253f2fe: return b[a:z].split(b'\0')[0].decode('latin1').strip().lower()
        return ''
    for t, s, e, v in _kids(b, cs, ce):
        if t == 14:
            for t2, a, z, _ in _kids(b, s, e):
                if t2 == 1:
                    for i in range(struct.unpack_from('<I', b, a)[0]): f = struct.unpack_from('<12fii', b, a + 4 + i * 56); m = np.eye(4); m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = f[0:3], f[3:6], f[6:9], f[9:12]; fr.append((m, f[12]))
                elif t2 == 3: names.append(name(a, z))
        elif t == 26:
            for t2, a, z, _ in _kids(b, s, e):
                if t2 != 15: continue
                g = {'mats': [], 'nor': None}
                for t3, c, d, vv in _kids(b, a, z):
                    if t3 == 1:
                        fl, nt, nv, nm = struct.unpack_from('<IIII', b, c); p = c + 16 + (12 if vv < 0x1003FFFF else 0); assert not fl & 0x1000000, 'native geometry'
                        if fl & 8: p += 4 * nv
                        sets = (fl >> 16 & 255) or (2 if fl & 0x80 else 1 if fl & 4 else 0); g['uv'] = np.frombuffer(b, '<f4', nv * 2, p).reshape(-1, 2) if sets else np.zeros((nv, 2), 'f4'); p += 8 * nv * sets
                        tr = np.frombuffer(b, '<u2', nt * 4, p).reshape(-1, 4); g['tri'] = tr[:, [1, 0, 3]]; g['mat'] = tr[:, 2]; p += 8 * nt + 24; g['pos'] = np.frombuffer(b, '<f4', nv * 3, p).reshape(-1, 3); p += 12 * nv
                        if fl & 16: g['nor'] = np.frombuffer(b, '<f4', nv * 3, p).reshape(-1, 3)
                    elif t3 == 8:
                        ms = []; idx = []
                        for t4, h, i, _ in _kids(b, c, d):
                            if t4 == 1: n = struct.unpack_from('<I', b, h)[0]; idx = struct.unpack_from(f'<{n}i', b, h + 4)
                            elif t4 == 7:
                                col, tex = None, None
                                for t5, j, k, _ in _kids(b, h, i):
                                    if t5 == 1: col = tuple(b[j + 4:j + 8])
                                    elif t5 == 6:
                                        for t6, l, m, _ in _kids(b, j, k):
                                            if t6 == 2 and tex is None: tex = b[l:m].split(b'\0')[0].decode('latin1').lower()
                                ms.append((col, tex))
                        it = iter(ms)
                        for q in idx: g['mats'].append(next(it) if q < 0 else g['mats'][q])
                    elif t3 == 3:                       # the render-order table holds the material split the original renderer really uses
                        for t4, h, i, _ in _kids(b, c, d):
                            if t4 != 0x50e: continue
                            strip, nm, _tot = struct.unpack_from('<III', b, h); p = h + 12; tr, mt = [], []
                            for _m in range(nm):
                                n, mi = struct.unpack_from('<II', b, p); ix = np.frombuffer(b, '<u4', n, p + 8).astype(int); p += 8 + 4 * n
                                q = np.stack([ix[:-2], ix[1:-1], ix[2:]], -1) if strip and n > 2 else ix[:n // 3 * 3].reshape(-1, 3)
                                if strip and n > 2: q[1::2] = q[1::2, ::-1]
                                q = q[(q[:, 0] != q[:, 1]) & (q[:, 1] != q[:, 2]) & (q[:, 0] != q[:, 2])]; tr.append(q); mt.append(np.full(len(q), mi))
                            if tr and sum(map(len, tr)): g['tri'], g['mat'] = np.concatenate(tr), np.concatenate(mt)
                geos.append(g)
        elif t == 20: atoms.append(struct.unpack_from('<II', b, next(_kids(b, s, e))[1]))
    out = []
    for (m, p), n in zip(fr, names): out.append({'name': n, 'parent': p, 'local': m, 'world': m if p < 0 else out[p]['world'] @ m, 'geo': []})
    for f, g in atoms: out[f]['geo'].append(geos[g])
    return out

def textures(path):
    """{name: PIL RGBA image} from a .txd (PC and Xbox-ported, palettised, 16/32-bit or DXT)."""
    import io
    from PIL import Image
    b = open(path, 'rb').read(); _, s, e, _ = next(_kids(b, 0, len(b))); out = {}
    for t, a, z, _ in _kids(b, s, e):
        if t != 21: continue
        c = next(_kids(b, a, z))[1]; plat = struct.unpack_from('<I', b, c)[0]; name = b[c + 8:c + 40].split(b'\0')[0].decode('latin1').lower(); fmt, alpha, w, h, depth, mips, typ, comp = struct.unpack_from('<IIHHBBBB', b, c + 72); p = c + 88; pal = None
        if plat == 9: four = struct.pack('<I', alpha); comp = {b'DXT1': 1, b'DXT3': 3, b'DXT5': 5}.get(four, 0)
        if plat == 5: comp = {0xc: 1, 0xd: 3, 0xe: 3, 0xf: 5}.get(comp, comp)
        if fmt & 0x2000: pal = np.frombuffer(b, 'u1', 1024, p).reshape(256, 4); p += 1024
        elif fmt & 0x4000: k = 32 if plat != 5 else 32; pal = np.frombuffer(b, 'u1', k * 4, p).reshape(-1, 4); p += k * 4
        size = struct.unpack_from('<I', b, p)[0] if plat != 5 else 0; p += 0 if plat == 5 else 4
        if comp:
            n = max(1, w // 4) * max(1, h // 4) * (8 if comp == 1 else 16); hd = struct.pack('<4s7I44x', b'DDS ', 124, 0x1007, h, w, 0, 0, 0) + struct.pack('<II4s5I', 32, 4, b'DXT%d' % comp, 0, 0, 0, 0, 0) + struct.pack('<5I', 0x1000, 0, 0, 0, 0); out[name] = Image.open(io.BytesIO(hd + b[p:p + n])).convert('RGBA'); continue
        if pal is not None: px = pal[np.frombuffer(b, 'u1', w * h, p).reshape(h, w)]
        elif depth == 32: px = np.frombuffer(b, 'u1', w * h * 4, p).reshape(h, w, 4)[..., [2, 1, 0, 3]].copy(); px[..., 3] = 255 if fmt & 0xf00 == 0x600 else px[..., 3]
        else:
            q = np.frombuffer(b, '<u2', w * h, p).reshape(h, w).astype(int); f = fmt & 0xf00; S = lambda s, n: ((q >> s & (1 << n) - 1) * 255 // ((1 << n) - 1)).astype('u1'); o = np.full((h, w), 255, 'u1')
            px = np.stack({0x200: [S(11, 5), S(5, 6), S(0, 5), o], 0x100: [S(10, 5), S(5, 5), S(0, 5), S(15, 1)], 0x300: [S(8, 4), S(4, 4), S(0, 4), S(12, 4)]}.get(f, [S(10, 5), S(5, 5), S(0, 5), o]), -1)
        out[name] = Image.fromarray(px.astype('u1'), 'RGBA')
    return out
