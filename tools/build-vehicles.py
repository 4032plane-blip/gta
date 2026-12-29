"""Turns the supplied car, bike, tank, helicopter and plane models into assets/vehicles.{json,bin,webp}.
Usage: build-vehicles.py <folder with the unpacked archives> <assetsDir>
Output axes: +Z forward, +X the car's left, y = 0 at the bottom of the tyres. Paintwork is flagged per vertex so one mesh
takes any colour. Glass, the driver's door, wheels, turret and rotors are separate parts."""
import glob, hashlib, json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFont
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import dff
SRC, OUT = sys.argv[1:3]; CELL = 256
def find(*parts, ext): return sorted(p for p in glob.glob(SRC + '/' + parts[0] + '/**/*', recursive=True) if p.lower().endswith(ext) and all(q.lower() in p.lower() for q in parts[1:]))[0]
# id: (folder, filter, tyre radius or None = model's own wheel, wheel kind)
CARS = {'corvid': ('Sedan', 'kuruma', .34, 'alloy'), 'marrow': ('Sports_car_', 'infernus', .34, 'alloy'), 'stiletto': ('Fast_car', 'stinger', .33, 'alloy'), 'veloce': ('Performance_car', 'cheetah', .34, 'alloy'), 'bullhorn': ('Muscle_car', 'stallion', .36, 'alloy'),
        'dray': ('Pickup_truck', 'columb', .4, 'alloy'), 'paddock': ('Ute', 'bobcat', .37, 'alloy'), 'hackney': ('Taxi_sedan', 'taxi.', .35, 'alloy'), 'hackvan': ('Taxi_van', 'cabbie', .36, 'alloy'), 'patrol': ('Police_car', 'police.', .35, 'alloy'),
        'tacvan': ('Swat_car', 'enforcer', .43, 'alloy'), 'medic': ('Ambulance', 'raw', None, 'alloy'), 'ladder': ('Fire_truck', 'firetruk', None, 'truck'), 'tank': ('Tank', 'Modification', .5, None), 'wasp': ('Motorbike', 'cheetah', None, 'bike'), 'heli': ('Police_heli_pick_lcpd_variant', 'GTA III Police Maverick/', .3, None), 'plane': ('Plane', 'dodo', .26, 'alloy')}
DECALS = {'taxi64', 'taxi64a', 'ambudecals128', 'lcpd4bit64aback', 'chopperalpha4bit64', 'cargobobrotorblack128', 'dodoalpha64'}      # real cut-outs; elsewhere alpha means shininess
layers, keys, data, meta, size, wheels = [], {}, [], {}, 0, {}
def layer(im):
    im = im.convert('RGBA'); a = np.array(im.resize((32, 32))); 
    if a.reshape(-1, 4).std(0).max() < 4: return 0, a.reshape(-1, 4).mean(0)[:3] / 255, True
    h = hashlib.md5(im.tobytes()).digest()
    if h not in keys: keys[h] = len(layers); layers.append(im.resize((CELL, CELL), Image.LANCZOS if im.width > CELL else Image.BICUBIC))
    return keys[h], np.ones(3), False
layers.append(Image.new('RGBA', (CELL, CELL), (255,) * 4)); keys['white'] = 0
def lay(im): r = layer(im); return r
class Mesh:
    def __init__(s): s.p, s.n, s.u, s.l, s.c, s.k = [], [], [], [], [], []
    def add(s, p, n, u, l, c, k): m = len(p); s.p.append(p); s.n.append(n); s.u.append(u); s.l.append(np.full((m, 3), l)); s.c.append(np.broadcast_to(np.asarray(c, float), (m, 3, 3))); s.k.append(np.full((m, 3), k))
    def write(s):
        global size
        if not s.p: return None
        p, n, u, l, c, k = (np.concatenate(x) for x in (s.p, s.n, s.u, s.l, s.c, s.k)); u = u - np.floor(u.min(1, keepdims=True))
        row = np.concatenate([np.round(p * 1000), l[..., None], np.round(n * 127), np.round(np.clip(u, 0, 31) * 1024), np.round(np.clip(c, 0, 1) * 255), k[..., None]], -1).reshape(-1, 13).astype(int)
        v, ix = np.unique(row, axis=0, return_inverse=True); ix = ix.reshape(-1, 3); ix = ix[(ix[:, 0] != ix[:, 1]) & (ix[:, 1] != ix[:, 2]) & (ix[:, 0] != ix[:, 2])]; m = len(v); assert m < 65536
        blocks = [v[:, :4].astype('<i2').tobytes(), np.pad(v[:, 4:7], ((0, 0), (0, 1))).astype('i1').tobytes(), v[:, 7:9].astype('<i2').tobytes(), v[:, 9:13].astype('u1').tobytes(), ix.astype('<u2').tobytes()]
        at = size; b = b''.join(blocks); b += b'\0' * (-len(b) % 4); data.append(b); size += len(b); return [at, m, ix.size]
