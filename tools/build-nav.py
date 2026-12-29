#!/usr/bin/env python3
"""build-nav.py <dumpDir> <assetsDir> [seaY]  -> nav.json + radar.png   (needs numpy scipy scikit-image pillow)
Road mask -> skeleton -> waypoint graph, in the GLB's own units. nodes:[x,y,z,width] edges:[a,b,sidewalkBits]"""
import sys, json, base64
import numpy as np
from scipy import ndimage as ni
from skimage.morphology import skeletonize, disk
from PIL import Image
D, OUT = sys.argv[1:3]; SEA = float(sys.argv[3]) if len(sys.argv) > 3 else -13.0
g = json.load(open(D + '/grid.json')); R = g['R']; X0, Z0 = g['x0'], g['z0']; sh = (g['H'], g['W'])
top, road, walk, low, rail = [np.fromfile(f'{D}/{n}.r32', 'f4').reshape(sh) for n in ('top', 'road', 'walk', 'low', 'rail')]
UNDER = -14.0   # below this and roofed over = tunnel
nodes, edges = [], []
def hgt(y, x):
    y, x = int(round(y)), int(round(x)); s = src[max(0, y - 2):y + 3, max(0, x - 2):x + 3]; s = s[s > -1e3]
    return float(np.median(s)) if len(s) else None
def add(y, x):
    h = hgt(y, x)
    if h is None: return None
    w = 2 * dtg[int(round(y)), int(round(x))]
    nodes.append([round(X0 + (x + .5) * R, 2), round(h, 2), round(Z0 + (y + .5) * R, 2), round(float(np.clip(w, 4, 16)), 1)]); return len(nodes) - 1
def rdp(p, e):
    if len(p) < 3: return [p[0], p[-1]]
    a, b = np.array(p[0]), np.array(p[-1]); q = np.array(p); d = b - a; L = np.hypot(*d)
    dist = np.hypot(*(q - a).T) if L < 1e-6 else np.abs(d[0] * (q[:, 1] - a[1]) - d[1] * (q[:, 0] - a[0])) / L
    i = int(dist.argmax())
    return [p[0], p[-1]] if dist[i] < e else rdp(p[:i + 1], e)[:-1] + rdp(p[i:], e)
def walkbits(a, b):
    a, b = nodes[a], nodes[b]; dx, dz = b[0] - a[0], b[2] - a[2]; L = np.hypot(dx, dz) or 1; bits = 0
    for s, bit in ((1, 1), (-1, 2)):                                       # 1 = right of a->b, 2 = left
        ok = 0
        for t in (.1, .3, .5, .7, .9):
            off = ((a[3] + b[3]) / 4 + 1.1) * s; x = a[0] + dx * t - dz / L * off; z = a[2] + dz * t + dx / L * off
            i, j = int((z - Z0) / R), int((x - X0) / R); y = a[1] + (b[1] - a[1]) * t
            ok += 0 <= i < sh[0] and 0 <= j < sh[1] and -.4 < top[i, j] - y < .9
        if ok >= 4: bits |= bit
    return bits

