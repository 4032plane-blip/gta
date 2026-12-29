"""glbskin.py - reads a rigged GLB: posed world-space triangles, joint positions and per-vertex joint weights."""
import json, struct
import numpy as np
CT = {5121: ('u1', 1), 5123: ('<u2', 2), 5125: ('<u4', 4), 5126: ('<f4', 4), 5120: ('i1', 1), 5122: ('<i2', 2)}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def read(path):
    """-> dict(P (n,3), U (n,2), W (n,joints), names, J (joints,3), image bytes); three rows per triangle"""
    b = open(path, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); bin_ = b[28 + n:]
    def acc(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; t, s = CT[a['componentType']]; c = NC[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); st = v.get('byteStride', s * c)
        r = np.ndarray((a['count'], c), t, bin_, o, (st, s)).astype(float); return r / np.iinfo(t).max if a.get('normalized') else r
    def local(d):
        if 'matrix' in d: return np.array(d['matrix'], float).reshape(4, 4).T
        x, y, z, w = d.get('rotation', [0, 0, 0, 1]); M = np.eye(4); M[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)], [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) @ np.diag(d.get('scale', [1, 1, 1])); M[:3, 3] = d.get('translation', [0, 0, 0]); return M
    G, parent = {}, {}
    def walk(i, M, p): G[i] = M @ local(j['nodes'][i]); parent[i] = p; [walk(c, G[i], i) for c in j['nodes'][i].get('children', [])]
    for r in j['scenes'][j.get('scene', 0)]['nodes']: walk(r, np.eye(4), None)
    sk = j['skins'][0]; jt = sk['joints']; ibm = acc(sk['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); Ps, Us, Ws = [], [], []
    for i, d in enumerate(j['nodes']):
        if 'mesh' not in d or i not in G: continue
        for p in j['meshes'][d['mesh']]['primitives']:
            at = p['attributes']; v = np.c_[acc(at['POSITION']), np.ones(j['accessors'][at['POSITION']]['count'])]; ix = acc(p['indices']).astype(int).ravel(); W = np.zeros((len(v), len(jt)))
            if 'skin' in d:
                js, ws = acc(at['JOINTS_0']).astype(int), acc(at['WEIGHTS_0'])
                for k in range(4): np.add.at(W, (np.arange(len(v)), js[:, k]), ws[:, k])
                W /= W.sum(1, keepdims=True); w = np.einsum('nj,jab,nb->na', W, np.stack([G[q] for q in jt]) @ ibm, v)
            else:                                                                            # rigid part hanging from a joint
                q = i
                while q not in jt: q = parent[q]
                W[:, jt.index(q)] = 1; w = v @ G[i].T
            Ps.append(w[ix, :3]); Us.append(acc(at['TEXCOORD_0'])[ix]); Ws.append(W[ix])
    im = j['images'][0]; v = j['bufferViews'][im['bufferView']]; o = v.get('byteOffset', 0)
    return dict(P=np.concatenate(Ps), U=np.concatenate(Us), W=np.concatenate(Ws), names=[j['nodes'][q]['name'] for q in jt], J=np.stack([G[q][:3, 3] for q in jt]), image=bin_[o:o + v['byteLength']])
