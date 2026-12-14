#!/usr/bin/env python3
"""Makes the small WebP images the game ships from the full-size originals.

Originals live in art-source/images/<folder>/ (kept for editing, never
shipped). This writes src/public/images/<folder>/<name>.webp. Run it again
after adding or changing art:  python3 scripts/optimize_images.py

  spells      sprite sheets, each frame 128 px (the game shows them at most
              120 px). Lossless with nearest-neighbour scaling, so the flat
              background colour stays exact for the game to cut out.
  heroes      768 px, quality 82.
  background  full size, quality 80.
  effects     full size, lossless.
"""
import os, re, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'art-source', 'images')
OUT = os.path.join(ROOT, 'src', 'public', 'images')
SPELL_FRAME = 128
HERO_SIZE = 768

def spell_grid():
    """cols/rows per spell sheet file name, from spellConfigs.js."""
    text = open(os.path.join(ROOT, 'src', 'spellConfigs.js'), encoding='utf-8').read()
    grid = {}
    for m in re.finditer(r'file:\s*"([^"]+)"[^}]*?cols:\s*(\d+),\s*rows:\s*(\d+)', text):
        grid[os.path.splitext(os.path.basename(m.group(1)))[0]] = (int(m.group(2)), int(m.group(3)))
    return grid

def save(im, path, **kw):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'WEBP', method=6, **kw)

def main():
    grid = spell_grid()
    total_in = total_out = 0
    for folder in ('spells', 'heroes', 'background', 'effects'):
        src_dir = os.path.join(SRC, folder)
        if not os.path.isdir(src_dir):
            continue
        for name in sorted(os.listdir(src_dir)):
            base, ext = os.path.splitext(name)
            if ext.lower() not in ('.png', '.jpg', '.jpeg'):
                continue
            src = os.path.join(src_dir, name)
            dst = os.path.join(OUT, folder, base + '.webp')
            im = Image.open(src)
            has_alpha = im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info)
            if folder == 'spells':
                cols, rows = grid.get(base, (2, 2) if '_2x2' in base else (1, 1))
                im = im.convert('RGBA').resize((cols * SPELL_FRAME, rows * SPELL_FRAME), Image.NEAREST)
                save(im, dst, lossless=True, exact=True)
            elif folder == 'heroes':
                im = im.convert('RGBA' if has_alpha else 'RGB')
                if max(im.size) > HERO_SIZE:
                    im.thumbnail((HERO_SIZE, HERO_SIZE), Image.LANCZOS)
                save(im, dst, quality=82)
            elif folder == 'background':
                save(im.convert('RGB'), dst, quality=80)
            else:
                save(im.convert('RGBA'), dst, lossless=True, exact=True)
            total_in += os.path.getsize(src)
            total_out += os.path.getsize(dst)
    print(f'{total_in / 1e6:.1f} MB of originals -> {total_out / 1e6:.1f} MB shipped')

if __name__ == '__main__':
    sys.exit(main())
