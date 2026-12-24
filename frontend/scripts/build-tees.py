# Usage: python build-tees.py <frames dir> public/fit3d
# Tee textures taken only from each colour's own product video (public/products/dv-essential-tee-<colour>.mp4): its
# first frame, the straight-on front, exported as PNG named dv-essential-tee-<colour>-00.png (see build-jeans.py).
# The videos never show the back, so the back is the same cloth with the print and neck label taken off. Also a plain
# side patch, and row tables (torso and sleeve widths) so the 3D tee can take the picture row by row.
import cv2, numpy as np, json, sys
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
meta = {}
for c in ['black', 'navy', 'olive', 'maroon']:
    im = cv2.imread(f'{src}/dv-essential-tee-{c}-00.png').astype(np.float32); h, w = im.shape[:2]
    # background: each row's colour at the far edges
    bg = (np.median(im[:, :25], 1) + np.median(im[:, -25:], 1)) / 2
    diff = np.abs(im - bg[:, None, :]).max(2)
    m = diff > 34
    m = nd.binary_opening(m, iterations=2); lab, k = nd.label(m); sizes = nd.sum(m, lab, range(1, k + 1)); m = lab == (1 + int(np.argmax(sizes)))
    m = nd.binary_fill_holes(m)
    ys = np.flatnonzero(m.any(1)); top, hem = int(ys[0]), int(ys[-1])
    def segs(row):
        xs = np.flatnonzero(row); s = []
        if not len(xs): return s
        a = p = xs[0]
        for x in xs[1:]:
            if x > p + 3: s.append([int(a), int(p)]); a = x
            p = x
        s.append([int(a), int(p)]); return [q for q in s if q[1] - q[0] > 6]
    # armpit: first row where the sleeves stand apart from the body; sleeve hem: the last such row
    three = [y for y in range(top, hem) if len(segs(m[y])) >= 3]
    arm, shem = (three[0], three[-1]) if three else (top + int((hem - top) * 0.36), top + int((hem - top) * 0.42))
    stop = top + int((arm - top) * 0.28)
    er = nd.binary_erosion(m, iterations=3)
    rows = []
    t0 = segs(er[min(arm + 4, hem)]); t0 = t0[1] if len(t0) >= 3 else t0[0]
    for y in range(top, hem + 1, 3):
        s = segs(er[y])
        if not s: continue
        full = [s[0][0], s[-1][1]]
        if y >= arm and len(s) >= 3: torso = s[1]; sl = [s[0][0], s[1][0]]; sr = [s[1][1], s[-1][1]]
        elif y >= arm: torso = full; sl = sr = None
        else:
            t = max(0.0, (y - stop) / max(1, arm - stop))
            torso = [full[0] + (t0[0] - full[0]) * t if y > stop else full[0], full[1] + (t0[1] - full[1]) * t if y > stop else full[1]]
            sl = [full[0], torso[0]]; sr = [torso[1], full[1]]
        rows.append([y, torso, sl, sr])
    # the print: bright marks on the upper chest; the neck label: bright marks inside the collar
    L = im.mean(2); cloth = er & (L < np.percentile(L[er], 90) + 1)
    base = float(np.median(L[er]))
    bright = er & (L > base + 60)
    bl, bk = nd.label(nd.binary_dilation(bright, iterations=4))
    marks = [nd.find_objects(bl)[i] for i in range(bk)]
    marks = [s for s in marks if (s[0].stop - s[0].start) * (s[1].stop - s[1].start) > 60]
    chest = [s for s in marks if top + 40 < (s[0].start + s[0].stop) / 2 < arm and t0[0] < (s[1].start + s[1].stop) / 2 < t0[1]]
    pr = max(chest, key=lambda s: (s[0].stop - s[0].start) * (s[1].stop - s[1].start)) if chest else None
    fill = im.copy()
    def clean(img, ys, xs, pad=8):
        y0, y1, x0, x1 = ys.start - pad, ys.stop + pad, xs.start - pad, xs.stop + pad
        mk = np.zeros((h, w), np.uint8); mk[y0:y1, x0:x1] = 255
        return cv2.inpaint(np.clip(img, 0, 255).astype(np.uint8), mk, 9, cv2.INPAINT_TELEA).astype(np.float32)
    back = im.copy()
    for s in chest: back = clean(back, s[0], s[1])
    front = back.copy()  # the print comes off the photo: the 3D view prints the brand mark crisp on top
    # the neck label sits inside the back collar: clear the collar's middle on the back copy
    cxm = int((t0[0] + t0[1]) / 2); y1 = top + int((arm - top) * 0.24)
    mk = np.zeros((h, w), np.float32); mk[top - 4:y1, cxm - 70:cxm + 70] = 1; mk = cv2.GaussianBlur(mk, (0, 0), 6)[..., None]
    back = back * (1 - mk) + np.median(im[er], 0) * mk
    # garment only: the background filled from the nearest cloth, so samples at the edge never pick up the backdrop
    # (taken from well inside the edge, where the studio rim light and backdrop don't reach, and settled towards the
    # cloth's own colour, so a shoulder or sleeve sampled a little wide stays the same cloth)
    deep = nd.binary_erosion(m, iterations=10); med = np.median(im[er], 0)
    def solid(img):
        _, (iy, ix) = nd.distance_transform_edt(~deep, return_indices=True)
        o = cv2.GaussianBlur(img[iy, ix], (0, 0), 6) * 0.5 + med * 0.5
        rim = (er & ~deep)[..., None]
        return np.where(deep[..., None], img, np.where(rim, img * 0.4 + o * 0.6, o))
    X0, X1, Y0, Y1 = max(0, int(np.flatnonzero(m.any(0))[0]) - 6), min(w, int(np.flatnonzero(m.any(0))[-1]) + 7), max(0, top - 6), min(h, hem + 7)
    cv2.imwrite(f'{out}/tee-{c}.jpg', solid(front)[Y0:Y1, X0:X1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(f'{out}/tee-{c}-back.jpg', solid(back)[Y0:Y1, X0:X1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    # side: a plain patch from the lower body, large shading flattened
    cy, cx = int(arm + (hem - arm) * 0.55), int((t0[0] + t0[1]) / 2)
    p = back[cy - 60:cy + 60, cx - 50:cx + 50]; low = cv2.GaussianBlur(p, (0, 0), 18); p = p / np.maximum(low, 1) * low.mean((0, 1))
    cv2.imwrite(f'{out}/tee-{c}-side.jpg', np.clip(p, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
    printC = [(pr[1].start + pr[1].stop) / 2, (pr[0].start + pr[0].stop) / 2] if pr else None
    meta[c] = {'x0': X0, 'y0': Y0, 'w': X1 - X0, 'h': Y1 - Y0, 'tee': {'top': top, 'arm': arm, 'sleeveTop': stop, 'sleeveHem': shem, 'hem': hem},
               'print': printC, 'printSize': [pr[1].stop - pr[1].start - 8, pr[0].stop - pr[0].start - 8] if pr else None, 'inside': [float(v) for v in np.median(im[er], 0)[::-1] * 0.55], 'rows': rows}
    print(c, top, arm, shem, hem, 'print', printC, 'marks', len(marks))
json.dump(meta, open(f'{out}/tees.json', 'w'), separators=(',', ':'))