def network(m, src_):
    """skeletonise one level of road mask and append it to nodes/edges"""
    global src, dtg
    src = src_
    m = ni.binary_opening(ni.binary_closing(m, disk(3)), disk(3))
    dt = ni.distance_transform_edt(m) * R
    core = dt > 12.5; blob = (ni.distance_transform_edt(~core) * R < 14) & m if core.any() else m & False   # plazas, aprons: not streets
    m &= ~blob; m = ni.binary_opening(m, disk(3)); m = ni.binary_fill_holes(m) & (m | (ni.uniform_filter(m.astype('f4'), 9) > .6))
    dt = ni.distance_transform_edt(m) * R
    sk = skeletonize(m)
    ys, xs = np.nonzero(sk); idx = {(y, x): i for i, (y, x) in enumerate(zip(ys.tolist(), xs.tolist()))}
    N8 = [(-1, 0), (1, 0), (0, -1), (0, 1), (-1, -1), (-1, 1), (1, -1), (1, 1)]
    def nb(p):
        r = [(p[0] + a, p[1] + b) for a, b in N8[:4] if (p[0] + a, p[1] + b) in idx]
        for a, b in N8[4:]:
            q = (p[0] + a, p[1] + b)
            if q in idx and (p[0] + a, p[1]) not in idx and (p[0], p[1] + b) not in idx: r.append(q)
        return r
    nbs = {p: nb(p) for p in idx}; key = {p for p in idx if len(nbs[p]) != 2}
    paths, seen = [], set()
    for k in key:
        for q in nbs[k]:
            if (k, q) in seen: continue
            path = [k, q]
            while path[-1] not in key:
                path.append(next(z for z in nbs[path[-1]] if z != path[-2]))
            seen.add((k, q)); seen.add((path[-1], path[-2])); paths.append(path)
    # cluster junction pixels that sit within half a road width of each other
    par = {k: k for k in key}
    def find(a):
        while par[a] != a: par[a] = par[par[a]]; a = par[a]
        return a
    for p in paths:
        if len(p) * R < max(5.0, 1.1 * dt[p[0]]) and len(nbs[p[0]]) > 2 and len(nbs[p[-1]]) > 2: par[find(p[0])] = find(p[-1])
    paths = [p for p in paths if find(p[0]) != find(p[-1]) or len(p) * R > 40]
    deg = {}
    for p in paths:
        for e in (p[0], p[-1]): deg[find(e)] = deg.get(find(e), 0) + 1
    paths = [p for p in paths if not (len(p) * R < 14 and (deg[find(p[0])] == 1 or deg[find(p[-1])] == 1))]   # spurs
    grp = {}
    for k in key: grp.setdefault(find(k), []).append(k)
    cen = {k: tuple(np.mean(v, axis=0)) for k, v in grp.items()}
    dtg = dt; nid = {}
    for p in paths:
        a, b = find(p[0]), find(p[-1])
        for k in (a, b):
            if k not in nid: nid[k] = add(*cen[k])
        if nid[a] is None or nid[b] is None: continue
        sm = ni.uniform_filter1d(np.array(p, float), 9, axis=0, mode='nearest').tolist(); pts = rdp(sm, 1.2); full = [pts[0]]
        for q in pts[1:]:
            n = int(np.ceil(np.hypot(q[0] - full[-1][0], q[1] - full[-1][1]) * R / 16)); s = full[-1]
            full += [[s[0] + (q[0] - s[0]) * i / n, s[1] + (q[1] - s[1]) * i / n] for i in range(1, n + 1)]
        chain = [nid[a]] + [i for i in (add(*q) for q in full[1:-1]) if i is not None] + [nid[b]]
        for u, v in zip(chain, chain[1:]):
            A, B = nodes[u], nodes[v]; L = np.hypot(A[0] - B[0], A[2] - B[2])
            if L > .5 and abs(A[1] - B[1]) / L < .4: edges.append([u, v, 0])
    return m
