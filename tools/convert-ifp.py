#!/usr/bin/env python3
"""convert-ifp.py <ped.ifp> <assetsDir> : retargets clips onto the 13-bone rig in src/characters.js -> anims.json + anims.bin
Per frame: hips offset xyz (mm) + 13 parent-local quaternions, all int16."""
import sys, json, os
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import ifp
FPS = 24
# game name -> (source clip, root mode): 'loop' strips travel and records speed, 'fall' keeps only height, 'full' keeps everything
CLIPS = dict(
  idle=('idle_stance', 'loop'), idleTired=('idle_tired', 'loop'), walk=('walk_player', 'loop'), run=('run_player', 'loop'), sprint=('sprint_civi', 'loop'), back=('walk_player_back', 'loop'), left=('walk_player_left', 'loop'), right=('walk_player_right', 'loop'),
  walkCiv=('walk_civi', 'loop'), runCiv=('run_civi', 'loop'), panic=('sprint_panic', 'loop'), walkW=('woman_walknorm', 'loop'), walkW2=('woman_walksexy', 'loop'), runW=('woman_run', 'loop'), panicW=('woman_runpanic', 'loop'), idleW=('woman_idlestance', 'loop'), walkGang=('walk_gang1', 'loop'), walkGang2=('walk_gang2', 'loop'), walkFat=('walk_fat', 'loop'), walkOld=('walk_old', 'loop'),
  chat=('idle_chat', 'loop'), lookAround=('idle_hbhb', 'loop'), phone=('phone_talk', 'loop'), scratch=('xpressscratch', 'full'), roadcross=('roadcross', 'full'),
  jump=('jump_launch', 'fall'), air=('jump_glide', 'fall'), land=('jump_land', 'fall'), fallAir=('fall_glide', 'fall'), fallLand=('fall_land', 'fall'), collapse=('fall_collapse', 'fall'),
  guard=('fightidle', 'loop'), jab=('fightpunch', 'fall'), hook=('fightlhook', 'fall'), body=('fightbodyblow', 'fall'), knee=('fightknee', 'fall'), kick=('fightkick', 'fall'), roundhouse=('fightrndhse', 'fall'), stomp=('kick_floor', 'fall'),
  batH=('weapon_bat_h', 'fall'), batV=('weapon_bat_v', 'fall'), windup=('weapon_start_throw', 'fall'), throw_=('weapon_throw', 'fall'), idleArmed=('idle_armed', 'loop'), runArmed=('run_armed', 'loop'), idleRocket=('idle_rocket', 'loop'), walkRocket=('walk_rocket', 'loop'), runRocket=('run_rocket', 'loop'),
  aimPistol=('weapon_hgun_body', 'fall'), aimRifle=('weapon_ak_body', 'fall'), aimPump=('weapon_pump', 'fall'), aimSniper=('weapon_sniper', 'fall'), reloadPistol=('weapon_hgun_rload', 'fall'), reloadRifle=('weapon_ak_rload', 'fall'),
  hitF=('hit_front', 'fall'), hitB=('hit_back', 'fall'), hitL=('hit_l', 'fall'), hitR=('hit_r', 'fall'), hitChest=('hit_chest', 'fall'), hitHead=('hit_head', 'fall'),
  koFront=('ko_shot_front', 'fall'), koFace=('ko_shot_face', 'fall'), koStomach=('ko_shot_stom', 'fall'), koChest=('ko_shot_chest', 'fall'), koLegL=('ko_shot_legl', 'fall'), skidF=('ko_skid_front', 'fall'), skidB=('ko_skid_back', 'fall'), spinL=('ko_spin_l', 'fall'), spinR=('ko_spin_r', 'fall'), kdF=('kd_front', 'fall'), kdB=('kd_back', 'fall'), kdL=('kd_left', 'fall'), kdR=('kd_right', 'fall'), floorHit=('floor_hit', 'fall'), floorHitF=('floor_hit_f', 'fall'), getup=('getup', 'fall'), getupF=('getup_front', 'fall'),
  handsUp=('handsup', 'fall'), cower=('handscower', 'fall'), duck=('duck_down', 'fall'), arrest=('arrestgun', 'fall'), drown=('drown', 'fall'), dive=('ev_dive', 'fall'), step=('ev_step', 'fall'),
  carOpen=('car_open_lhs', 'full'), carIn=('car_getin_lhs', 'full'), carShut=('car_closedoor_lhs', 'full'), carOut=('car_getout_lhs', 'full'), carClose=('car_close_lhs', 'full'), carPull=('car_pullout_lhs', 'full'), carJacked=('car_jackedlhs', 'full'), carSit=('car_sit', 'full'), carSitP=('car_sitp', 'full'), driveL=('drive_l', 'full'), driveR=('drive_r', 'full'), driveBack=('car_lb', 'full'), driveByL=('driveby_l', 'full'), driveByR=('driveby_r', 'full'))
