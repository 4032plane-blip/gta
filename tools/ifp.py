"""Minimal reader for RenderWare ANPK .ifp packs -> {clip: {bone: (parentless) [(t, quat xyzw, pos|None)]}}"""
import struct
def read(path):
    b = open(path, 'rb').read(); assert b[:4] == b'ANPK', 'only ANPK packs are supported'
    al = lambda s: (s + 3) & ~3
    def chunk(p): return b[p:p + 4], struct.unpack_from('<I', b, p + 4)[0], p + 8
    p = 8; t, s, d = chunk(p); n = struct.unpack_from('<i', b, d)[0]; p = d + al(s); out = {}
    for _ in range(n):
        t, s, d = chunk(p); assert t == b'NAME'; name = b[d:d + s].split(b'\0')[0].decode(); p = d + al(s)
        t, s, d = chunk(p); assert t == b'DGAN'; end = d + s; t, s2, d2 = chunk(d); count = struct.unpack_from('<i', b, d2)[0]; p = d2 + al(s2); bones = {}
        for _ in range(count):
            t, s, d = chunk(p); assert t == b'CPAN'; nxt = d + s; t, s2, d2 = chunk(d); assert t == b'ANIM', t
            bone = b[d2:d2 + 28].split(b'\0')[0].decode('latin1').strip().lower(); fr = struct.unpack_from('<i', b, d2 + 28)[0]; keys = []
            if fr:
                t, s3, d3 = chunk(d2 + al(s2)); st = {b'KR00': 20, b'KRT0': 32, b'KRTS': 44}[t]
                for i in range(fr): f = struct.unpack_from(f'<{st // 4}f', b, d3 + i * st); keys.append((f[-1], f[:4], f[4:7] if st > 20 else None))
            bones[bone] = keys; p = nxt
        out[name] = bones; p = end
    return out