under = (low < 1e3) & (((road - low) > 3) | (((top - low) > 3) & (low < UNDER)))
surf = (road > -1e3) & ~(((top - road) > 3) & (road < UNDER))
m = network(surf, road); n_surf = len(nodes)
tm = network(ni.binary_closing(under, disk(6)) & (low < 1e3), low)
# ---- stitch gaps: a dead end continues to the nearest node roughly ahead of it at a compatible height
def stitch():
    adj = {}
    for u, v, _ in edges: adj.setdefault(u, []).append(v); adj.setdefault(v, []).append(u)
    P = np.array([n[:3] for n in nodes]); used = np.zeros(len(nodes), bool); used[list(adj)] = True; c = 0
    for u in [k for k, v in adj.items() if len(v) == 1]:
        if len(adj[u]) != 1: continue
        d = P[u] - P[adj[u][0]]; d = d[[0, 2]] / (np.hypot(d[0], d[2]) or 1)
        q = P - P[u]; L = np.hypot(q[:, 0], q[:, 2]) + 1e-6; cos = (q[:, 0] * d[0] + q[:, 2] * d[1]) / L
        ok = used & (L < 34) & (cos > .8) & (np.abs(q[:, 1]) < np.maximum(1.2, L * .22)); ok[u] = False; ok[adj[u][0]] = False
        if ok.any():
            v = int(np.where(ok, L * (2 - cos), 1e9).argmin()); edges.append([u, v, 0]); adj[u].append(v); adj[v].append(u); c += 1
    return c
print('stitched', stitch())
# ---- railways: ordered closed loops (never part of the road graph)
rails = {}
for name, rm in (('subway', (rail > -1e3) & (rail < UNDER)), ('elevated', (rail > -1e3) & (rail >= UNDER))):
    q = ni.binary_closing(np.pad(rm, 20), disk(12))[20:-20, 20:-20]; l, n = ni.label(q, np.ones((3, 3))); q = l == (np.bincount(l.ravel())[1:].argmax() + 1)
    k = skeletonize(q)
    while True:                                                                    # prune spurs so only the loop is left
        e = k & (ni.convolve(k.astype('i4'), np.ones((3, 3), 'i4')) <= 2)
        if not e.any(): break
        k &= ~e
    pts = np.argwhere(k); left = np.ones(len(pts), bool); cur = 0; order = [0]; left[0] = False
    from scipy.spatial import cKDTree
    tr = cKDTree(pts)
    while True:
        dd, ii = tr.query(pts[cur], k=min(40, len(pts))); nx = next((int(i) for x, i in zip(dd, ii) if left[i] and x < 12), None)
        if nx is None: break
        for i in tr.query_ball_point(pts[cur], 1.5): left[i] = False
        left[nx] = False; order.append(nx); cur = nx
    lp = pts[order].astype(float); lp = ni.uniform_filter1d(lp, 15, axis=0, mode='wrap')[::16]; out = []
    hs = [np.median(z[np.abs(z) < 1e3]) if (np.abs(z) < 1e3).any() else np.nan for z in (rail[max(0, int(y) - 12):int(y) + 13, max(0, int(x) - 12):int(x) + 13] for y, x in lp)]
    hs = np.array(hs); bad = np.isnan(hs); hs[bad] = np.interp(np.nonzero(bad)[0], np.nonzero(~bad)[0], hs[~bad]); hs = ni.uniform_filter1d(hs, 5, mode='wrap')
    rails[name] = [[round(X0 + (x + .5) * R, 1), round(float(h), 1), round(Z0 + (y + .5) * R, 1)] for (y, x), h in zip(lp, hs)]
    print('rail', name, len(lp), 'closing gap', round(float(np.hypot(*(lp[0] - lp[-1])) * R), 1), 'y', hs.min(), hs.max())
# ---- hard check: no road edge may run along a track at the track's own height
bad = 0
for u, v, _ in edges:
    A, B = nodes[u], nodes[v]; hit = 0
    for t in np.linspace(0, 1, 9):
        i, j = int((A[2] + (B[2] - A[2]) * t - Z0) / R), int((A[0] + (B[0] - A[0]) * t - X0) / R); hit += abs(rail[i, j] - (A[1] + (B[1] - A[1]) * t)) < 1.5
    bad += hit >= 4
print('road edges running along rails:', bad); assert bad == 0
# keep worthwhile components, reindex
par2 = list(range(len(nodes)))
def f2(a):
    while par2[a] != a: par2[a] = par2[par2[a]]; a = par2[a]
    return a