AX = np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0.]])
def smooth(P):                                          # normals with a 40 degree crease for models that ship without them
    f = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); ln = np.linalg.norm(f, axis=1, keepdims=True); u = f / np.maximum(ln, 1e-9); key = np.round(P.reshape(-1, 3) * 500).astype(int); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); out = np.repeat(u[:, None], 3, 1).reshape(-1, 3); g = {}
    for i, k in enumerate(inv): g.setdefault(k, []).append(i)
    for q in g.values(): t = np.array(q) // 3; d = u[t] @ u[t].T > .76; s = d @ f[t]; out[q] = s / np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-9)
    return out.reshape(-1, 3, 3)
def put(node, tex, off, opaque, glass=None, pivot=None):
    W = node['world']
    for g in node['geo']:
        P = (g['pos'] @ W[:3, :3].T + W[:3, 3]) @ AX.T + off; 
        if pivot is not None: P = P - pivot
        P = P[g['tri']]; N = (g['nor'] @ W[:3, :3].T @ AX.T)[g['tri']] if g['nor'] is not None else smooth(P); N = N / np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-9); fn = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); bad = (fn[:, None] * N).sum((1, 2)) < 0; P[bad] = P[bad][:, ::-1]; N[bad] = N[bad][:, ::-1]; U = g['uv'][g['tri']].copy(); U[bad] = U[bad][:, ::-1]
        for mi, (col, tn) in enumerate(g['mats']):
            q = g['mat'] == mi
            if not q.any(): continue
            c = np.array(col[:3]) / 255; k = 0; l = 0; u = U[q]
            if tuple(col[:3]) == (60, 255, 0): k, c = 255, np.ones(3)
            elif tuple(col[:3]) == (255, 0, 175): k, c = 160, np.ones(3)
            if tn in tex: l, m, plain = lay(tex[tn]); c = c * m; u = u * 0 + .5 if plain else u
            else: u = u * 0 + .5; c = c * (.35 if tn and tn.startswith('vehicle') and not k else 1)
            is_glass = tn not in tex and col[3] < 200
            (glass if is_glass and glass is not None else opaque).add(P[q], N[q], u, l, np.maximum(c, .09) if is_glass else c, k)
def plane_textures():
    """The plane came without its texture file: weathered paint, dark trim and a registration, drawn here."""
    rnd = np.random.default_rng(4); grain = np.asarray(Image.fromarray((rnd.random((16, 16)) * 255).astype('u1')).resize((128, 128), Image.BICUBIC), float) / 255
    def paint(c, k): a = np.clip(np.array(c)[None, None] * (1 - k + k * grain[..., None]), 0, 255); return Image.fromarray(np.dstack([a, np.full((128, 128), 255)]).astype('u1'))
    reg = Image.new('RGBA', (128, 128)); d = ImageDraw.Draw(reg); t = Image.new('L', (120, 26)); ImageDraw.Draw(t).text((2, -1), 'PV-204', 255, ImageFont.load_default(24)); reg.paste((30, 34, 44, 255), (4, 0), t.resize((120, 23)).point(lambda v: 255 if v > 110 else 0))
    return {'dodobody64': paint((222, 219, 206), .06), 'dodobodyb64': paint((255, 255, 255), .1), 'dodo644bit': paint((52, 54, 58), .3), 'dodoalpha64': reg}
