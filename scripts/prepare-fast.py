"""Makes the IPN Hand videos ready for train-fast.py. Needs numpy and ffmpeg.

  python scripts/prepare-fast.py DATA          the 148 training videos, 16 windows of two seconds each, about 10 GB
  python scripts/prepare-fast.py DATA test     the 52 test videos, whole, about 16 GB

DATA/videos holds the .avi files, DATA/raw/gt.zip and mphands.zip are IPN_HandS_landmarks_GT.zip and _MPHands.zip, and
DATA/early/ann is IPN_HandS_annotations.zip, unpacked. For every video there will be
  <video>.npy   the pictures (n, 240, 320), grey
  <video>.npz   frame (n): number in the video. start (n): True where a window begins. gt and mp (n, 2 hands, 21, 2): the
                corrected points and those of MediaPipe in pixels, NaN without a hand. Hand 0 is Left, 1 is Right.
"""
import json, subprocess, sys, zipfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import numpy as np

ROOT = Path(sys.argv[1]).resolve()
RAW, WORK = ROOT / 'raw', ROOT / 'work'
W, H, WINDOW = 320, 240, 60


def points(archive, folder, video):
    with zipfile.ZipFile(RAW / archive) as z:
        name = next(n for n in z.namelist() if n.endswith(f'/{video}.json') and folder in n and '/._' not in n)
        data = json.loads(z.read(name))
    out = np.full((len(data), 2, 21, 2), np.nan, np.float32)
    for i, key in enumerate(sorted(data)):
        assert int(key.rsplit('_', 1)[1][:-4]) == i + 1, key
        for hand in data[key]['hand_landmarks']:
            side = int(hand['handedness'] == 'Right')
            if np.isnan(out[i, side, 0, 0]):
                out[i, side] = [[hand['landmarks'][str(k)][0] * W, hand['landmarks'][str(k)][1] * H] for k in range(21)]
    return out


def windows(gt, count):
    """Half the windows where the fingertips move fastest, half spread evenly."""
    starts = np.arange(0, len(gt) - WINDOW, WINDOW)
    step = np.linalg.norm(np.diff(gt[:, :, [4, 8, 12]], axis=0), axis=-1)
    fast = np.array([np.nan_to_num(step[s:s + WINDOW]).mean() for s in starts])
    seen = np.array([(~np.isnan(gt[s:s + WINDOW, :, 0, 0])).any(1).mean() for s in starts])
    starts, fast = starts[seen > 0.7], fast[seen > 0.7]
    order = np.argsort(-fast)
    quick = order[:count // 2]
    rest = order[count // 2:]
    even = rest[np.linspace(0, len(rest) - 1, min(count - len(quick), len(rest))).astype(int)] if len(rest) else rest
    return np.sort(starts[np.unique(np.concatenate([quick, even]))])


def one(job):
    path, count, out = job
    video = path.stem
    if (out / f'{video}.npz').exists():
        return video, 'there'
    gt, mp = points('gt.zip', 'landmarks_gt', video), points('mphands.zip', 'landmarks_mp_hands', video)
    n = min(len(gt), len(mp))
    starts = windows(gt[:n], count) if count else np.array([0])
    keep = np.zeros(n, bool)
    for s in starts:
        keep[s:s + WINDOW if count else n] = True
    run = subprocess.Popen(['ffmpeg', '-v', 'error', '-threads', '1', '-i', str(path), '-vf', f'fps=30,scale={W}:{H}:flags=area,format=gray', '-f', 'rawvideo', '-'], stdout=subprocess.PIPE)
    pictures, i = [], 0
    while len(data := run.stdout.read(W * H)) == W * H:
        if i < n and keep[i]:
            pictures.append(np.frombuffer(data, np.uint8).reshape(H, W))
        i += 1
    if abs(i - n) > 2 or len(pictures) != keep.sum():
        return video, f'SKIPPED: {i} pictures, {n} answers'
    frame = np.flatnonzero(keep)
    np.save(out / f'{video}.npy', np.stack(pictures))
    np.savez(out / f'{video}.npz', frame=frame, start=np.isin(frame, starts), gt=gt[frame], mp=mp[frame])
    return video, f'{len(frame)} of {i}'


if __name__ == '__main__':
    videos = sorted(p for p in (ROOT / 'videos').rglob('*') if p.suffix in ('.mp4', '.avi') and not p.name.startswith('._'))
    train = {l.split()[0] for l in open(ROOT / 'early/ann/splits/train_list.txt') if l.strip()}
    # The test people only when asked, so that nothing is tuned on them by accident.
    test = 'test' in sys.argv[2:]
    WORK.mkdir(exist_ok=True)
    (ROOT / 'test').mkdir(exist_ok=True)
    # Whole videos for the test, in a folder that training never reads.
    jobs = [(p, 0 if test else 16, ROOT / 'test' if test else WORK) for p in videos if (p.stem not in train) == test]
    with ProcessPoolExecutor(5) as pool:
        for video, what in pool.map(one, jobs):
            if not what.endswith('there'):
                print(video, what, flush=True)