for u, v, _ in edges: par2[f2(u)] = f2(v)
ln = {}
for u, v, _ in edges: ln[f2(u)] = ln.get(f2(u), 0) + np.hypot(nodes[u][0] - nodes[v][0], nodes[u][2] - nodes[v][2])
keep = {k for k, l in ln.items() if l > 200}
edges = [e for e in edges if f2(e[0]) in keep]; used = sorted({i for e in edges for i in e[:2]}); re = {o: n for n, o in enumerate(used)}
nodes_all = nodes; edges = [[re[u], re[v], walkbits(u, v)] for u, v, _ in edges]; nodes = [nodes_all[i] for i in used]
# water: large areas with nothing above sea level
low = top < SEA; lab, n = ni.label(low); sz = np.bincount(lab.ravel()); sz[0] = 0; sea = (sz > 30000)[lab]
q = np.pad(sea[::4, ::4], 20, mode='edge'); q = ni.distance_transform_edt(~q) < 11; q = ni.distance_transform_edt(q) >= 11     # closing: water continues under bridges and piers
bridged = np.kron(q[20:-20, 20:-20], np.ones((4, 4), bool))[:sh[0], :sh[1]]
S = int(4 / R); hh, ww = sh[0] // S, sh[1] // S; wm = (sea | bridged)[:hh * S, :ww * S].reshape(hh, S, ww, S).mean((1, 3)) > .3
json.dump({'nodes': nodes, 'edges': edges, 'rails': rails, 'sea': SEA, 'water': {'x0': X0, 'z0': Z0, 'cell': S * R, 'w': ww, 'h': hh, 'bits': base64.b64encode(np.packbits(wm)).decode()}},
          open(OUT + '/nav.json', 'w'), separators=(',', ':'))
im = np.zeros(sh + (3,), 'u1'); im[:] = (24, 44, 66); im[~sea] = (58, 66, 62); im[(top > -1e3) & (top > SEA + 13)] = (70, 78, 74); im[(walk > -1e3) & ~sea] = (92, 98, 98); im[ni.binary_dilation(m, iterations=2)] = (18, 22, 26); im[tm & ~m] = (92, 104, 112); im[m] = (208, 196, 160); im[ni.binary_dilation(rail >= UNDER, iterations=2)] = (120, 84, 150)
Image.fromarray(im).resize((sh[1] // 2, sh[0] // 2), Image.LANCZOS).quantize(48).save(OUT + '/radar.png', optimize=True)
json.dump({'x0': X0, 'z0': Z0, 'w': sh[1] * R, 'h': sh[0] * R}, open(OUT + '/radar.json', 'w'))
d2 = {}
for u, v, _ in edges: d2[u] = d2.get(u, 0) + 1; d2[v] = d2.get(v, 0) + 1
print('nodes', len(nodes), 'edges', len(edges), 'components', len(keep), sorted(int(l) for k, l in ln.items() if k in keep), 'deadends', sum(v == 1 for v in d2.values()), 'junctions', sum(v > 2 for v in d2.values()), 'sidewalk edges', sum(e[2] > 0 for e in edges))
if '--debug' in sys.argv:
    from PIL import ImageDraw
    k = Image.open(OUT + '/radar.png').convert('RGB'); dr = ImageDraw.Draw(k); q = lambda n: ((n[0] - X0), (n[2] - Z0))
    for u, v, w in edges: dr.line([q(nodes[u]), q(nodes[v])], fill=(255, 0, 0) if w else (0, 90, 255), width=2)
    for i, c in d2.items():
        if c != 2: x, z = q(nodes[i]); dr.ellipse([x - 3, z - 3, x + 3, z + 3], fill=(0, 255, 0) if c > 2 else (255, 0, 255))
    for nm, c in (('subway', (255, 90, 60)), ('elevated', (200, 90, 255))): dr.line([q(p) for p in rails[nm] + rails[nm][:1]], fill=c, width=2)
    k.save(D + '/nav.png')
