"""Cuts out thumb and index finger for train-touch.py. Needs numpy, opencv-python-headless and ffmpeg, and mediapipe for photos.

  python scripts/prepare-touch.py OUT ipn DATA       the training videos of IPN Hand, DATA as in prepare-fast.py
  python scripts/prepare-touch.py OUT photos NAME FOLDER [COUNT]   photos in one folder per gesture, as HaGRID has them
  python scripts/prepare-touch.py OUT video NAME VIDEO SEEN.json TOUCH.json   your own video, what the tracker saw in it, and label-touch.js

Writes OUT/<name>.npy with grey cuts of 96 x 96, 40 pixels to a palm, fingers up, and OUT/<name>.npz with for each cut:
  who, clip, time    the person, one hand in one video, and when, in ms
  points             the 21 points, in palms from the middle of the cut
  what               the gesture of a photo, or ''
  touch              1 or 0 where label-touch.js knows it, else -1; 2 more in the half that is for judging
"""
import json, subprocess, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2
import numpy as np

SIZE, SCALE = 96, 40


def palm_of(p):
    d = lambda a, b: np.linalg.norm(p[..., a, :] - p[..., b, :], axis=-1)
    return np.maximum(np.maximum(d(0, 9), 1.2 * d(5, 17)), 4)


def cut(grey, p):
    """The square between thumb and index finger. Twice as fine first and then averaged, as touch.js does."""
    palm, middle = palm_of(p), (p[4] + p[8]) / 2
    up = p[9] - p[0]
    up = up / max(np.linalg.norm(up), 1e-3)
    right = np.array([-up[1], up[0]])
    step = palm / SCALE / 2
    n = SIZE * 2
    # From a pixel of the cut to one of the picture; pixels are counted by their middles.
    m = np.stack([right * step, -up * step, middle - 0.5 - (right - up) * step * (n - 1) / 2], 1)
    fine = cv2.warpAffine(grey, m.astype(np.float64), (n, n), flags=cv2.INTER_LINEAR | cv2.WARP_INVERSE_MAP, borderValue=0)
    small = fine.reshape(SIZE, 2, SIZE, 2).mean((1, 3))
    q = (p - middle) / palm
    return small.round().astype(np.uint8), np.stack([q @ right, q @ -up], -1).astype(np.float32)


def save(out, name, rows):
    np.save(out / f'{name}.npy', np.stack([r[0] for r in rows]))
    np.savez(out / f'{name}.npz', points=np.stack([r[1] for r in rows]), who=np.array([r[2] for r in rows]), clip=np.array([r[3] for r in rows]), time=np.array([r[4] for r in rows], np.float64), what=np.array([r[5] for r in rows]), touch=np.array([r[6] if len(r) > 6 else -1 for r in rows], np.int8))
    return len(rows)


def pictures(path, w, h):
    run = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '1', '-i', str(path), '-vf', f'fps=30,scale={w}:{h}:flags=area,format=gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    while len(data := run.stdout.read(w * h)) == w * h:
        yield np.frombuffer(data, np.uint8).reshape(h, w)


def ipn(job):
    path, out, root = job
    if (out / f'ipn-{path.stem}.npz').exists():
        return path.stem, 'there'
    with zipfile.ZipFile(root / 'raw/gt.zip') as z:
        data = json.loads(z.read(next(n for n in z.namelist() if n.endswith(f'/{path.stem}.json') and 'landmarks_gt' in n and '/._' not in n)))
    truth = np.full((len(data), 2, 21, 2), np.nan)
    for i, key in enumerate(sorted(data)):
        for hand in data[key]['hand_landmarks']:
            truth[i, int(hand['handedness'] == 'Right')] = [[hand['landmarks'][str(k)][0] * 640, hand['landmarks'][str(k)][1] * 480] for k in range(21)]
    gap = np.linalg.norm(truth[:, :, 4] - truth[:, :, 8], axis=-1) / palm_of(truth)
    # Everything around fingers that come close, and one second in eight of the rest. A cut also needs the pictures just before it.
    near = np.nan_to_num(gap, nan=9) < 0.6
    keep = np.array([np.convolve(n, np.ones(17), 'same') > 0 for n in near.T]).T
    keep |= (np.arange(len(gap)) // 30 % 8 == 0)[:, None]
    keep &= ~np.isnan(gap)
    who, rows = '_'.join(path.stem.split('_')[:3]), []
    for i, grey in enumerate(pictures(path, 640, 480)):
        if i < len(keep):
            for side in np.flatnonzero(keep[i]):
                small, q = cut(grey, truth[i, side])
                rows.append((small, q, who, f'{path.stem} {side}', i * 1000 / 30, ''))
    if abs(i + 1 - len(gap)) > 2:
        return path.stem, f'SKIPPED: {i + 1} pictures, {len(gap)} answers'
    return path.stem, save(out, f'ipn-{path.stem}', rows)


def finder():
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision
    model = Path(__file__).resolve().parent / '../../../ml-lab/midair-touch/raw/hand_landmarker.task'
    made = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(base_options=BaseOptions(model_asset_path=str(model.resolve())), num_hands=2, min_hand_detection_confidence=0.5))
    return lambda rgb: made.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)).hand_landmarks


