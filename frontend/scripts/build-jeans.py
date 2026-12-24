# Usage: python build-jeans.py <frames dir> public/fit3d
# Jeans textures for the live try-on, taken only from each style's own product video (public/products/<slug>.mp4):
# its first frame (straight-on front) and its back frame (straight-on back, five sixths of the way through the clip).
# Frames are exported as PNG named <slug>-<NN>.png (24 evenly spaced frames, 00-23), e.g. by drawing the video into a
# canvas in a browser. For each view: the garment cut out of the backdrop, and row tables (whole span and each leg)
# so the 3D jeans can take the picture row by row.
import cv2, numpy as np, json, sys
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
VIEWS = {'front': '00', 'back': '20'}


def segs(row):
    xs = np.flatnonzero(row); s = []
    if not len(xs): return s
    a = p = xs[0]
    for x in xs[1:]:
        if x > p + 2: s.append([int(a), int(p)]); a = x
        p = x
    s.append([int(a), int(p)]); return [q for q in s if q[1] - q[0] > 6]


def view(im):
    h, w = im.shape[:2]
    bg = (np.median(im[:, :25], 1) + np.median(im[:, -25:], 1)) / 2
    diff = np.abs(im - bg[:, None, :]).max(2)
    blue = (im[..., 0] - im[..., 2]) > 14  # denim is bluer than the grey backdrop and its shadow
    m = (diff > 30) & blue | (diff > 70)
    m = nd.binary_opening(m, iterations=2); lab, k = nd.label(m); sizes = nd.sum(m, lab, range(1, k + 1)); m = lab == (1 + int(np.argmax(sizes)))
    m = nd.binary_fill_holes(nd.binary_closing(m, iterations=3))
    ys = np.flatnonzero(m.any(1)); top, hem = int(ys[0]), int(ys[-1])
    er = nd.binary_erosion(m, iterations=3)
    # crotch: the top of the longest unbroken run of rows where the legs stand apart
    two = [len(segs(er[y])) >= 2 for y in range(top, hem + 1)]
    best, run, start = (0, top), 0, top
    for k, t in enumerate(two):
        if t: start = start if run else top + k; run += 1; best = max(best, (run, start))
        else: run = 0
    crotch = best[1]
    rows = []
    for y in range(top, hem + 1, 3):
        s = segs(er[y])
        if s: rows.append([y, [s[0][0], s[-1][1]], s[0] if len(s) > 1 else None, s[-1] if len(s) > 1 else None])
    # the garment only: the backdrop filled from the nearest cloth, so samples at the edge never pick it up
    _, (iy, ix) = nd.distance_transform_edt(~er, return_indices=True)
    solid = np.where(er[..., None], im, cv2.GaussianBlur(im[iy, ix], (0, 0), 4))
    xs = np.flatnonzero(m.any(0)); X0, X1, Y0, Y1 = max(0, int(xs[0]) - 6), min(w, int(xs[-1]) + 7), max(0, top - 6), min(h, hem + 7)
    ref = {'x0': X0, 'y0': Y0, 'w': X1 - X0, 'h': Y1 - Y0, 'jeans': {'top': top, 'crotch': crotch, 'hem': hem}, 'rows': rows}
    return solid[Y0:Y1, X0:X1], ref, er, solid


meta = {}
for slug in ['straight-fit-blue-jeans', 'baggy-light-blue-jeans']:
    entry = {}
    for name, nn in VIEWS.items():
        im = cv2.imread(f'{src}/{slug}-{nn}.png').astype(np.float32)
        crop, ref, er, solid = view(im)
        cv2.imwrite(f'{out}/jeans-{slug}{"" if name == "front" else "-back"}.jpg', np.clip(crop, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
        entry[name] = ref
        if name == 'front':
            # side: a plain strip of one leg, large shading flattened; the inside: the denim a shade darker
            r = [q for q in ref['rows'] if q[2] and q[0] > ref['jeans']['crotch'] + 40][0]
            lx = (r[2][0] + r[2][1]) // 2; cy = int(ref['jeans']['crotch'] + (ref['jeans']['hem'] - ref['jeans']['crotch']) * 0.45)
            p = solid[cy - 90:cy + 90, lx - 30:lx + 30]; low = cv2.GaussianBlur(p, (0, 0), 18); p = p / np.maximum(low, 1) * low.mean((0, 1))
            cv2.imwrite(f'{out}/jeans-{slug}-side.jpg', np.clip(p, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 90])
            den = np.median(im[er], 0)[::-1]
            entry['denim'] = [float(v) for v in den]; entry['inside'] = [float(v) * 0.55 for v in den]
        print(slug, name, ref['jeans'])
    meta[slug] = entry
json.dump(meta, open(f'{out}/jeans.json', 'w'), separators=(',', ':'))
