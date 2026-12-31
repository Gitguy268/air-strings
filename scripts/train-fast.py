"""Trains the small network behind "Hand tracking: Fast" (models/fast-hands.onnx).

It gets the hand in the last picture that MediaPipe answered, that answer, the hand in the newest picture and where the
points were one picture ago, and says where the 21 points are now. fast.js runs it once for every camera picture.
Data: IPN Hand and IPN HandS (CC BY 4.0), made ready by prepare-fast.py. Needs torch, numpy, onnx and onnxscript.

  python scripts/train-fast.py DATA --minutes 1     a short run, to see how fast it goes
  python scripts/train-fast.py DATA --steps 30000   the real one
"""
import argparse, time
from pathlib import Path
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F

SIZE = 64     # pixels of a crop
SPAN = 3.2    # a crop is this many palms wide
CHAIN = 4     # pictures followed in a row in one training step
LATER = 4     # and that many may have gone by since the answer before the first of them
TIPS = [4, 8, 12, 16, 20]
WEIGHT = torch.tensor([2.0 if k in TIPS else 1.0 for k in range(21)])


def palm_of(p):
    """As palmOf in pointer.js. p: (..., 21, 2)"""
    d = lambda a, b: (p[..., a, :] - p[..., b, :]).norm(dim=-1)
    return torch.maximum(d(0, 9), 1.2 * d(5, 17)).clamp(min=4)


def frame_of(p):
    """The square around a hand, fingers up: its middle, and the ways to its right and lower edge."""
    middle = (p.amin(-2) + p.amax(-2)) / 2
    up = p[..., 9, :] - p[..., 0, :]
    up = up / up.norm(dim=-1, keepdim=True).clamp(min=1e-3) * (palm_of(p) * SPAN / 2)[..., None]
    return middle, torch.stack([-up[..., 1], up[..., 0]], -1), -up


def into(p, frame):
    middle, right, down = (v[..., None, :] for v in frame)
    size = (right ** 2).sum(-1)
    return torch.stack([((p - middle) * right).sum(-1) / size, ((p - middle) * down).sum(-1) / size], -1)


def out_of(q, frame):
    middle, right, down = (v[..., None, :] for v in frame)
    return middle + q[..., :1] * right + q[..., 1:] * down


LONGEST = LATER + 2 * CHAIN
STEPS = (torch.arange(SIZE) + 0.5) / SIZE * 2 - 1


def crop(pictures, frame, shift=0):
    """pictures (n, h, w), bytes. Gives (n, 64, 64) from 0 to 1. Outside the picture is black."""
    middle, right, down = frame
    s = STEPS.to(pictures.device)
    at = (middle + shift)[:, None, None] + s[None, None, :, None] * right[:, None, None] + s[None, :, None, None] * down[:, None, None]
    h, w = pictures.shape[-2:]
    # Points count from the edge of the picture, so 0.5 is the middle of the first pixel.
    grid = at / torch.tensor([w / 2, h / 2], device=at.device) - 1
    return F.grid_sample(pictures[:, None].float() / 255, grid, mode='bilinear', padding_mode='zeros', align_corners=False)[:, 0]


class Net(nn.Module):
    def __init__(self, w=10):
        super().__init__()

        def block(a, b, stride=1):
            return nn.Sequential(nn.Conv2d(a, b, 3, stride, 1, bias=False), nn.BatchNorm2d(b), nn.ReLU())

        self.eye = nn.Sequential(nn.Conv2d(1, w, 5, 2, 2, bias=False), nn.BatchNorm2d(w), nn.ReLU(), block(w, w), block(w, 2 * w, 2))
        self.both = nn.Sequential(block(4 * w, 4 * w), block(4 * w, 4 * w), block(4 * w, 6 * w, 2), block(6 * w, 6 * w), block(6 * w, 6 * w, 2), nn.Conv2d(6 * w, 32, 1), nn.ReLU())
        self.last = nn.Sequential(nn.Linear(32 * 16 + 84, 160), nn.ReLU(), nn.Linear(160, 63))
        nn.init.zeros_(self.last[-1].weight)
        nn.init.zeros_(self.last[-1].bias)

    def forward(self, crops, points):
        """crops (n, 2, 64, 64): then and now, from 0 to 1. points (n, 84): the answer in its own square and the guess in the
        newest one. Gives (n, 63): how far each point is from the guess, in half squares, and the log of the doubt about it."""
        crops = (crops - crops.mean((2, 3), keepdim=True)) * 4
        a, b = self.eye(crops[:, :1]), self.eye(crops[:, 1:])
        return self.last(torch.cat([self.both(torch.cat([a, b], 1)).flatten(1), points], 1))


