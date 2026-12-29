#!/usr/bin/env python3
"""build-hero.py <rigged.glb> <assetsDir>
Fits a rigged GLB with GTA-style joint names onto the 13-bone skeleton of src/characters.js, keeping its own skin weights.
Adds (or replaces) the mesh 'hero' in peds.json / peds.bin and writes hero.webp."""
import sys, os, io, json
import numpy as np
from PIL import Image
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import glbskin
SRC, OUT = sys.argv[1:3]; d = glbskin.read(SRC); K = 1.80 / np.ptp(d['P'][:, 1]); y0 = d['P'][:, 1].min()
turn = lambda p: np.stack([-p[:, 2], p[:, 1] - y0, p[:, 0]], 1) * K                            # it faces +X, the game faces +Z with its left on +X
P, Jp = turn(d['P']), turn(d['J']); J = {n.rsplit('_', 1)[0].lower(): p for n, p in zip(d['names'], Jp)}
mid = P[(P[:, 1] > 1.05) & (P[:, 1] < 1.4) & (np.abs(P[:, 0]) < .15)]; zc = (mid[:, 2].min() + mid[:, 2].max()) / 2
REST = np.array([[0, .95, 0], [0, 1.12, 0], [0, 1.52, 0], [.215, 1.43, 0], [.235, 1.15, 0], [-.215, 1.43, 0], [-.235, 1.15, 0], [.1, .92, 0], [.105, .49, 0], [-.1, .92, 0], [-.105, .49, 0], [.104, .09, 0], [-.104, .09, 0]])
def rot_to(a, b):
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); c = a @ b; k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]]); return np.eye(3) + k + k @ k / (1 + c)
def limb(a, b, A, B):
    """moves a vertex cloud from segment a-b to segment A-B, stretching along it only"""
    M = rot_to(b - a, B - A); u = (B - A) / np.linalg.norm(B - A); k = np.linalg.norm(B - A) / np.linalg.norm(b - a); return lambda p: (lambda q: q + np.outer((q @ u) * (k - 1), u) + A)((p - a) @ M.T), M
bone = {'swaist': 0, 'storso': 1, 'shead': 2, 'supperarml': 3, 'slowerarml': 4, 'slhand': 4, 'supperarmr': 5, 'slowerarmr': 6, 'srhand': 6, 'supperlegl': 7, 'slowerlegl': 8, 'supperlegr': 9, 'slowerlegr': 10, 'sfootl': 11, 'sfootr': 12}
trunk = lambda p: p - [0, 0, zc]; move = {n: trunk for n in ('swaist', 'smid', 'storso', 'shead')}
for s, sg in (('l', 1), ('r', -1)):
    S, E, H = J['supperarm' + s], J['slowerarm' + s], J['s' + s + 'hand']; A, B, C = np.array([sg * .232, 1.435, 0]), np.array([sg * .245, 1.15, 0]), np.array([sg * .245, .895, 0])
    move['supperarm' + s] = limb(S, E, A, B)[0]; f, M = limb(E, H, B, C); move['slowerarm' + s] = f; move['s' + s + 'hand'] = lambda p, H=H, M=M, C=C: (p - H) @ M.T + C
    T, N, F = J['supperleg' + s], J['slowerleg' + s], J['sfoot' + s]; a = np.array([sg * .1, .94, 0]); b = REST[8 if sg > 0 else 10]; c = np.array([sg * .104, F[1], -.01])
    move['supperleg' + s] = limb(T, N, a, b)[0]; move['slowerleg' + s] = limb(N, F, b, c)[0]; move['sfoot' + s] = lambda p, F=F, c=c: p - F + c
N, W = np.zeros_like(P), np.zeros((len(P), 13))
for i, n in enumerate(d['names']):
    w = d['W'][:, i]; n = n.rsplit('_', 1)[0].lower()
    if not w.any(): continue
    N += w[:, None] * move[n](P)
    if n == 'smid': W[:, 0] += w / 2; W[:, 1] += w / 2
    else: W[:, bone[n]] += w
_, iv = np.unique(np.round(P * 2000).astype(int), axis=0, return_inverse=True); iv = iv.ravel(); t = N.reshape(-1, 3, 3); fn = np.repeat(np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]), 3, 0); acc = np.zeros((iv.max() + 1, 3)); np.add.at(acc, iv, fn); nn = acc[iv]; nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
top = np.argsort(-W, 1)[:, :2]; wt = np.take_along_axis(W, top, 1); w0 = np.round(wt[:, 0] / wt.sum(1) * 255).astype(int); U = np.c_[d['U'][:, 0], 1 - d['U'][:, 1]]
rec = np.concatenate([np.round(N * 10000), np.round(nn * 32000), np.round(U * 32000), top, w0[:, None]], 1).astype('<i2'); uq, ix = np.unique(rec, axis=0, return_inverse=True); ix = ix.ravel().astype('<u2')
meta = json.load(open(OUT + '/peds.json')); data = np.fromfile(OUT + '/peds.bin', '<i2'); old = meta['meshes'].pop('hero', None)
if old: data = data[:old['v'][0]]                                                              # hero is always last
off = len(data); meta['meshes']['hero'] = dict(v=[off, len(uq)], i=[off + uq.size, len(ix)], tex='hero.webp')
open(OUT + '/peds.bin', 'wb').write(data.astype('<i2').tobytes() + uq.tobytes() + ix.tobytes()); json.dump(meta, open(OUT + '/peds.json', 'w'), separators=(',', ':'))
Image.open(io.BytesIO(d['image'])).convert('RGB').save(OUT + '/hero.webp', quality=90, method=6); print('hero', len(ix) // 3, 'triangles', len(uq), 'vertices', N.min(0).round(2), N.max(0).round(2), os.path.getsize(OUT + '/hero.webp') // 1024, 'KB texture')
