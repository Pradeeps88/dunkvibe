# Usage: python build-jeans.py public/products public/fit3d
# Jeans textures from the shop's own product photos (one per live style): front as photographed (wash, whiskers, the
# DV mark), a clean back (no fly, mark or rivets, a centre seam), a plain side patch, and row tables (whole span and
# each leg) so the 3D jeans can take the photo row by row.
import cv2, numpy as np, json, sys
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
meta = {}
for slug in ['straight-fit-blue-jeans', 'baggy-light-blue-jeans']:
    im = cv2.imread(f'{src}/{slug}.jpg').astype(np.float32); h, w = im.shape[:2]
    bg = (np.median(im[:, :25], 1) + np.median(im[:, -25:], 1)) / 2
    diff = np.abs(im - bg[:, None, :]).max(2)
    blue = (im[..., 0] - im[..., 2]) > 14  # denim is bluer than the grey backdrop and its shadow
    m = (diff > 30) & blue | (diff > 70)
    m = nd.binary_opening(m, iterations=2); lab, k = nd.label(m); sizes = nd.sum(m, lab, range(1, k + 1)); m = lab == (1 + int(np.argmax(sizes)))
    m = nd.binary_closing(m, iterations=3)
    # fill holes, but keep the gap between the legs open (it touches the bottom edge of the garment's box)
    m = nd.binary_fill_holes(m) & ~(nd.binary_fill_holes(m) & ~m & False)
    ys = np.flatnonzero(m.any(1)); top, hem = int(ys[0]), int(ys[-1])
    def segs(row):
        xs = np.flatnonzero(row); s = []
        if not len(xs): return s
        a = p = xs[0]
        for x in xs[1:]:
            if x > p + 2: s.append([int(a), int(p)]); a = x
            p = x
        s.append([int(a), int(p)]); return [q for q in s if q[1] - q[0] > 6]
    er = nd.binary_erosion(m, iterations=3)
    # crotch: the top of the unbroken run of rows, up from the hem, where the legs stand apart
    two = [len(segs(er[y])) >= 2 for y in range(top, hem + 1)]
    best, run, start = (0, top), 0, top
    for k, t in enumerate(two):
        if t: start = start if run else top + k; run += 1; best = max(best, (run, start))
        else: run = 0
    crotch = best[1]
    rows = []
    for y in range(top, hem + 1, 3):
        s = segs(er[y])
        if not s: continue
        rows.append([y, [s[0][0], s[-1][1]], s[0] if len(s) > 1 else None, s[-1] if len(s) > 1 else None])
    # the DV mark and the metal: small, much brighter or darker marks in the upper front
    L = im.mean(2); base = cv2.medianBlur(np.clip(L, 0, 255).astype(np.uint8), 21).astype(np.float32)
    strong = er & (np.abs(L - base) > 55); strong[crotch:] = False; strong[:top + 14] = False  # keep the waistband's edge
    sl, sk = nd.label(nd.binary_dilation(strong, iterations=3)); sz = nd.sum(strong, sl, range(1, sk + 1))
    marks = np.isin(sl, [i + 1 for i in range(sk) if 6 < sz[i] < 1500])  # the mark, button and rivets; not seams or wash
    marks = nd.binary_dilation(marks, iterations=4)
    def solid(img):
        _, (iy, ix) = nd.distance_transform_edt(~er, return_indices=True)
        o = img[iy, ix]; return np.where(er[..., None], img, cv2.GaussianBlur(o, (0, 0), 4))
    im = solid(im)  # backdrop filled from the cloth first, so nothing below ever carries it in
    back = cv2.inpaint(np.clip(im, 0, 255).astype(np.uint8), marks.astype(np.uint8) * 255, 9, cv2.INPAINT_TELEA).astype(np.float32)
    # back: mirror the left half over the fly (a plain centre seam)
    cx = int(np.mean([(r[1][0] + r[1][1]) / 2 for r in rows if r[0] < crotch]))
    mir = np.roll(back[:, ::-1], 2 * cx - w + 1, axis=1)
    fm = np.zeros((h, w), np.float32); fm[top:crotch - 12, cx - 4:cx + 60] = 1; fm = cv2.GaussianBlur(fm, (0, 0), 6)[..., None]
    back = back * (1 - fm) + mir * fm
    def solid(img):
        _, (iy, ix) = nd.distance_transform_edt(~er, return_indices=True)
        o = img[iy, ix]; return np.where(er[..., None], img, cv2.GaussianBlur(o, (0, 0), 4))
    xs = np.flatnonzero(m.any(0)); X0, X1, Y0, Y1 = max(0, int(xs[0]) - 6), min(w, int(xs[-1]) + 7), max(0, top - 6), min(h, hem + 7)
    cv2.imwrite(f'{out}/jeans-{slug}.jpg', solid(im)[Y0:Y1, X0:X1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(f'{out}/jeans-{slug}-back.jpg', solid(back)[Y0:Y1, X0:X1], [cv2.IMWRITE_JPEG_QUALITY, 90])
    # side: a plain strip of one leg (outseam side), large shading flattened
    r = [q for q in rows if q[2] and q[0] > crotch + (hem - crotch) * 0.3][0]
    lx = (r[2][0] + r[2][1]) // 2; cy = int(crotch + (hem - crotch) * 0.45)
    p = back[cy - 90:cy + 90, lx - 30:lx + 30]; low = cv2.GaussianBlur(p, (0, 0), 18); p = p / np.maximum(low, 1) * low.mean((0, 1))
    cv2.imwrite(f'{out}/jeans-{slug}-side.jpg', np.clip(p, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
    den = np.median(im[er], 0)[::-1]
    meta[slug] = {'x0': X0, 'y0': Y0, 'w': X1 - X0, 'h': Y1 - Y0, 'jeans': {'top': top, 'crotch': crotch, 'hem': hem},
                  'denim': [float(v) for v in den], 'inside': [float(v) for v in den * 0.55], 'rows': rows}
    print(slug, top, crotch, hem, X0, X1)
json.dump(meta, open(f'{out}/jeans.json', 'w'), separators=(',', ':'))
