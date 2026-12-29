#!/usr/bin/env python3
"""find-props.py <dumpDir> <out.json>   (needs numpy scipy; dumpDir comes from optimize-map.mjs --dump)
The map is one big mesh. This finds the street furniture in it: triangles are split into connected pieces, identical pieces are matched
(same triangles, any rotation), and pieces that always sit together become one object. Objects listed in WANT are written out as
{types: [{name, tris of one copy, origin, size, glow}], items: [[type, x, y, z, yaw | quaternion]], skip: triangles to leave out of the static city}."""
import sys, json
import numpy as np
from collections import defaultdict, Counter
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree
D, OUT = sys.argv[1:3]; S = 2.4                                                 # GLB units -> metres, as in world.js
# name: [(triangles, height, footprint diagonal)], in metres. Picked by eye from pictures of every repeated object.
WANT = dict(
    lamp=[(65, 12.6, 4.3), (44, 9.4, 3.5), (44, 8.3, 2.4), (60, 14.7, 9.1), (41, 6.7, 1.1), (50, 6.9, 1.1), (75, 6.3, 1.6), (82, 6.9, 2.1), (36, 12.1, 3.9)],
    signal=[(219, 8.8, 9.4)], payphone=[(48, 2.2, .9)], newsbox=[(32, 1.5, .9)], cardboard=[(12, 1.1, 1.7), (12, .8, 1.4), (14, 1.0, 1.2)], crate=[(12, 1.5, 2.3)],
    dumpster=[(66, 2.1, 3.4)], cone=[(20, 1.0, 1.0)], barrel=[(156, 1.4, 1.4)], bench=[(164, 1.0, 3.2), (140, 1.0, 3.2)], bin=[(68, 1.0, 1.1)], basket=[(68, 1.6, 1.6)],
    drum=[(74, 1.7, 1.0)], hydrant=[(158, 1.3, .9)], sign=[(32, 3.5, .7)], barrier=[(60, 1.0, 2.1)], table=[(76, 2.7, 3.4)])
P = np.fromfile(D + '/pos.f32', 'f4').reshape(-1, 3).astype('f8') * S; T = np.fromfile(D + '/tex.u16', 'u2'); n = len(T)
_, g = np.unique(np.round(P / S * 50).astype(np.int64) @ np.array([1, 1 << 20, 1 << 40]), return_inverse=True); g = g.ravel().reshape(-1, 3); m = g.max() + 1
_, l = connected_components(coo_matrix((np.ones(2 * n), (np.r_[g[:, 0], g[:, 1]], np.r_[g[:, 1], g[:, 2]])), shape=(m, m)), False); c = l[g[:, 0]]
o = np.argsort(c, kind='stable'); s = np.r_[0, np.flatnonzero(np.diff(c[o])) + 1]; e = np.r_[s, n]; Q = P.reshape(-1, 3, 3)
mn = np.minimum.reduceat(Q.min(1)[o], s); mx = np.maximum.reduceat(Q.max(1)[o], s); cnt = np.diff(e); d = mx - mn
tris = lambda i: o[e[i]:e[i + 1]]; verts = lambda i: Q[tris(i)].reshape(-1, 3)
# ---- identical pieces
same = defaultdict(list); sig, tr, num = {}, {}, Counter()
for i in np.flatnonzero((d[:, 1] < 20) & (np.hypot(d[:, 0], d[:, 2]) < 16) & (cnt >= 2) & (cnt < 1500) & (d.max(1) > .15)): same[int(cnt[i]), T[tris(i)].tobytes()].append(i)
for v in same.values():
    if len(v) < 4: continue
    V = [verts(i) for i in v]; C = np.array([x.mean(0) for x in V]); X = np.array([x - q for x, q in zip(V, C)]); left = np.arange(len(v))
    while len(left):
        r = X[left[0]]; U, _, W = np.linalg.svd(np.einsum('nvi,vj->nij', X[left], r)); U[:, :, 2] *= np.sign(np.linalg.det(U @ W))[:, None]; R = U @ W
        ok = np.sqrt(((X[left] - np.einsum('nij,vj->nvi', R, r)) ** 2).sum(2).max(1)) < .06 + .004 * np.abs(r).max(); ok[0] = True; j = len(num)
        for q, rr in zip(left[ok], R[ok]): sig[v[q]] = j; tr[v[q]] = (rr, C[q])
        num[j] = int(ok.sum()); left = left[~ok]
