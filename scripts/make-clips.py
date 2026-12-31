#!/usr/bin/env python3
"""Makes the clips of Time: 120 pictures of a video in one file, each one on its own, so any moment opens at once.

    python3 scripts/make-clips.py FOLDER [id ...]

FOLDER holds the videos from the pages in clips/list.json, named <id>.<whatever>. Needs ffmpeg and cwebp.
"""
import glob, os, struct, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor

COUNT = 120
HD = 'scale=1280:720:force_original_aspect_ratio=increase:flags=lanczos,crop=1280:720'
# id: the parts of the video that are used, in seconds, how many of the pictures each part gets, what is done to them,
# and the quality for pictures so full of detail that they become too large
CLIPS = {
    'cactus': ([(2.6, 35.5, 120)], HD),
    'mushrooms': ([(0, 21.5, 120)], HD),
    # The maker shows it backwards already. Here open fingers are later, so it goes from fresh to mouldy.
    'strawberries': ([(0.2, 29.8, 120)], HD + ',hqdn3d=3:2:2:2,reverse', 60),
    'cicada': ([(2, 33, 120)], HD),
    'amaryllis': ([(0, 13.2, 120)], HD),
    'rocket': ([(20, 61, 120)], HD),
    'sun': ([(74.4, 82, 120)], HD),
    'storms': ([(0, 11.9, 120)], HD + ',hqdn3d=5:4:3:3', 45),
    'tower': ([(5, 24, 120)], HD + ',eq=contrast=1.7:brightness=-0.32'),
    # Twenty seconds of waiting between the shot and the flash are left out, and so is the edge of the film.
    'cannon': ([(8.5, 12.2, 22), (27.6, 50.4, 98)], 'yadif,scale=640:480,crop=590:332:20:74,hqdn3d=3:2:6:5,scale=1280:720:flags=lanczos'),
}


def make(name, folder):
    parts, look, *quality = CLIPS[name]
    source = glob.glob(os.path.join(folder, name + '.*'))[0]
    with tempfile.TemporaryDirectory() as tmp:
        for n, (start, end, count) in enumerate(parts):
            fps = f'{count}/{end - start}'
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-ss', str(start), '-t', str(end - start), '-i', source, '-an',
                            '-vf', f'setpts=PTS-STARTPTS,fps={fps},{look}', '-frames:v', str(count), f'{tmp}/{n}-%03d.png'], check=True)
        pictures = sorted(glob.glob(f'{tmp}/*.png'))
        assert COUNT - 2 <= len(pictures) <= COUNT, f'{name}: {len(pictures)} pictures'
        for picture in pictures:
            subprocess.run(['cwebp', '-quiet', '-q', str(quality[0] if quality else 72), '-m', '6', picture, '-o', picture + '.webp'], check=True)
        packed = [open(p + '.webp', 'rb').read() for p in pictures]
    to = os.path.join(os.path.dirname(__file__), '..', 'clips', name + '.bin')
    with open(to, 'wb') as out:
        out.write(struct.pack(f'<{len(packed) + 1}I', len(packed), *map(len, packed)))
        out.writelines(packed)
    return f'{name}: {len(packed)} pictures, {os.path.getsize(to) / 1e6:.1f} MB'


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    with ThreadPoolExecutor(4) as pool:
        for line in pool.map(lambda name: make(name, sys.argv[1]), sys.argv[2:] or CLIPS):
            print(line, flush=True)
