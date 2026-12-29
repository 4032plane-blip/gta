#!/usr/bin/env python3
"""rig-peds.py <people.obj> <textureDir> <assetsDir> [swat.dff swat.bmp soldier.obj soldier.png]
Auto-rigs a line-up of unrigged people onto the 13-bone skeleton of src/characters.js -> peds.json, peds.bin, peds.png
Steps per person: normalise size/heading, locate joints, distance-based skin weights, then un-pose the A-stance into the shared
bind pose (arms and legs straight down) so every retargeted clip fits every person."""
import sys, json, glob, os
import numpy as np
from PIL import Image
OBJ, TEX, OUT = sys.argv[1:4]
# OBJ object name (split people: suffix groups them) -> game name
NAMES = {'default': 'jacketHat', 'default 1': 'coatHat', 'default 2': 'womanCoat', 'default 3': 'womanFlares', 'split0': 'coat', 'default 4': 'womanSkirt', 'default 5': 'butler', 'split1': 'varsity', 'split2': 'womanSuit', 'split3': 'cop', 'split4': 'agent'}
REST = np.array([[0, .95, 0], [0, 1.12, 0], [0, 1.52, 0], [.215, 1.43, 0], [.235, 1.15, 0], [-.215, 1.43, 0], [-.235, 1.15, 0], [.1, .92, 0], [.105, .49, 0], [-.1, .92, 0], [-.105, .49, 0], [.104, .09, 0], [-.104, .09, 0]])
def read_obj(path):
    V, T, groups, cur = [], [], {}, None
    for l in open(path, errors='replace'):
        p = l.split()
        if not p: continue
        if p[0] == 'v': V.append([float(x) for x in p[1:4]])
        elif p[0] == 'vt': T.append([float(x) for x in p[1:3]])
        elif p[0] == 'o': n = l[2:].strip(); k = n if n.startswith('default') else 'split' + (n.split()[1] if ' ' in n else '0'); cur = groups.setdefault(k, [])
        elif p[0] == 'f': cur = groups.setdefault('all', []) if cur is None else cur; cur.append([[int(a) - 1 for a in q.split('/')[:2]] for q in p[1:4]])
    V, T = np.array(V), np.array(T); return {k: (V[np.array(f)[:, :, 0]], T[np.array(f)[:, :, 1]]) for k, f in groups.items()}
people = {NAMES[k]: v for k, v in read_obj(OBJ).items()}; extra = {}                  # triangles (N,3,3) facing -Z, uvs with v up
if len(sys.argv) > 7:
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import dff
    _, parts = dff.read(sys.argv[4]); p = np.concatenate([q for _, q, _ in parts]); u = np.concatenate([q for *_, q in parts]).copy(); u[..., 1] = 1 - u[..., 1]; people['swat'] = (np.stack([p[..., 0], p[..., 2], -p[..., 1]], -1), u); extra['swat'] = sys.argv[5]
    p, u = read_obj(sys.argv[6])['all']; people['soldier'] = (np.stack([-p[..., 1], p[..., 0], p[..., 2]], -1), u); extra['army'] = sys.argv[7]     # modelled lying on its side