def bounds(m): v = np.concatenate(m.p).reshape(-1, 3); return v.min(0), v.max(0)
for vid, (folder, flt, R, kind) in CARS.items():
    path = find(folder, flt, ext='.dff'); tex = {}
    for t in glob.glob(os.path.dirname(path) + '/*.[tT][xX][dD]'):
        if 'cs_truk' not in t.lower() and 'introbits' not in t.lower(): tex.update({n: im if n in DECALS or vid == 'ladder' and n in ('whitea128', 'whiteb128', 'whitec128') else im.convert('RGB').convert('RGBA') for n, im in dff.textures(t).items()})
    if vid == 'plane': tex = plane_textures()
    nodes = dff.model(path); at = {n['name']: n['world'][:3, 3] @ AX.T for n in nodes if n['name']}; body, glass, door, extra = Mesh(), Mesh(), Mesh(), Mesh(); w = [at.get(f'wheel_{k}_dummy') for k in ('lf', 'rf', 'lb', 'rb')]
    own = next((n for n in nodes if n['geo'] and n['name'] in ('wheel', 'wheel_lf')), None)
    if R is None: g = own['geo'][0]; R = float(np.ptp(g['pos'][:, 2]) / 2)
    ws = [a for a in w if a is not None]
    if vid == 'wasp': ws = [n['world'][:3, 3] @ AX.T + n['world'][:3, :3].dot(g['pos'].mean(0)) @ AX.T * 0 for n in nodes if n['geo'] and n['name'] in ('wheel_lf', 'wheel_lb') for g in n['geo']]
    allp = np.concatenate([(g['pos'] @ n['world'][:3, :3].T + n['world'][:3, 3]) @ AX.T for n in nodes for g in n['geo'] if not any(s in n['name'] for s in ('dam', 'vlo', 'rotor', 'wheel'))])
    if vid == 'plane': ws = [np.array(a) for a in ([1.76, -1.25, -.45], [-1.76, -1.25, -.45], [0, -1.25, 2.72])]
    y0 = R - np.mean([a[1] for a in ws]); off = np.array([0, y0, -(allp[:, 2].min() + allp[:, 2].max()) / 2 if vid not in ('heli', 'plane') else 0]); info = {}
    hinge = at.get('door_lf_dummy'); turret = at['windscreen_dummy'] + off if vid == 'tank' else None
    for n in nodes:
        nm = n['name']
        if not n['geo'] or nm.endswith('_dam') or 'vlo' in nm or nm.startswith('wheel') or (nm.startswith('extra') and vid != 'ladder' and nm != 'extra1'): continue
        if vid == 'stiletto' and nm == 'extra1' or vid == 'bullhorn' and nm == 'extra1': pass
        if vid == 'heli' and 'rotor' in nm:
            if nm == 'static_rotor': put(n, tex, off, extra, None, n['world'][:3, 3] @ AX.T + off); info['rotor'] = (n['world'][:3, 3] @ AX.T + off).round(3).tolist()
            elif nm == 'static_rotor2': tail = Mesh(); put(n, tex, off, tail, None, n['world'][:3, 3] @ AX.T + off); info['tail'] = {'mesh': tail.write(), 'at': (n['world'][:3, 3] @ AX.T + off).round(3).tolist()}
            continue
        if vid == 'plane' and nm == 'windscreen_hi_ok':                      # a flat card in the model: two real blades instead
            info['prop'] = (n['world'][:3, 3] @ AX.T + off).round(3).tolist()
            for s in (1, -1):
                P = np.array([[.05, .1, 0], [.11, .7, .03], [.03, 1.28, .01], [-.07, 1.28, -.02], [-.12, .7, -.03], [-.06, .1, 0]]) * [s, s, 1]
                for a, b, c in ((0, 1, 5), (1, 4, 5), (1, 2, 4), (2, 3, 4)):
                    for q in ((a, b, c), (a, c, b)): T3 = P[list(q)][None]; nn = np.cross(T3[0, 1] - T3[0, 0], T3[0, 2] - T3[0, 0]); extra.add(T3, np.tile(nn / np.linalg.norm(nn), (1, 3, 1)), np.full((1, 3, 2), .5), 0, np.array([.62, .5, .1] if a == 2 else [.09, .09, .1]), 0)
            continue
        if nm == 'door_lf_hi_ok' and vid != 'tank': put(n, tex, off, door, None, hinge + off)
        elif vid == 'tank' and nm == 'windscreen_hi_ok': put(n, tex, off, extra, None, turret)
        else: put(n, tex, off, body, glass)
    lo, hi = bounds(body); gl = np.concatenate(glass.p).reshape(-1, 3) if glass.p else None
    info |= {'len': round(float(hi[2] - lo[2]), 2), 'wid': round(float(np.percentile(np.abs(np.concatenate(body.p).reshape(-1, 3)[:, 0]), 97) * 2), 2), 'hgt': round(float(hi[1]), 2), 'body': body.write(), 'glass': glass.write(), 'door': door.write(), 'extra': extra.write(), 'R': round(R, 3), 'kind': kind}
    info['wheels'] = [(a + off).round(3).tolist() for a in ws] if kind else []; s = at.get('ped_frontseat', np.zeros(3)) + off; info['seat'] = [round(abs(float(s[0])), 3), round(float(s[1]), 3), round(float(s[2]), 3)]; info['belt'] = round(float(np.percentile(gl[:, 1], 5)), 2) if gl is not None else 1.
    if hinge is not None: info['hinge'] = (hinge + off).round(3).tolist()
    if turret is not None: info['turretAt'] = turret.round(3).tolist()
    for a, b in (('headlights', 'head'), ('taillights', 'tail_l')):
        if a in at: q = at[a] + off; info[b] = [round(abs(float(q[0])), 3), round(float(q[1]), 3), round(float(q[2]), 3)]
    meta[vid] = info
    if own is not None and kind and kind not in wheels:
        m = Mesh(); c = own['world'][:3, 3] @ AX.T; put(own, tex, np.zeros(3), m, None, c); lo, hi = bounds(m); mid = (lo + hi) / 2
        flip = -1 if vid in ('medic', 'ladder') else 1; m.p = [((q - mid) / (hi[1] - lo[1]) * 2)[:, :] * np.array([1, 1, 1]) for q in m.p]
        if flip < 0: m.p = [q * [-1, 1, -1] for q in m.p]; m.n = [q * [-1, 1, -1] for q in m.n]          # models hold a right-hand wheel; store the left-hand one
        wheels[kind] = {'mesh': m.write()}
    print(f"{vid:9} tris {sum((info[k] or [0, 0, 0])[2] for k in ('body', 'glass', 'door', 'extra')) // 3:5} len {info['len']} wid {info['wid']} hgt {info['hgt']} R {info['R']} seat {info['seat']}")