# ---- pieces that keep the same distance from each other wherever they appear
cell = defaultdict(list); inst = [i for i in sig if num[sig[i]] >= 8]; near = defaultdict(list); pairs = set()
for i in inst:
    for a in range(int(mn[i][0] // 6), int(mx[i][0] // 6) + 1):
        for b in range(int(mn[i][2] // 6), int(mx[i][2] // 6) + 1): cell[a, b].append(i)
for v in cell.values():
    v = np.array(v); A, B = mn[v], mx[v]
    for x in range(len(v)):
        for y in v[x + 1:][np.all((A[x] - .12 <= B[x + 1:]) & (B[x] + .12 >= A[x + 1:]), 1)]: pairs.add((v[x], y) if sig[v[x]] <= sig[y] else (y, v[x]))
for a, b in pairs: near[sig[a], sig[b]].append((a, b, tr[a][0].T @ (tr[b][1] - tr[a][1])))
up = {i: i for i in inst}
def root(a):
    while up[a] != a: up[a] = up[up[a]]; a = up[a]
    return a
for (x, y), v in near.items():
    k = .55 * min(num[x], num[y])
    if len(v) < k: continue
    q = np.array([z[2] for z in v])
    for (a, b, _), h in zip(v, cKDTree(q).query_ball_point(q, .12)):
        if len(h) >= k: up[root(a)] = root(b)
objs = defaultdict(list); kinds = defaultdict(list)
for i in inst: objs[root(i)].append(i)
for v in objs.values(): v.sort(key=lambda i: (sig[i], i)); kinds[tuple(sig[i] for i in v)].append(v)
# ---- the objects we want
def soup(v): return np.concatenate([verts(i) for i in v])
def fit(a, b):
    """Rotation about the vertical that lays point set b on a, or None. Both centred on their own bounding box."""
    ka = cKDTree(a); best = (9, 0)
    def err(w): co, si = np.cos(w), np.sin(w); q = b @ np.array([[co, 0, -si], [0, 1, 0], [si, 0, co]]); q = q - [(q[:, 0].max() + q[:, 0].min()) / 2, 0, (q[:, 2].max() + q[:, 2].min()) / 2]; return max(ka.query(q)[0].max(), cKDTree(q).query(a)[0].max())
    for w in np.arange(0, 2 * np.pi, .0873): best = min(best, (err(w), w))
    for st in (.02, .004): best = min([best] + [(err(w), w) for w in best[1] + np.arange(-5, 6) * st])
    return best if best[0] < .12 else None
def quat(R):
    w = np.sqrt(max(0, 1 + R[0, 0] + R[1, 1] + R[2, 2])) / 2; q = np.sqrt(np.maximum(0, 1 + 2 * np.diag(R) - np.trace(R))) / 2
    if w > 1e-3: q = np.array([R[2, 1] - R[1, 2], R[0, 2] - R[2, 0], R[1, 0] - R[0, 1]]) / (4 * w)
    else: k = q.argmax(); q = np.array([(R[k, a] + R[a, k]) / (4 * q[k]) if a != k else q[k] for a in range(3)])
    return [*q, w]
types, items, skip, count = [], [], [], Counter()
for key, v in sorted(kinds.items(), key=lambda x: -len(x[1])):
    a = v[0]; X = soup(a); size = X.max(0) - X.min(0); nt = len(X) // 3; lead = max(range(len(a)), key=lambda q: (cnt[a[q]], q)); R0, C0 = tr[a[lead]]
    # measure the footprint along the object's own long axis, so a turned copy still matches
    xz = X[:, [0, 2]] - X[:, [0, 2]].mean(0); foot = max(np.hypot(*(xz[:, None] - xz[None, ::max(1, len(xz) // 60)]).reshape(-1, 2).T)) if nt < 400 else 99
    name = next((k for k, w in WANT.items() for t, h, f in w if abs(nt - t) <= t * (.12 if len(v) < 40 else .02) and abs(size[1] - h) < .12 and abs(foot - f) < .3 + .05 * f), None)
    if not name: continue
    U = np.unique(X.round(3), axis=0); lo, hi = U.min(0), U.max(0); mid = np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]); hit = None
    for ti, t in enumerate(types):
        if t['name'] == name and abs(t['size'][1] - size[1]) < .1 and t['tex'] & set(T[np.concatenate([tris(i) for i in a])].tolist()) and (hit := fit(t['pts'], U - mid)): break
    if hit: turn = hit[1]; base = mid; q = U - mid; co, si = np.cos(turn), np.sin(turn); q = q @ np.array([[co, 0, -si], [0, 1, 0], [si, 0, co]]); base = mid + np.array([[co, 0, -si], [0, 1, 0], [si, 0, co]]) @ np.array([(q[:, 0].max() + q[:, 0].min()) / 2, 0, (q[:, 2].max() + q[:, 2].min()) / 2]); shift = types[ti]['shift']
    elif len(v) < 4: continue
    else:
        foot_ = U[U[:, 1] < lo[1] + .25]; org = np.array([foot_[:, 0].mean(), lo[1], foot_[:, 2].mean()]) if name in ('lamp', 'signal', 'sign') else mid.copy()
        if name in ('cardboard', 'crate', 'barrel'): org[1] = (lo[1] + hi[1]) / 2                          # these also lie on their sides: turn them about the middle
        turn, base, shift, ti = 0, mid, org - mid, len(types); types.append(dict(name=name, pts=U - mid, shift=shift, size=size, rep=np.concatenate([tris(i) for i in a]), org=org, tex=set(T[np.concatenate([tris(i) for i in a])].tolist())))
    co, si = np.cos(turn), np.sin(turn); Y = np.array([[co, 0, -si], [0, 1, 0], [si, 0, co]])                # type frame -> this group's first copy
    for w in v:
        Z = cKDTree(soup(w))
        for q in w:                                                              # an object may hold the same piece twice: use the one that makes everything fit
            if sig[q] != key[lead]: continue
            Ri, Ci = tr[q]; R = Ri @ R0.T
            if Z.query((X - C0) @ R.T + Ci)[0].max() < .2: break
        else: continue
        p = R @ (base + Y @ shift - C0) + Ci
        M = R @ Y; it = [ti, *(p / S).round(3).tolist()]; it += [round(float(np.arctan2(M[0, 2], M[2, 2])), 4)] if M[1, 1] > .9995 else np.round(quat(M), 4).tolist(); items.append(it); count[name] += 1
        skip += np.concatenate([tris(i) for i in w]).tolist()
out = []
for t in types:
    V = Q[t['rep']].reshape(-1, 3) - t['org']; r = np.hypot(V[:, 0], V[:, 2]); glow = []; H = t['size'][1]
    if t['name'] == 'lamp':                                                      # lights: the far end(s) of the arm, or the top of the post
        far = V[(r > max(.35, r.max() * .72)) & (V[:, 1] > H * .7)] if r.max() > .55 else V[:0]
        while len(far): k = far[np.hypot(far[:, 0], far[:, 2]).argmax()]; near_ = np.hypot(far[:, 0] - k[0], far[:, 2] - k[2]) < max(.8, r.max() * .45); glow.append(far[near_].mean(0).round(2).tolist()); far = far[~near_]
        if not glow: glow = [[0, round(float(H * .96), 2), 0]]
    if t['name'] == 'signal': k = V[V[:, 1] < 8.2]; k = k[np.hypot(k[:, 0], k[:, 2]) > 7]; glow = [k.mean(0).round(2).tolist()]            # the double head at the end of the arm
    b = (V.min(0).round(2).tolist(), V.max(0).round(2).tolist()); out.append(dict(name=t['name'], tris=t['rep'].tolist(), org=(t['org'] / S).tolist(), min=b[0], max=b[1], glow=glow)); print(f"{t['name']:10} {len(t['rep']):4} tris  size {t['size'].round(1)}  copies {sum(i[0] == len(out) - 1 for i in items):4}  glow {glow}")
json.dump(dict(types=out, items=items, skip=skip), open(OUT, 'w')); print(dict(count), len(items), 'objects,', len(skip), 'triangles lifted out of the city')
