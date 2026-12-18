# Usage: python build-ghost.py <outfit photo, 1024x1536, white background> public/fit3d
# Ghost-mannequin atlas from the reference photo: tee (grey detail, logo removed) and jeans (colour), front and back.
import cv2, numpy as np, json, sys
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
im = cv2.imread(src).astype(np.float32); h, w = im.shape[:2]
g = im.astype(int); fg = g.min(2) < 235
blue = fg & (g[...,0] - g[...,2] > 18)
X0, X1 = 180, 852; TT, TB, JT, JB = 50, 662, 630, 1510  # crop columns, tee rows, jeans rows
def segs(row):
    xs = np.flatnonzero(row); s = []
    if not len(xs): return s
    a = p = xs[0]
    for x in xs[1:]:
        if x > p + 3: s.append([int(a), int(p)]); a = x
        p = x
    s.append([int(a), int(p)]); return [q for q in s if q[1] - q[0] > 8]
tee = fg & ~blue; tee[TB:] = False; tee[:TT] = False
tee[600:] &= g[600:].max(2) < 110  # the hem: tee only, not the jeans showing under it
jeans = fg.copy(); jeans[:640] = False; jeans &= ~((g.max(2) < 70) & (np.arange(h)[:, None] < 665))
jeans &= ~((g.max(2) < 80) & (np.arange(h)[:, None] > 700) & (np.abs(np.arange(w)[None, :] - 520) < 70) & (np.arange(h)[:, None] < 900))  # the shadow between the legs
tee = nd.binary_fill_holes(tee)  # keep the white print and label inside the cloth
tee = nd.binary_erosion(tee, iterations=2); jeans = nd.binary_erosion(jeans, iterations=3)
def fill(img, mask):
    _, (iy, ix) = nd.distance_transform_edt(~mask, return_indices=True)
    o = img[iy, ix]; blur = cv2.GaussianBlur(o, (0, 0), 6); return np.where(mask[..., None], img, blur * 0.6 + o * 0.4)
def patch(img, y0, y1, x0, x1, dx):  # copy a neighbouring patch over a detail, feathered
    m = np.zeros(img.shape[:2], np.float32); m[y0:y1, x0:x1] = 1; m = cv2.GaussianBlur(m, (0, 0), 5)[..., None]
    sh = np.roll(img, dx, axis=1); return img * (1 - m) + sh * m
# tee: remove the logo (the 3D view puts it back as a decal) and the neck label, then a grey detail map centred on 128
T = fill(im, tee)
T = patch(T, 196, 254, 576, 674, 104)
T = patch(T, 74, 112, 488, 538, 70)
L = T.mean(2); mean = float(L[tee].mean())
teeG = np.clip(128 * (1 + 0.42 * np.tanh((L / mean - 1) * 1.2)), 0, 255)  # folds kept, contrast tamed for lighter tees
teeG = np.repeat(teeG[..., None], 3, 2)
J = fill(im, jeans)
Jb = J.copy(); m = np.zeros((h, w), np.float32); m[636:822, 520:600] = 1; m = cv2.GaussianBlur(m, (0, 0), 6)[..., None]; mir = J[:, ::-1]; mir = np.roll(mir, 1048 - w, axis=1); Jb = J * (1 - m) + mir * m  # back: mirror the left half over the fly, a centre seam
def atlas(teeimg, jimg):
    return np.vstack([teeimg[TT:TB, X0:X1], jimg[JT:JB, X0:X1]])
cv2.imwrite(out + '/ghost-front.jpg', atlas(teeG, J), [cv2.IMWRITE_JPEG_QUALITY, 86])
# the tee exactly as photographed (its own colour, print and label), for the colour it was photographed in
TO = fill(im, tee); TOb = patch(patch(TO, 196, 254, 576, 674, 104), 74, 112, 488, 538, 70)
cv2.imwrite(out + '/ghost-front-o.jpg', atlas(TO, J), [cv2.IMWRITE_JPEG_QUALITY, 90])
cv2.imwrite(out + '/ghost-back.jpg', atlas(teeG, Jb), [cv2.IMWRITE_JPEG_QUALITY, 86])
cv2.imwrite(out + '/ghost-back-o.jpg', atlas(TOb, Jb), [cv2.IMWRITE_JPEG_QUALITY, 90])
# row tables (photo pixels): tee torso and sleeves, jeans whole span / legs
rows = {'tee': [], 'jeans': []}
ARM = 355
for y in range(TT, TB, 4):
    s = segs(tee[y])
    if not s: continue
    full = [s[0][0], s[-1][1]]
    if y >= ARM and len(s) >= 3: torso = s[1]; sl = [s[0][0], s[1][0]]; sr = [s[1][1], s[-1][1]]
    elif y >= ARM: torso = full; sl = sr = None
    else:
        t = max(0.0, (y - 150) / (ARM - 150)); torso = [full[0] + (348 - full[0]) * t if y > 150 else full[0], full[1] + (683 - full[1]) * t if y > 150 else full[1]]
        sl = [full[0], torso[0]]; sr = [torso[1], full[1]]
    rows['tee'].append([y, torso, sl, sr])
for y in range(640, JB, 4):
    s = segs(jeans[y])
    if not s: continue
    rows['jeans'].append([y, [s[0][0], s[-1][1]], s[0] if len(s) > 1 else None, s[-1] if len(s) > 1 else None])
meta = {'w': X1 - X0, 'h': (TB - TT) + (JB - JT), 'x0': X0, 'teeTop': TT, 'jeansTop': JT, 'jeansOff': TB - TT,
        'tee': {'top': 72, 'arm': ARM, 'sleeveTop': 150, 'sleeveHem': 395, 'hem': 646}, 'jeans': {'top': 640, 'crotch': 808, 'hem': 1494},
        'denim': [float(v) for v in im[jeans].mean(0)[::-1]], 'rows': rows}
json.dump(meta, open(out + '/ghost.json', 'w'), separators=(',', ':'), default=float)
print(meta['w'], meta['h'], mean, meta['denim'])

# tee sides: a plain patch of the same knit (centre front, below the print), flattened of its large shading
p = im[400:600, 420:560].copy()
low = cv2.GaussianBlur(p, (0, 0), 20); flat = p / np.maximum(low, 1) * low.mean((0, 1))
cv2.imwrite(out + '/ghost-tee-side-o.jpg', np.clip(flat, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
Lp = flat.mean(2); g2 = np.clip(128 * (1 + 0.42 * np.tanh((Lp / Lp.mean() - 1) * 1.2)), 0, 255)
cv2.imwrite(out + '/ghost-tee-side.jpg', np.repeat(g2[..., None], 3, 2).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
