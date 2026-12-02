# V4-BLD: Bereitet CC0-PBR-Texturen von ambientCG (https://ambientcg.com, 1K-JPG) für das Spiel auf.
# Aufruf: python3 tools/textures/prep.py <ordner-mit-entpackten-ambientcg-sets> <ausgabe: assets/textures>
# Je Satz: Farbe (AO eingerechnet, Helligkeit/Sättigung an die bisherige prozedurale Textur angeglichen, damit die
# Tönung über die Materialfarbe gleich bleibt), Normal (OpenGL), optional Rauheit; jeweils 1024 px (PC) und 512 px (Handy).
import os, sys, random, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# name: (ambientCG-Id, Entsättigung 0..1, Ziel-Mittelwert RGB oder None, AO-Anteil, Rauheit mitliefern, Sonderbehandlung)
SETS = {
    'plaster':      ('Plaster007',         0.85, (226, 221, 208), 0.5, False, None),
    'plaster_old':  ('PaintedPlaster016',  0.15, (196, 188, 174), 0.5, False, None),
    'brick':        ('Bricks094',          0.0,  (142, 96, 78),   0.6, False, None),
    'brick_yellow': ('Bricks053',          0.0,  (190, 174, 146), 0.6, False, None),
    'stone':        ('Bricks075A',         0.35, (158, 146, 126), 0.7, False, None),
    'panel':        ('Concrete036',        0.9,  (204, 200, 190), 0.0, False, 'panel'),
    'mud':          ('Concrete012',        0.55, (206, 186, 150), 0.0, False, 'mud'),
    'corr':         ('CorrugatedSteel005', 1.0,  (170, 174, 168), 0.6, True,  None),
    'tile':         ('RoofingTiles014B',   0.85, (152, 146, 138), 0.6, True,  None),
    'slate':        ('RoofingTiles001',    0.6,  (104, 107, 112), 0.0, True,  None),
    'shingle':      ('WoodSiding011',      0.3,  (114, 100, 84),  0.0, False, None),
    'plank':        ('WoodSiding008',      0.3,  (110, 90, 70),   0.6, False, None),
    'bitu':         ('Asphalt022',         1.0,  (112, 110, 105), 0.5, False, None),
}

def find(sid, kind):
    d = os.path.join(SRC, sid)
    for f in os.listdir(d):
        if f.endswith('_' + kind + '.jpg'): return os.path.join(d, f)
    return None

def load(p, mode='RGB'):
    return np.asarray(Image.open(p).convert(mode)).astype(np.float32) / 255.0

def gamma_match(a, target):
    # je Kanal Gamma so wählen, dass der Mittelwert dem Ziel entspricht (keine Übersteuerung)
    out = np.empty_like(a)
    for ch in range(3):
        x = np.clip(a[..., ch], 1e-4, 1.0); t = target[ch] / 255.0
        lo, hi = 0.05, 8.0
        for _ in range(40):
            g = (lo * hi) ** 0.5
            if (x ** g).mean() > t: lo = g
            else: hi = g
        out[..., ch] = x ** ((lo * hi) ** 0.5)
    return out

def desat(a, k):
    l = (a * np.array([0.299, 0.587, 0.114], np.float32)).sum(-1, keepdims=True)
    return a * (1 - k) + l * k