def photos(job):
    files, out, name = job
    find, rows = finder(), []
    for path, what in files:
        picture = cv2.imread(str(path))
        if picture is None:
            continue
        h, w = picture.shape[:2]
        k = min(1, 640 / max(h, w))
        if k < 1:
            picture = cv2.resize(picture, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
        h, w = picture.shape[:2]
        grey = cv2.cvtColor(picture, cv2.COLOR_BGR2GRAY)
        for i, hand in enumerate(find(cv2.cvtColor(picture, cv2.COLOR_BGR2RGB))):
            p = np.array([[q.x * w, q.y * h] for q in hand])
            if palm_of(p) >= 24:
                small, q = cut(grey, p)
                rows.append((small, q, path.stem, f'{path.stem} {i}', 0, what))
    return save(out, name, rows) if rows else 0


def main():
    out, kind, *rest = sys.argv[1:]
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    if kind == 'ipn':
        root = Path(rest[0])
        train = {l.split()[0] for l in open(root / 'early/ann/splits/train_list.txt') if l.strip()}
        videos = sorted(p for p in (root / 'videos').rglob('*.avi') if not p.name.startswith('._') and p.stem in train)
        with ProcessPoolExecutor(6) as pool:
            for name, what in pool.map(ipn, [(p, out, root) for p in videos]):
                print(name, what, flush=True)
    elif kind == 'photos':
        name, folder, count = rest[0], Path(rest[1]), int(rest[2]) if len(rest) > 2 else 10 ** 9
        files = [(p, d.name) for d in sorted(folder.iterdir()) if d.is_dir() for p in sorted(d.glob('*.jp*g'))[:count] if not p.name.startswith('._')]
        parts = [(files[i::6], out, f'{name}-{i}') for i in range(6)]
        with ProcessPoolExecutor(6) as pool:
            print(sum(pool.map(photos, parts)), 'hands in', len(files), 'pictures')
    elif kind == 'video':
        name, video, seen, touch = rest
        seen, touch = json.load(open(seen)), json.load(open(touch))
        # A phone stores its video on its side: ask for the size of a picture as it is shown.
        first = subprocess.run(['ffmpeg', '-v', 'error', '-i', video, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], capture_output=True).stdout
        size = cv2.imdecode(np.frombuffer(first, np.uint8), 0).shape[::-1]
        k = 640 / max(size)
        w, h = (round(v * k) for v in size)
        raw = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', video, '-fps_mode', 'passthrough', '-vf', f'scale={w}:{h}:flags=area,format=gray,settb=1/60,setpts=N', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
        rows = []
        for i, hands in enumerate(seen['hands']):
            data = raw.stdout.read(w * h)
            if len(data) < w * h:
                break
            grey = np.frombuffer(data, np.uint8).reshape(h, w)
            for hand, known in zip(hands, touch['touch'][i]):
                small, q = cut(grey, np.array(hand['points']) * [w, h])
                rows.append((small, q, 'me', f'{name} {hand["side"]}', seen['times'][i], '', known + 2 * touch['judge'][i] if known >= 0 else -1))
        print(save(out, name, rows), 'hands')


if __name__ == '__main__':
    main()
