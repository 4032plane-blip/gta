#!/usr/bin/env python3
"""fix-hands.py <assetsDir>  - run after rig-peds.py. The automatic rigger can glue a finger to the hip (or a coat hem to the hand),
which stretches into a spike when the arm goes up. Every vertex on such a seam joins the side most of its neighbours belong to."""
import sys, json
import numpy as np
from collections import Counter
A = sys.argv[1] + '/'; j = json.load(open(A + 'peds.json')); D = np.fromfile(A + 'peds.bin', '<i2')
for name, m in j['meshes'].items():
    if m.get('tex'): continue                                                    # came with its own weights
    o, c = m['v']; V = D[o:o + c * 11].reshape(-1, 11); I = D[m['i'][0]:m['i'][0] + m['i'][1]].astype('<u2').reshape(-1, 3).astype(int)
    _, g = np.unique(np.round(V[:, :3] / 20).astype(int), axis=0, return_inverse=True); g = g.ravel(); n = g.max() + 1; B = [None] * n
    for v in range(c): B[g[v]] = tuple(V[v, 8:11])
    nb = [set() for _ in range(n)]
    for t in g[I]:
        for a in t: nb[a].update(b for b in t if b != a)
    side = lambda b: b[0] if b[0] in (4, 6) else 0 if b[0] in (0, 7, 8, 9, 10) else -1; total = 0
    # a separate piece (trouser leg, coat hem, handbag) that only partly follows a forearm, with no upper arm in it, belongs to
    # whichever has most of it
    p = list(range(n))
    def root(a):
        while p[a] != a: p[a] = p[p[a]]; a = p[a]
        return a
    for t in g[I]: p[root(t[0])] = root(t[1]); p[root(t[1])] = root(t[2])
    parts = {}
    for v in range(n): parts.setdefault(root(v), []).append(v)
    for vs in parts.values():
        bones = {B[v][0] for v in vs}; body = [v for v in vs if B[v][0] not in (4, 6)]
        if len(vs) < 6 or bones & {3, 5} or not body or len(body) == len(vs): continue
        arms = Counter(B[v][0] for v in vs if B[v][0] in (4, 6)); arm, k = arms.most_common(1)[0]
        if k > .6 * len(vs):                                                     # mostly hand: all of it is
            for v in body: B[v] = (arm, arm, 255); total += 1
            continue
        pos = {v: V[np.argmax(g == v), :3].astype(float) for v in vs}
        for v in vs:
            if B[v][0] in (4, 6): B[v] = B[min(body, key=lambda q: ((pos[q] - pos[v]) ** 2).sum())]; total += 1
    for _ in range(12):
        new = {}
        for v in range(n):
            s = side(B[v])
            if s < 0: continue
            around = [B[q] for q in nb[v]]; k = Counter(side(b) for b in around if side(b) >= 0)
            if len(k) < 2: 
                if not k or s in k: continue
            t = k.most_common(1)[0][0]
            if t != s and k[t] > k.get(s, 0): new[v] = (t, t, 255) if t else Counter(b for b in around if side(b) == 0).most_common(1)[0][0]
        if not new: break
        total += len(new); [B.__setitem__(v, b) for v, b in new.items()]
    for v in range(c): V[v, 8:11] = B[g[v]]
    left = {frozenset((a, b)) for t in g[I] for a in t for b in t if side(B[a]) > 0 and side(B[b]) == 0}; print(f'{name:12} moved {total:3}  seams left {len(left)}')
D.tofile(A + 'peds.bin')