# ---- army truck: only its textures were supplied, so the body is built here to match the pack's own screenshots
tex = dff.textures(find('Army_truck', 'barracks', ext='.txd')); A, Sl = lay(tex['armytruk8bit128'])[0], lay(tex['slats64'])[0]; T = Mesh(); Gm = Mesh()
UV = {'green': (80, 480, 160, 560), 'rib': (160, 160, 320, 320), 'dark': (0, 160, 160, 320), 'canvas': (565, 485, 635, 635), 'head': (400, 240, 480, 320), 'red': (320, 160, 400, 240), 'plate': (560, 240, 640, 320), 'bumper': (480, 160, 640, 240), 'grill': (0, 320, 160, 480), 'crate': (160, 0, 320, 80), 'dash': (160, 320, 320, 400), 'deep': (480, 0, 640, 80)}
def quad(v, t, mesh=T, tint=1):
    v = np.array(v, float); n = np.cross(v[1] - v[0], v[2] - v[0]); n /= np.linalg.norm(n); P = np.stack([v[[0, 1, 2]], v[[0, 2, 3]]])
    if t == 'slats': r = (0, 0, max(1, round(np.linalg.norm(v[1] - v[0]))), 1); l = Sl
    elif t is None: r = (.5,) * 4; l = 0
    else: r = [x / 640 for x in UV[t]]; l = A
    u = np.array([[r[0], r[3]], [r[2], r[3]], [r[2], r[1]], [r[0], r[1]]]); mesh.add(P, np.tile(n, (2, 3, 1)), np.stack([u[[0, 1, 2]], u[[0, 2, 3]]]), l, np.ones(3) * tint, 0)
def box(x0, x1, y0, y1, z0, z1, t='green', front=None, back=None, top=None, side=None, tx=0, ty=0):
    """tx/ty pull the front end in and down, for bonnets"""
    X0, X1, Y1 = x0 + tx, x1 - tx, y1 - ty; quad([[X0, y0, z1], [X1, y0, z1], [X1, Y1, z1], [X0, Y1, z1]], front or t); quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], back or t)
    quad([[X0, Y1, z1], [X1, Y1, z1], [x1, y1, z0], [x0, y1, z0]], top or t); quad([[x0, y0, z0], [x1, y0, z0], [X1, y0, z1], [X0, y0, z1]], 'dark'); quad([[X1, y0, z1], [x1, y0, z0], [x1, y1, z0], [X1, Y1, z1]], side or t); quad([[x0, y0, z0], [X0, y0, z1], [X0, Y1, z1], [x0, y1, z0]], side or t)
