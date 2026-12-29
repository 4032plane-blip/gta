"""Packs hand weapons (OBJ + PNG) into assets/weapons.{json,bin,png}: one texture atlas, one shared material.
Usage: build-weapons.py <folder of unpacked weapon zips> <assetsDir>
The source models put the grip at the origin with the barrel along +X and up along +Y, so they drop straight into the hand."""
import glob, json, os, sys
import numpy as np
from PIL import Image
SRC, OUT = sys.argv[1:3]
IDS = {'bat': 'bat', 'colt45': 'pistol', 'uzi': 'uzi', 'shotgun': 'shotgun', 'ak47': 'ak47', 'm16': 'm16', 'sniper': 'sniper', 'flame': 'flame', 'molotov': 'molotov', 'grenade': 'grenade', 'rocketlauncher': 'rocket'}
C, meshes, data, atlas = 128, {}, [], Image.new('RGB', (512, 384)); off = 0
paths = {os.path.basename(p)[:-4]: p for p in glob.glob(SRC + '/**/*.obj', recursive=True)}
for i, (src, wid) in enumerate(IDS.items()):
    V, T, F = [], [], []
    for l in open(paths[src], errors='replace'):
        q = l.split()
        if not q: continue
        if q[0] == 'v': V.append([float(x) for x in q[1:4]])
        elif q[0] == 'vt': T.append([float(x) for x in q[1:3]])
        elif q[0] == 'f': w = [[int(a) - 1 for a in z.split('/')[:2]] for z in q[1:]]; F += [[w[0], w[k], w[k + 1]] for k in range(1, len(w) - 1)]
    F = np.array(F); P = np.array(V)[F[..., 0]]; U = np.array(T)[F[..., 1]] % 1.0001
    im = Image.open(glob.glob(os.path.dirname(paths[src]) + '/*.png')[0]).convert('RGB').resize((C, C), Image.LANCZOS if src == 'shotgun' else Image.NEAREST); cx, cy = i % 4, i // 4; atlas.paste(im, (cx * C, cy * C))
    U = np.clip(U, .006, .994); uv = np.stack([(cx + U[..., 0]) / 4, (cy + 1 - U[..., 1]) / 3], -1)
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); N = np.repeat(n[:, None], 3, 1)
    a = np.concatenate([P, N, uv], -1).reshape(-1, 8).astype('<f4'); v = P.reshape(-1, 3); top = v[v[:, 0] > v[:, 0].max() - .04].mean(0)
    meshes[wid] = {'at': off, 'n': len(a), 'muzzle': [round(float(x), 3) for x in top], 'min': v.min(0).round(3).tolist(), 'max': v.max(0).round(3).tolist()}; data.append(a); off += len(a)
open(OUT + '/weapons.bin', 'wb').write(np.concatenate(data).tobytes()); json.dump(meshes, open(OUT + '/weapons.json', 'w'), separators=(',', ':')); atlas.save(OUT + '/weapons.png', optimize=True)
print(len(meshes), 'weapons', off // 3, 'tris', sum(os.path.getsize(f'{OUT}/weapons.{e}') for e in ('bin', 'json', 'png')) // 1024, 'KB')