def follow(net, then, answer, now, guess, flip=None):
    """One picture further. then: the crop of the answer, now: the crop around the guess. flip: -1 to see it in a mirror.
    Returns the points and the logs of the doubts in palms."""
    home, frame = into(answer, frame_of(answer)), frame_of(guess)
    q = into(guess, frame)
    crops = torch.stack([then, now], 1)
    way = 1
    if flip is not None:
        crops = torch.where(flip[:, None, None, None] < 0, crops.flip(-1), crops)
        way = torch.stack([flip, torch.ones_like(flip)], -1)[:, None]
    out = net(crops, torch.cat([(home * way).flatten(1), (q * way).flatten(1)], 1))
    return out_of(q + out[:, :42].reshape(-1, 21, 2) * way, frame), out[:, 42:]


class Data:
    def __init__(self, folder, who):
        self.videos = []
        for path in sorted(Path(folder).glob('*.npz')):
            if path.name.startswith('._') or not who('_'.join(path.stem.split('_')[:3])):
                continue
            with np.load(path) as z:
                self.videos.append(dict(name=path.stem, pictures=np.load(path.with_suffix('.npy'), mmap_mode='r'), start=np.flatnonzero(z['start']), gt=z['gt'], mp=z['mp']))
        self.where = []
        for v, video in enumerate(self.videos):
            ends = np.append(video['start'][1:], len(video['gt']))
            good = ~np.isnan(video['gt'][:, :, 0, 0])
            for a, b in zip(video['start'], ends):
                for side in (0, 1):
                    for i in range(a, b - LONGEST):
                        if good[i:i + LONGEST + 1, side].all():
                            self.where.append((v, i, side))
        self.where = np.array(self.where)

    def batch(self, n, rng):
        pick = self.where[rng.integers(len(self.where), size=n)]
        pictures, truth, answer = [], [], []
        for v, i, side in pick:
            video = self.videos[v]
            hop = 1 + int(rng.random() < 0.35)  # two pictures at once is a hand that moves twice as fast
            at = i + np.append(0, rng.integers(LATER + 1) + np.arange(CHAIN + 1) * hop)  # the answer, the first guess, the rest
            pictures.append(video['pictures'][at])
            truth.append(video['gt'][at, side])
            a = video['mp'][i, side]
            # MediaPipe sometimes mixes hands up; then the page has another problem than this one.
            ok = not np.isnan(a[0, 0]) and np.linalg.norm(a - truth[-1][0], axis=1).mean() < 12  # pixels
            answer.append(a if ok and rng.random() < 0.8 else truth[-1][0])
        return (torch.from_numpy(np.stack(x)) for x in (pictures, truth, answer))


def look(pictures, frame, light, move=None):
    """A crop as another camera would see it: other light, noise and, with `move` (pixels), the blur of a moving hand."""
    x = crop(pictures, frame) if move is None else sum(crop(pictures, frame, move * k) for k in (-0.5, -0.25, 0, 0.25, 0.5)) / 5
    gamma, gain, noise = light
    flicker = 0.92 + 0.16 * torch.rand_like(gain)
    return (x ** gamma * gain * flicker + torch.randn_like(x) * noise).clamp(0, 1)


def nudge(p):
    """Points as wrong as a guess gets: all of them a bit off together, and each a bit on its own."""
    n, size = len(p), palm_of(p)[:, None, None]
    r = lambda *s: torch.randn(*s, device=p.device)
    middle = p.mean(1, keepdim=True)
    turn, grow = r(n, 1) * 0.06, 1 + r(n, 1) * 0.05
    d = p - middle
    d = torch.stack([d[..., 0] * turn.cos() - d[..., 1] * turn.sin(), d[..., 0] * turn.sin() + d[..., 1] * turn.cos()], -1) * grow[..., None]
    return middle + d + (r(n, 1, 2) * 0.08 + r(n, 21, 2) * 0.05) * size


def loss_of(p, doubt, truth, pinch=0):
    away = (p - truth).norm(dim=-1) / palm_of(truth)[:, None]
    gap = lambda h: (h[:, 4] - h[:, 8]).norm(dim=-1)
    # The gap between thumb and index finger decides whether you pinch, so it counts on its own.
    wide = ((gap(p) - gap(truth)).abs() / palm_of(truth)).mean() if pinch else 0
    doubt = doubt.clamp(-6, 3)
    return ((away * torch.exp(-doubt) + doubt) * WEIGHT.to(p.device)).mean() + 2 * (away * WEIGHT.to(p.device)).mean() + pinch * wide