def segd(P, a, b): d = b - a; t = np.clip(((P - a) @ d) / (d @ d), 0, 1); return np.linalg.norm(P - a - t[:, None] * d, axis=1)
def rot_to(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; K = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + K + K @ K / (1 + c)
blob, meta, off = [], {}, 0
ADJ = {0: (1, 7, 9), 1: (0, 2, 3, 5), 2: (1,), 3: (1, 4), 4: (3,), 5: (1, 6), 6: (5,), 7: (0, 8), 8: (7, 11), 9: (0, 10), 10: (9, 12), 11: (8,), 12: (10,)}
for name, (tris, uvs) in people.items():
    P = tris.reshape(-1, 3).copy(); U = uvs.copy()
    n0 = np.cross(P[1::3] - P[::3], P[2::3] - P[::3]); ctr = P.reshape(-1, 3, 3).mean(1)
    if (n0[:, [0, 2]] * (ctr - np.median(ctr, 0))[:, [0, 2]]).sum() < 0: P = P.reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3); U = U[:, ::-1].copy()      # make winding outward
    P[:, [0, 2]] *= -1                                                       # the line-up faces -Z, the game faces +Z
    h = np.ptp(P[:, 1]); P[:, 1] -= P[:, 1].min(); P *= (1.72 if name.startswith('woman') else 1.80) / h; P[:, [0, 2]] -= np.median(P[P[:, 1] > .9][:, [0, 2]], 0)
    # heading: the line between the hands is the sideways axis
    lo = (P[:, 1] > .62) & (P[:, 1] < 1.02); q = P[lo]; ax = np.abs(q[:, 0]).max(); L, R = q[q[:, 0] > ax * .8].mean(0), q[q[:, 0] < -ax * .8].mean(0); yawfix = a = np.arctan2(L[2] - R[2], L[0] - R[0]); c, s = np.cos(a), np.sin(a); P[:, [0, 2]] = P[:, [0, 2]] @ np.array([[c, -s], [s, c]])
    # upright: shin-to-head lean
    lean = np.median(P[P[:, 1] > 1.5][:, 2]) - np.median(P[(P[:, 1] > .15) & (P[:, 1] < .5)][:, 2]); P[:, 2] -= (P[:, 1] - .9) * lean / 1.35; mid = P[(P[:, 1] > 1.0) & (P[:, 1] < 1.35) & (np.abs(P[:, 0]) < .2)]; P[:, 2] -= (mid[:, 2].min() + mid[:, 2].max()) / 2
    legm = P[(P[:, 1] < .1)]; P[:, 0] -= (legm[:, 0].min() + legm[:, 0].max()) / 2
    q = P[(P[:, 1] > .6) & (P[:, 1] < 1.0)]; J = REST.copy(); tip = {}; sh = np.abs(P[(P[:, 1] > 1.34) & (P[:, 1] < 1.44)][:, 0]).max() - .065
    for s, (ua, fa, th, sn, ft) in ((1, (3, 4, 7, 8, 11)), (-1, (5, 6, 9, 10, 12))):
        X = q[:, 0] * s; hand = q[X > X.max() - .07].mean(0); J[ua] = [s * min(sh, .235), 1.40, 0]; d = hand - J[ua]; Lh = np.linalg.norm(d); tip[s] = hand + d / Lh * .05; J[fa] = J[ua] + d * .47 + np.array([s * .015, 0, -.012])
        foot = P[(P[:, 1] < .09) & (P[:, 0] * s > 0)]; ankx = (foot[:, 0].min() + foot[:, 0].max()) / 2; back = foot[:, 2].min(); J[ft] = [ankx, .09, back + .075]; J[th] = [s * .092, .92, 0]; J[sn] = (J[th] + J[ft]) / 2 + np.array([0, -.005, .012])
    seg = [(J[0] + [0, -.04, 0], J[1], .155), (J[1], [0, 1.40, 0], .165), ([0, 1.56, .01], [0, 1.70, .01], .10)]; seg = [(np.array(a, float), np.array(b, float), r) for a, b, r in seg]
    seg += [(J[3], J[4], .062), (J[4], tip[1], .05), (J[5], J[6], .062), (J[6], tip[-1], .05), (J[7], J[8], .085), (J[8], J[11], .06), (J[9], J[10], .085), (J[10], J[12], .06), (J[11] - [0, .05, .03], J[11] + [0, -.05, .15], .05), (J[12] - [0, .05, .03], J[12] + [0, -.05, .15], .05)]
    D = np.stack([segd(P, a, b) / r for a, b, r in seg], 1); x, y = P[:, 0], P[:, 1]
    for j in (3, 4, 7, 8, 11): D[x < -.012, j] = 99
    for j in (5, 6, 9, 10, 12): D[x > .012, j] = 99
    D[y > 1.53, :2] = 99; D[y > 1.53, 3:] = 99; D[y < 1.44, 2] = 99; D[y > .16][:, 11:] = 99; D[y > .15, 11:] = 99; D[y < .10, 7:11] = 99; D[y < .74, :7] = np.where(np.minimum(D[y < .74, 7:9].min(1), D[y < .74, 9:11].min(1))[:, None] < 2.6, np.where(np.arange(7) < 3, 99, D[y < .74, :7]), D[y < .74, :7])
    for s, fa in ((1, 4), (-1, 6)): hand = (y > .55) & (y < 1.0) & (x * s > abs(tip[s][0]) - .11); D[hand, :] = 99; D[hand, fa] = .5      # fingers never stick to the thigh
    best = D.argmin(1)
    for j, near in ADJ.items(): D[np.ix_(best == j, [k for k in range(13) if k != j and k not in near])] = 99      # blend only across real joints
    W = 1 / np.maximum(D, .12) ** 7; W[np.arange(len(W)), :] *= (W >= np.sort(W, 1)[:, -2:-1]); W /= W.sum(1, keepdims=True); W[W < .06] = 0; W /= W.sum(1, keepdims=True)
    # un-pose: rotate every limb segment to vertical and stretch it to the rig's length
    tgt_end = {3: REST[4], 4: REST[4] + [0, -.30, 0], 5: REST[6], 6: REST[6] + [0, -.30, 0], 7: REST[8], 8: REST[11], 9: REST[10], 10: REST[12]}; src_end = {3: J[4], 4: tip[1], 5: J[6], 6: tip[-1], 7: J[8], 8: J[11], 9: J[10], 10: J[12]}; N = np.zeros_like(P)
    for j in range(13):
        if j in tgt_end:
            a, b = src_end[j] - J[j], tgt_end[j] - REST[j]; M = rot_to(a, b); u = b / np.linalg.norm(b); k = np.linalg.norm(b) / np.linalg.norm(a); loc = (P - J[j]) @ M.T; al = loc @ u; loc += np.outer(al * (k - 1), u); q = loc + REST[j]
        else: q = P - J[j] + REST[j]
        N += W[:, j:j + 1] * q
    # uv back into 0..1 per triangle, smooth normals across coincident points
    U -= np.floor(U.mean(1, keepdims=True)); U = np.clip(U, .004, .996).reshape(-1, 2); pk = np.round(P * 500).astype(int); _, iv = np.unique(pk, axis=0, return_inverse=True); iv = iv.ravel(); tri = N.reshape(-1, 3, 3); fn = np.repeat(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), 3, 0); acc = np.zeros((iv.max() + 1, 3)); np.add.at(acc, iv, fn); nn = acc[iv]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
    top = np.argsort(-W, 1)[:, :2]; wt = np.take_along_axis(W, top, 1); w0 = np.round(wt[:, 0] / wt.sum(1) * 255).astype(int)
    rec = np.concatenate([np.round(N * 10000), np.round(nn * 32000), np.round(U * 32000), top, w0[:, None]], 1).astype('<i2'); uq, ix = np.unique(rec, axis=0, return_inverse=True); ix = ix.ravel().astype('<u2')
    meta[name] = dict(v=[off, len(uq)], i=[off + uq.size, len(ix)]); blob += [uq.tobytes(), ix.tobytes()]; off += uq.size + len(ix); print(f'{name:12} tris {len(ix)//3:5} verts {len(uq):5} yaw fix {np.degrees(yawfix):6.1f} lean {lean:5.2f} shoulder {sh:.3f} hand {tip[1].round(2)}')
open(OUT + '/peds.bin', 'wb').write(b''.join(blob))
# 4x4 atlas of 128px cells
files = [(os.path.basename(p)[:-4], p) for p in sorted(glob.glob(TEX + '/*.png'))] + list(extra.items()); A = Image.new('RGB', (512, 512), 'white'); cells = {}
for i, (n, p) in enumerate(files): A.paste(Image.open(p).convert('RGB').resize((128, 128), Image.LANCZOS), (i % 4 * 128, i // 4 * 128)); cells[n] = i
A.save(OUT + '/peds.png', optimize=True); json.dump({'cells': cells, 'meshes': meta}, open(OUT + '/peds.json', 'w'), separators=(',', ':')); print(os.path.getsize(OUT + '/peds.bin') // 1024, 'KB')