SRC = dict(swaist=None, smid='swaist', storso='smid', shead='storso', supperarml='storso', slowerarml='supperarml', supperarmr='storso', slowerarmr='supperarmr', supperlegl='swaist', slowerlegl='supperlegl', sfootl='slowerlegl', supperlegr='swaist', slowerlegr='supperlegr', sfootr='slowerlegr')
MINE = ['swaist', 'storso', 'shead', 'supperarml', 'slowerarml', 'supperarmr', 'slowerarmr', 'supperlegl', 'slowerlegl', 'supperlegr', 'slowerlegr', 'sfootl', 'sfootr']; PAR = [-1, 0, 1, 1, 3, 1, 5, 0, 7, 0, 9, 8, 10]
qm = lambda a, b: np.array([a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0], a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]])
inv = lambda q: np.array([-q[0], -q[1], -q[2], q[3]])
def rot(q, v): return qm(qm(q, np.array([*v, 0.0])), inv(q))[:3]
def arc(a, b): q = np.array([*np.cross(a, b), 1 + np.dot(a, b)]); return q / np.linalg.norm(q)
def mat2q(m):
    w = np.sqrt(max(0, 1 + m[0, 0] + m[1, 1] + m[2, 2])) / 2
    if w > 1e-3: return np.array([(m[2, 1] - m[1, 2]) / (4 * w), (m[0, 2] - m[2, 0]) / (4 * w), (m[1, 0] - m[0, 1]) / (4 * w), w])
    i = int(np.argmax(np.diag(m))); j, k = (i + 1) % 3, (i + 2) % 3; s = np.sqrt(1 + m[i, i] - m[j, j] - m[k, k]) * 2; q = np.zeros(4); q[i] = s / 4; q[j] = (m[j, i] + m[i, j]) / s; q[k] = (m[k, i] + m[i, k]) / s; q[3] = (m[k, j] - m[j, k]) / s; return q
C = mat2q(np.array([[-1, 0, 0], [0, 0, 1], [0, 1, 0]], float))          # pack: x right, y forward, z up -> game: x left, y up, z forward
def at(keys, t, k):
    if not keys: return None
    if t <= keys[0][0]: return np.array(keys[0][k], float)
    for a, b in zip(keys, keys[1:]):
        if t <= b[0]:
            u = (t - a[0]) / max(1e-6, b[0] - a[0]); p, q = np.array(a[k], float), np.array(b[k], float)
            if k == 1 and p @ q < 0: q = -q
            r = p + (q - p) * u; return r / np.linalg.norm(r) if k == 1 else r
    return np.array(keys[-1][k], float)
pack = {k.lower(): v for k, v in ifp.read(sys.argv[1]).items()}; idle = pack['idle_stance']
def world(clip, t):
    G = {}
    for b, p in SRC.items():
        q = at(clip.get(b), t, 1)
        if q is None: q = at(idle.get(b), 0, 1)
        q = inv(q) if q is not None else np.array([0, 0, 0, 1.0]); G[b] = q if p is None else qm(G[p], q)
    return G
# neutral frame of every source bone = my rig's bind pose (limbs straight down, torso straight up)
G0 = world(idle, 0); N = {}
frame = lambda x, y: mat2q(np.stack([x, y, np.cross(x, y)], 1).astype(float))
for b in MINE:
    if 'arm' in b: N[b] = qm(arc(rot(G0[b], (1, 0, 0)), np.array([0, 0, -1.0])), G0[b])
    else: N[b] = frame(np.array([0, 0, 1 if b in ('swaist', 'storso', 'shead') else -1]), np.array([0, 1, 0]))
data, meta, off = [], {}, 0
for name, (srcname, mode) in CLIPS.items():
    clip = pack[srcname]; dur = max(k[-1][0] for k in clip.values() if k); n = max(2, int(round(dur * FPS)) + 1); root = clip.get('swaist'); rows = []; prev = None
    has = bool(root) and root[0][2] is not None; pos = np.array([at(root, dur * i / (n - 1), 2) if has else [0, 0, 0] for i in range(n)]); travel = pos[-1] - pos[0]
    if mode == 'loop': pos = pos - np.outer(np.linspace(0, 1, n), [travel[0], travel[1], 0]); pos[:, :2] -= pos[:, :2].mean(0)
    if mode == 'fall': pos[:, :2] = 0
    for i in range(n):
        G = world(clip, dur * i / (n - 1)); W = [qm(qm(C, qm(G[b], inv(N[b]))), inv(C)) for b in MINE]; L = np.array([W[j] if PAR[j] < 0 else qm(inv(W[PAR[j]]), W[j]) for j in range(13)])
        if prev is not None: L[(L * prev).sum(1) < 0] *= -1
        prev = L; p = pos[i]; rows.append(np.concatenate([np.round(np.array([-p[0], p[2], p[1]]) * 1000), np.round(L.ravel() * 32767)]))
    data.append(np.array(rows).clip(-32767, 32767).astype('<i2')); meta[name.strip('_')] = [off, n, round(dur, 3), round(float(np.hypot(*travel[:2]) / dur), 2) if mode == 'loop' else 0]; off += n
np.concatenate(data).tofile(sys.argv[2] + '/anims.bin'); json.dump({'bones': 13, 'clips': meta}, open(sys.argv[2] + '/anims.json', 'w'), separators=(',', ':'))
print(len(meta), 'clips', off, 'frames', os.path.getsize(sys.argv[2] + '/anims.bin') // 1024, 'KB'); print({k: v[3] for k, v in meta.items() if v[3]})
for k in ('carOpen', 'carIn', 'carShut', 'carOut', 'carPull', 'carSit', 'carJacked', 'driveL', 'koFront', 'getup'): o, n = meta[k][:2]; a = np.concatenate(data)[o:o + n, :3] / 1000; print(k, meta[k][2], a[0], a[n // 2], a[-1])
