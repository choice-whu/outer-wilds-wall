import glob
import io
import json
import os
import struct
import sys
from PIL import Image


def optimize_glb(path: str) -> tuple[int, int]:
    before = os.path.getsize(path)
    with open(path, 'rb') as f:
        magic, version, _ = struct.unpack('<III', f.read(12))
        if magic != 0x46546C67 or version != 2:
            return before, before
        json_len, json_type = struct.unpack('<II', f.read(8))
        if json_type != 0x4E4F534A:
            return before, before
        gltf = json.loads(f.read(json_len).decode('utf-8'))
        rest = f.read(8)
        if len(rest) < 8:
            return before, before
        bin_len, bin_type = struct.unpack('<II', rest)
        if bin_type != 0x004E4942:
            return before, before
        bin_data = f.read(bin_len)

    images = gltf.get('images', [])
    buffer_views = gltf.get('bufferViews', [])
    if not images or not buffer_views:
        return before, before

    bv_bytes = {}
    for i, bv in enumerate(buffer_views):
        off = bv.get('byteOffset', 0)
        bv_bytes[i] = bin_data[off : off + bv['byteLength']]

    is_focal_wall = os.path.basename(path) == 'nomai_wall_slab.glb'
    max_dim = 1024 if is_focal_wall else 768

    for im in images:
        bv_idx = im.get('bufferView')
        if bv_idx is None or im.get('mimeType') != 'image/png':
            continue
        raw = bv_bytes[bv_idx]
        img = Image.open(io.BytesIO(raw))
        if img.mode == 'P' and 'transparency' in img.info:
            img = img.convert('RGBA')
        has_alpha = 'A' in img.getbands() and img.getchannel('A').getextrema()[0] < 255
        if has_alpha:
            continue

        rgb = img.convert('RGB')
        w, h = rgb.size
        if max(w, h) > max_dim:
            scale = float(max_dim) / max(w, h)
            rgb = rgb.resize(
                (max(1, round(w * scale)), max(1, round(h * scale))),
                Image.Resampling.LANCZOS,
            )

        out = io.BytesIO()
        is_normal = 'normal' in (im.get('name') or '').lower()
        if is_focal_wall and is_normal:
            rgb.save(out, format='JPEG', quality=86, subsampling=0, optimize=True)
        elif is_focal_wall:
            rgb.save(out, format='JPEG', quality=85, optimize=True)
        else:
            rgb.save(out, format='JPEG', quality=80, optimize=True)

        encoded = out.getvalue()
        if len(encoded) < len(raw):
            im['mimeType'] = 'image/jpeg'
            bv_bytes[bv_idx] = encoded

    new_bin = bytearray()
    for i, bv in enumerate(buffer_views):
        while len(new_bin) % 4 != 0:
            new_bin.append(0)
        chunk = bv_bytes[i]
        bv['byteOffset'] = len(new_bin)
        bv['byteLength'] = len(chunk)
        new_bin.extend(chunk)

    while len(new_bin) % 4 != 0:
        new_bin.append(0)

    if gltf.get('buffers'):
        gltf['buffers'][0]['byteLength'] = len(new_bin)

    json_bytes = bytearray(json.dumps(gltf, separators=(',', ':'), ensure_ascii=False).encode('utf-8'))
    while len(json_bytes) % 4 != 0:
        json_bytes.append(0x20)

    total_len = 12 + 8 + len(json_bytes) + 8 + len(new_bin)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total_len))
        f.write(struct.pack('<II', len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack('<II', len(new_bin), 0x004E4942))
        f.write(new_bin)

    return before, os.path.getsize(path)


def optimize_roughness(path: str) -> tuple[int, int]:
    before = os.path.getsize(path)
    img = Image.open(path).convert('L')
    w, h = img.size
    if max(w, h) > 512:
        scale = 512.0 / max(w, h)
        img = img.resize(
            (max(1, round(w * scale)), max(1, round(h * scale))),
            Image.Resampling.LANCZOS,
        )
    out = io.BytesIO()
    img.save(out, format='PNG', optimize=True)
    encoded = out.getvalue()
    if len(encoded) < before:
        with open(path, 'wb') as f:
            f.write(encoded)
        return before, len(encoded)
    return before, before


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(0)
    out_dir = sys.argv[1]
    total_before = 0
    total_after = 0

    for path in sorted(glob.glob(os.path.join(out_dir, 'assets', 'models', '*.glb'))):
        b, a = optimize_glb(path)
        total_before += b
        total_after += a

    for path in sorted(glob.glob(os.path.join(out_dir, 'assets', 'textures', '*_roughness.png'))):
        b, a = optimize_roughness(path)
        total_before += b
        total_after += a

    if total_before > 0:
        print(
            f'[optimize-deploy-assets] {total_before / 1e6:.2f} MB -> {total_after / 1e6:.2f} MB '
            f'(-{(1 - total_after / total_before) * 100:.1f}%)'
        )


if __name__ == '__main__':
    main()