def main():
    ask = argparse.ArgumentParser()
    ask.add_argument('data')
    ask.add_argument('--steps', type=int, default=30000)
    ask.add_argument('--minutes', type=float, default=1e9)
    ask.add_argument('--batch', type=int, default=128)
    ask.add_argument('--out', default='fast-hands.pt')
    ask.add_argument('--resume', action='store_true')
    ask.add_argument('--start', help='weights to begin with, for a second round')
    ask.add_argument('--rate', type=float, default=2e-3)
    ask.add_argument('--pinch', type=float, default=0, help='how much the gap between thumb and index finger counts on its own')
    ask.add_argument('--held', nargs='*', default=[], help='people kept out, to choose by')
    a = ask.parse_args()
    dev = 'mps' if torch.backends.mps.is_available() else 'cuda' if torch.cuda.is_available() else 'cpu'
    torch.manual_seed(1)
    data = Data(a.data, lambda who: who not in a.held)
    net = Net().to(dev)
    print(f'{len(data.videos)} videos, {len(data.where)} places, {sum(p.numel() for p in net.parameters())} numbers, {dev}', flush=True)
    opt = torch.optim.AdamW(net.parameters(), a.rate, weight_decay=0.02)
    plan = torch.optim.lr_scheduler.OneCycleLR(opt, a.rate, total_steps=a.steps + 1, pct_start=0.05)
    first = 0
    if a.start:
        net.load_state_dict(torch.load(a.start, map_location=dev)['net'])
    if a.resume and Path(a.out).exists():
        kept = torch.load(a.out, map_location=dev)
        net.load_state_dict(kept['net']); opt.load_state_dict(kept['opt']); plan.load_state_dict(kept['plan']); first = kept['step']

    from concurrent.futures import ThreadPoolExecutor
    pool = ThreadPoolExecutor(4)
    ready = [pool.submit(lambda s: tuple(data.batch(a.batch, np.random.default_rng(s))), first + k) for k in range(6)]
    began, seen = time.time(), []
    for step in range(first, a.steps):
        pictures, truth, answer = ready.pop(0).result()
        ready.append(pool.submit(lambda s: tuple(data.batch(a.batch, np.random.default_rng(s))), step + 6))
        x, truth, answer = pictures.to(dev), truth.to(dev), answer.to(dev)
        n = len(x)
        r = lambda *s: torch.rand(*s, device=dev)
        light = (torch.exp((r(n, 1, 1) - 0.5) * 1.2), 0.6 + 0.8 * r(n, 1, 1), 0.05 * r(n, 1, 1))
        flip = torch.where(r(n) < 0.5, -1.0, 1.0)
        answer = answer + torch.randn_like(answer) * 0.03 * palm_of(answer)[:, None, None]
        then = look(x[:, 0], frame_of(answer), light)
        guess, total = nudge(truth[:, 1]), 0
        for k in range(2, CHAIN + 2):
            move = (truth[:, k] - truth[:, k - 1]).mean(1) * r(n, 1) if torch.rand(()) < 0.3 else None
            p, doubt = follow(net, then, answer, look(x[:, k], frame_of(guess), light, move), guess, flip)
            total = total + loss_of(p, doubt, truth[:, k], a.pinch)
            guess = p.detach()
            # Early on the guesses are bad enough to lose the hand. Then the next picture starts from near the truth.
            lost = ((guess - truth[:, k]).norm(dim=-1).mean(1) / palm_of(truth[:, k]) > 0.6)[:, None, None]
            guess = torch.where(lost, nudge(truth[:, k]), guess)
        opt.zero_grad()
        (total / CHAIN).backward()
        nn.utils.clip_grad_norm_(net.parameters(), 1.0)
        opt.step()
        plan.step()
        if step % 50 == 0:
            seen.append(((p - truth[:, -1]).norm(dim=-1) / palm_of(truth[:, -1])[:, None]).mean().item())
        over = time.time() - began > a.minutes * 60
        if step % 1000 == 999 or over or step == a.steps - 1:
            print(f'step {step + 1}: {np.mean(seen[-20:]):.4f} palms off after {CHAIN} pictures, {(step + 1 - first) / (time.time() - began):.1f} steps per s', flush=True)
            torch.save(dict(net=net.state_dict(), opt=opt.state_dict(), plan=plan.state_dict(), step=step + 1), a.out)
        if over:
            break
    pool.shutdown(cancel_futures=True)


if __name__ == '__main__':
    main()