def special_panel(col, nor, rnd):
    # Plattenbau-Platte 3 x 3 m: Beton 2 x 2 gekachelt, Fugen am Rand, Rost- und Schmutzfahnen
    S = 1024
    c = np.tile(np.asarray(Image.fromarray((col * 255).astype(np.uint8)).resize((S // 2, S // 2), Image.LANCZOS)), (2, 2, 1)).astype(np.float32) / 255
    n = np.tile(np.asarray(Image.fromarray((nor * 255).astype(np.uint8)).resize((S // 2, S // 2), Image.LANCZOS)), (2, 2, 1)).astype(np.float32) / 255
    J = 9  # Fugenbreite in px (~2,6 cm)
    yy, xx = np.mgrid[0:S, 0:S]
    dx = np.minimum(xx, S - 1 - xx); dy = np.minimum(yy, S - 1 - yy)
    joint = np.minimum(dx, dy) < J
    c[joint] *= 0.42
    # Fugenkanten im Normal: Rillenflanken
    for d_, axis, sgn in ((xx, 0, 1), (S - 1 - xx, 0, -1), (yy, 1, -1), (S - 1 - yy, 1, 1)):
        m = (d_ >= J) & (d_ < J + 4)
        n[m, axis] = 0.5 + 0.35 * sgn
    # Abtropfkante / Schmutz unter der oberen Fuge und Rostfahnen
    for _ in range(14):
        x0 = rnd.randint(0, S - 8); w = rnd.randint(2, 9); L = rnd.randint(120, 520); a = rnd.uniform(0.08, 0.22)
        g = np.linspace(1, 0, L)[:, None] * a
        rust = rnd.random() < 0.35
        tint = np.array([0.55, 0.32, 0.18] if rust else [0.16, 0.15, 0.14], np.float32)
        y0 = J if rnd.random() < 0.7 else rnd.randint(0, S - L)
        seg = c[y0:y0 + L, x0:x0 + w]
        c[y0:y0 + L, x0:x0 + w] = seg * (1 - g[:seg.shape[0], :, None]) + tint * g[:seg.shape[0], :, None]
    # leichte Verschmutzung zur Unterkante der Platte
    grad = np.clip((yy / S - 0.7) / 0.3, 0, 1)[..., None] * 0.12
    c = c * (1 - grad) + 0.18 * grad
    return c, n

def special_mud(col, nor, rnd):
    # Lehmputz: Strohhalme, Körnung, Risse
    S = col.shape[0]
    im = Image.fromarray((np.clip(col, 0, 1) * 255).astype(np.uint8))
    dr = ImageDraw.Draw(im, 'RGBA')
    import math
    for _ in range(70):  # Fleckung (feuchte/trockene Stellen, Ausbesserungen)
        x, y = rnd.uniform(0, S), rnd.uniform(0, S); r = rnd.uniform(20, 90); v = rnd.random() < 0.5
        dr.ellipse((x - r, y - r * 0.7, x + r, y + r * 0.7), fill=(250, 238, 210, rnd.randint(22, 50)) if v else (110, 84, 52, rnd.randint(22, 50)))
    for _ in range(1600):
        x, y = rnd.uniform(0, S), rnd.uniform(0, S); ang = rnd.uniform(0, 6.283); L = rnd.uniform(4, 16)
        col_ = (rnd.randint(185, 235), rnd.randint(150, 195), rnd.randint(80, 115), rnd.randint(120, 210))
        dr.line([(x, y), (x + math.cos(ang) * L, y + math.sin(ang) * L)], fill=col_, width=1)
    for _ in range(5000):
        x, y = rnd.uniform(0, S), rnd.uniform(0, S); v = rnd.randint(60, 240)
        dr.point((x, y), fill=(v, int(v * 0.88), int(v * 0.7), rnd.randint(40, 110)))
    for _ in range(10):  # Haarrisse
        x, y = rnd.uniform(0, S), rnd.uniform(0, S); pts = [(x, y)]
        for k in range(8): x += rnd.uniform(-12, 12); y += rnd.uniform(6, 18); pts.append((x, y))
        dr.line(pts, fill=(70, 52, 34, 110), width=1)
    c = np.asarray(im).astype(np.float32) / 255
    # Normal: zusätzliche Körnung
    noise = np.asarray(Image.fromarray((np.random.RandomState(7).rand(S, S) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255
    gx = np.roll(noise, -1, 1) - np.roll(noise, 1, 1); gy = np.roll(noise, -1, 0) - np.roll(noise, 1, 0)
    n = nor.copy(); n[..., 0] = np.clip(n[..., 0] - gx * 1.5, 0, 1); n[..., 1] = np.clip(n[..., 1] + gy * 1.5, 0, 1)
    return c, n

def save(a, path, q, mode='RGB'):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8), mode if mode != 'L' else None)
    if mode == 'L': im = im.convert('L')
    im.save(path, 'JPEG', quality=q, optimize=True, progressive=False, subsampling=0 if q >= 88 else 2)

def out_both(a, name, kind, q1, q2, mode='RGB'):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8))
    if mode == 'L': im = im.convert('L')
    w, h = im.size
    for size, q in ((1024, q1), (512, q2)):
        s = size / max(w, h)
        r = im.resize((max(1, round(w * s)), max(1, round(h * s))), Image.LANCZOS) if s != 1 else im
        r.save(os.path.join(OUT, f'{name}_{kind}_{size}.jpg'), 'JPEG', quality=q, optimize=True)

only = sys.argv[3].split(',') if len(sys.argv) > 3 else None
for name, (sid, ds, target, ao_k, rough, special) in SETS.items():
    if only and name not in only: continue
    rnd = random.Random(zlib.crc32(name.encode()) & 0xffff)  # stabil (hash() ist je Prozess zufällig)
    col = load(find(sid, 'Color'))
    nor = load(find(sid, 'NormalGL'))
    aop = find(sid, 'AmbientOcclusion')
    if aop and ao_k > 0:
        ao = load(aop, 'L')[..., None]
        col = col * (1 - ao_k + ao_k * ao)
    if ds: col = desat(col, ds)
    if special == 'panel': col, nor = special_panel(col, nor, rnd)
    if special == 'mud': col, nor = special_mud(col, nor, rnd)
    if name == 'plaster_old':  # abgeplatzte Stellen weicher (Fernwirkung sonst fleckig wie Tarnmuster)
        m = col.reshape(-1, 3).mean(0); col = m + (col - m) * 0.55
    if target: col = gamma_match(col, target)
    out_both(col, name, 'c', 80, 78)
    out_both(nor, name, 'n', 86, 82)
    if rough:
        rp = find(sid, 'Roughness')
        if rp:  # Rauheit als Modulation um 1 (Mittel 0,92): die Materialrauheit bleibt der Grundwert, die Karte variiert sie nur
            r = load(rp, 'L'); r = np.clip(r / max(1e-3, r.mean()) * 0.92, 0, 1)
            out_both(r, name, 'r', 75, 72, 'L')
    print(name, sid, 'ok', (col.reshape(-1, 3).mean(0) * 255).round())
