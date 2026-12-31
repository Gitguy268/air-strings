# Makes the small copies of the scans in scans/picked.json, for the repository midair-scans.
#   uv run --with nibabel --with scipy --with simpleitk scripts/make-scans.py CACHE OUT [id ...]
# Every scan is turned upright, made 8-bit, cut to what is in it and shrunk to 224 points along its longest side, or more when it is thin.
import concurrent.futures, gzip, io, json, pathlib, sys, urllib.request, zipfile

import nibabel as nib
import numpy as np
from scipy import ndimage

LONG = 224
root = pathlib.Path(__file__).resolve().parent.parent
cache, out = map(pathlib.Path, sys.argv[1:3])


class Remote(io.RawIOBase):
    """A file on a server, read in pieces, to take one scan out of a zip of gigabytes."""

    def __init__(self, url):
        self.url, self.at = url, 0
        with self.ask(0, 0) as r:
            self.size = int(r.headers['content-range'].split('/')[1])

    def ask(self, a, b):
        return urllib.request.urlopen(urllib.request.Request(self.url, headers={'range': f'bytes={a}-{b}'}), timeout=60)

    def seekable(self): return True
    def readable(self): return True
    def tell(self): return self.at

    def seek(self, to, whence=0):
        self.at = to + (0, self.at, self.size)[whence]
        return self.at

    def readinto(self, buffer):
        n = min(len(buffer), self.size - self.at)
        if n <= 0: return 0
        with self.ask(self.at, self.at + n - 1) as r: data = r.read()
        buffer[:len(data)] = data
        self.at += len(data)
        return len(data)


def fetch(scan):
    url, _, inside = scan['url'].partition('#')
    path = cache / (scan['id'] + ''.join(pathlib.Path(inside or url).suffixes[-2:] if not inside else ['.mha']))
    if path.exists(): return path
    part = path.with_suffix('.part')
    with open(part, 'wb') as f:
        if inside:
            with zipfile.ZipFile(io.BufferedReader(Remote(url), 1 << 20)) as z: f.write(z.read(inside))
        else:
            with urllib.request.urlopen(url, timeout=60) as r:
                while piece := r.read(1 << 20): f.write(piece)
    part.rename(path)
    return path


def load(path):
    """The scan with x to the right, y to the front and z up, and the size of a point."""
    if path.suffix == '.mha':
        import SimpleITK as sitk
        image = sitk.DICOMOrient(sitk.ReadImage(str(path)), 'LPS')
        data = sitk.GetArrayFromImage(image).transpose(2, 1, 0)[::-1, ::-1]  # x to the left and y to the back become right and front
        return data.astype(np.float32), np.array(image.GetSpacing())
    image = nib.as_closest_canonical(nib.load(path))
    data = np.asanyarray(image.dataobj)
    if data.ndim > 3: data = data.reshape(*data.shape[:3], -1)[..., 0]
    return np.nan_to_num(data.astype(np.float32)), np.array(image.header.get_zooms()[:3], float)


def make(scan):
    data, step = load(fetch(scan))
    low, high = np.percentile(data[::2, ::2, ::2], [1, 99.8])
    data = np.clip((data - low) / max(high - low, 1e-6), 0, 1)
    # Cut away the empty air around it.
    solid = ndimage.binary_opening(ndimage.zoom(data, np.minimum(1, 96 / np.array(data.shape)), order=1) > 0.12, iterations=1)
    if solid.any():
        for axis, n in enumerate(data.shape):
            hit = np.flatnonzero(solid.any(axis=tuple(k for k in range(3) if k != axis))) / solid.shape[axis] * n
            a, b = int(max(0, hit[0] - 0.03 * n)), int(min(n, hit[-1] + 0.04 * n + n / solid.shape[axis]))
            data = np.take(data, range(a, b), axis=axis)
    size = np.array(data.shape) * step
    longest = min(LONG * 1.6, size.max() / (size.prod() ** (1 / 3)) * LONG * 0.85)  # a long, thin scan gets more points along its length
    point = max(size.max() / max(longest, LONG), step.min())
    zoom = step / point
    data = ndimage.gaussian_filter(data, np.maximum(0, (1 / zoom - 1) / 2.5))  # or fine stripes turn into wide ones
    data = np.clip(ndimage.zoom(data, zoom, order=1, grid_mode=True, mode='nearest'), 0, 1)
    small = np.where(data < 0.035, 0, data * 255).round().astype(np.uint8)  # even noise in the air would triple the file
    # Where a source still shows a face, that part goes: from and to, of the depth and of the height.
    for a, b, c, d in scan.get('faceless', []):
        _, h, w = small.shape
        small[:, int(a * h):int(b * h), int(c * w):int(d * w)] = 0
    image = nib.Nifti1Image(small, np.diag([point] * 3 + [1]))
    raw = image.to_bytes()
    path = out / f"{scan['id']}.nii.gz"
    path.write_bytes(gzip.compress(raw, 9, mtime=0))
    return small.shape, round(point, 3), round(path.stat().st_size / 1e6, 1)


if __name__ == '__main__':
    cache.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    picked = [s for s in json.loads((root / 'scans/picked.json').read_text()) if not sys.argv[3:] or s['id'] in sys.argv[3:]]
    def one(scan):
        try: return scan['id'], *make(scan)
        except Exception as e: return scan['id'], repr(e)
    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        for done in pool.map(one, picked): print(*done, flush=True)
