"""Pack the raw frames of bake-vfx.mjs into 6x4 transparent WebP flipbooks.

usage: python scripts/bake-vfx.py <raw dir> <out dir>
"""
import glob, os, sys
import numpy as np
from PIL import Image

SIZE, FRAMES, COLS = 192, 24, 6
src, out = sys.argv[1:3]
os.makedirs(out, exist_ok=True)

# Fade light that would be cut by the edge of the tile.
r = np.hypot(*np.meshgrid(*[(np.arange(SIZE) - SIZE / 2 + 0.5) / (SIZE / 2)] * 2))
mask = np.clip((1.0 - r) / 0.16, 0, 1)

for f in sorted(glob.glob(os.path.join(src, "*.rgba"))):
    a = np.fromfile(f, np.uint8).reshape(FRAMES, SIZE, SIZE, 4).copy()
    a[..., 3] = (a[..., 3] * mask).astype(np.uint8)
    a[a[..., 3] < 3] = 0
    sheet = a.reshape(FRAMES // COLS, COLS, SIZE, SIZE, 4).swapaxes(1, 2).reshape(-1, SIZE * COLS, 4)
    name = os.path.splitext(os.path.basename(f))[0]
    dst = os.path.join(out, name + ".webp")
    Image.fromarray(sheet, "RGBA").save(dst, quality=72, alpha_quality=80, method=6)
    print(name, os.path.getsize(dst) // 1024, "KB")