box(-.5, .5, .7, 1, -4, 3.7, 'dark'); box(-1.25, 1.25, 1.12, 1.34, -4.1, .3, 'green'); [box(s * 1.2 - .04, s * 1.2 + .04, 1.34, 2.15, -4.08, .28, 'slats') for s in (-1, 1)]; box(-1.2, 1.2, 1.34, 2.15, .22, .3, 'rib'); box(-1.2, 1.2, 1.34, 2.15, -4.1, -4.02, 'rib')
prof = [(1.22, 2.15), (1.2, 2.72), (.85, 2.98), (-.85, 2.98), (-1.2, 2.72), (-1.22, 2.15)]
for i in range(5):
    z0, z1 = -4.05 + i * .85, -4.05 + (i + 1) * .85 - .04
    for (a, b), (c, d) in zip(prof, prof[1:]): quad([[a, b, z1], [a, b, z0], [c, d, z0], [c, d, z1]], 'canvas', tint=1.15 if i % 2 else 1.)
for z, o in ((.17, 1), (-4.05, -1)): quad([[-o * 1.22, 2.15, z], [o * 1.22, 2.15, z], [o * 1.2, 2.72, z], [-o * 1.2, 2.72, z]], 'canvas'); quad([[-o * 1.2, 2.72, z], [o * 1.2, 2.72, z], [o * .85, 2.98, z], [-o * .85, 2.98, z]], 'canvas')
box(-1.12, 1.12, .95, 1.2, .35, 1.75, 'dark'); [box(s * 1.09 - .04, s * 1.09 + .04, 1.2, 1.78, .35, 1.75, 'rib') for s in (-1, 1)]; box(-1.1, 1.1, 1.2, 1.95, .35, .45, 'rib'); [box(s * .55 - .32, s * .55 + .32, 1.2, 1.42, .5, .98, 'dark') for s in (-1, 1)]; box(-1.1, 1.1, 1.2, 1.8, 1.65, 1.78, 'green', back='dash')
[box(x - .04, x + .04, 1.8, 2.5, 1.68, 1.75, 'green') for x in (-1.07, 0, 1.07)]; box(-1.1, 1.1, 2.46, 2.54, 1.68, 1.75, 'green'); [quad([[-1.05, 1.8, 1.71], [1.05, 1.8, 1.71], [1.05, 2.46, 1.71], [-1.05, 2.46, 1.71]][::o], None, Gm, .25) for o in (1, -1)]
box(-.8, .8, .95, 1.85, 1.78, 3.72, 'green', front='grill', tx=.05, ty=.2); [box(s * 1.0 - .24, s * 1.0 + .24, 1.2, 1.36, 2.0, 3.7, 'green') for s in (-1, 1)]; [box(s * .98 - .15, s * .98 + .15, .98, 1.2, 3.5, 3.74, 'green', front='head') for s in (-1, 1)]; box(-1.25, 1.25, .62, .9, 3.72, 3.95, 'bumper'); quad([[-.2, .66, 3.96], [.2, .66, 3.96], [.2, .86, 3.96], [-.2, .86, 3.96]], 'plate')
[box(s * .95 - .22, s * .95 + .22, .7, 1.08, -.8, 1.3, 'crate') for s in (-1, 1)]; [box(s * 1.05 - .1, s * 1.05 + .1, .95, 1.12, -4.14, -4.05, 'dark', back='red') for s in (-1, 1)]; box(-1.2, 1.2, .7, .9, -4.12, -3.95, 'bumper')
meta['troop'] = {'len': 8.09, 'wid': 2.5, 'hgt': 2.98, 'body': T.write(), 'glass': Gm.write(), 'door': None, 'extra': None, 'R': .56, 'kind': 'truck', 'wheels': [[1, .56, 2.75], [-1, .56, 2.75], [1, .56, -1.75], [-1, .56, -1.75], [1, .56, -2.95], [-1, .56, -2.95]], 'seat': [.55, 1.35, .85], 'belt': 1.8, 'hinge': [1.12, 1.4, 1.7], 'head': [.98, 1.1, 3.76], 'tail_l': [1.05, 1.03, -4.15]}
meta['bureau'] = meta['corvid']
n = len(layers); cols = 8; rows = -(-n // cols); sheet = Image.new('RGBA', (cols * CELL, rows * CELL))
for i, im in enumerate(layers): sheet.paste(im, (i % cols * CELL, i // cols * CELL))
sheet.save(OUT + '/vehicles.webp', quality=82, method=6, exact=True); open(OUT + '/vehicles.bin', 'wb').write(b''.join(data)); json.dump({'cell': CELL, 'cols': cols, 'layers': n, 'wheels': wheels, 'types': meta}, open(OUT + '/vehicles.json', 'w'), separators=(',', ':'))
print(n, 'textures;', {e: os.path.getsize(f'{OUT}/vehicles.{e}') // 1024 for e in ('bin', 'json', 'webp')}, 'KB')
