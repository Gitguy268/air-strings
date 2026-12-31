"""Trains the small network that sees whether thumb and index finger touch (models/touch.onnx).

It looks at three cuts of 64 x 64 around those two fingers, from now, about 60 ms ago and about 120 ms ago, and says how
likely it is that they touch. Only pixels: where the points are says little about touching, because the tracker places them
too far apart in a pinch and too close in a fist. Data: made ready by prepare-touch.py. Needs torch and numpy.

  python scripts/train-touch.py WORK OUT.pt --steps 6000 [--without hagrid]   judged on all sources, also on one left out

A label comes from what the data can really tell:
  own video   the tones of record.html (label-touch.js); the second half of every part is not trained on
  hagrid      the OK sign touches, every other sign does not
  ipn         a wide gap does not touch; small gaps there are mostly smeared or resting hands, so they are left out
"""
import argparse, time
from pathlib import Path
import numpy as np
import torch
from torch import nn
import torch.nn.functional as F

CUT, SIZE, SCALE = 96, 64, 40  # pixels of a prepared cut, of what the network sees, and to a palm: 1.6 palms wide
LAGS = (0, 60, 120)
HELD = ('1CM42_3_R', '1CM42_26_R', '1CV12_13_R', '4CM11_16_R', '4CM11_5_L')  # people to choose with


class Net(nn.Module):
    def __init__(self):
        super().__init__()

        def block(a, b, stride=1, size=3):
            return nn.Sequential(nn.Conv2d(a, b, size, stride, size // 2, bias=False), nn.BatchNorm2d(b), nn.ReLU())

        self.eye = nn.Sequential(block(3, 16, 2, 5), block(16, 24), block(24, 32, 2), block(32, 32), block(32, 48, 2), block(48, 48), nn.Conv2d(48, 16, 1), nn.ReLU())
        self.last = nn.Sequential(nn.Dropout(0.3), nn.Linear(16 * 64, 48), nn.ReLU(), nn.Linear(48, 1))

    def forward(self, cuts):
        """cuts (n, 3, 64, 64) from 0 to 1, newest first. Gives (n, 1), before the sigmoid."""
        cuts = (cuts - cuts.mean((1, 2, 3), keepdim=True)) / (cuts.std((1, 2, 3), keepdim=True) + 0.05)
        return self.last(self.eye(cuts).flatten(1))


def labels(source, z):
    """1 touches, 0 does not, -1 unknown."""
    p = z['points']
    d = lambda a, b: np.linalg.norm(p[:, a] - p[:, b], axis=1)
    gap = d(4, 8)
    y = np.full(len(gap), -1)
    if source == 'own':
        y = np.where(z['touch'] >= 0, z['touch'] % 2, -1)
    elif source == 'hagrid':
        ok = np.char.endswith(z['what'].astype(str), '_ok')
        y[ok & (gap < 0.3)] = 1
        # A photo has a second hand that does something else, so a small gap there says nothing. A fist does count.
        y[~ok & ((gap > 0.35) | np.char.endswith(z['what'].astype(str), '_fist'))] = 0
    else:
        y[gap > 0.35] = 0
    return y


class Data:
    """Every cut stays in memory, in order of clip and time, so that the ones just before it are easy to find."""

    def __init__(self, folder):
        cuts, y, clip, when, source, held = [], [], [], [], [], []
        clips = 0
        for path in sorted(Path(folder).glob('*.npz')):
            kind = path.stem.split('-')[0]
            if path.name.startswith('._'):
                continue
            z = np.load(path)
            _, c = np.unique(z['clip'], return_inverse=True)
            order = np.lexsort((z['time'], c))
            label = labels(kind, z)
            late = (z['touch'] >= 2) if kind == 'own' else np.isin(z['who'], HELD)
            cuts.append(np.load(path.with_suffix('.npy'))[order])
            for list_, v in ((y, label[order]), (clip, c[order] + clips), (when, z['time'][order]), (held, late[order]), (source, np.full(len(order), kind))):
                list_.append(v)
            clips += c.max() + 1
        self.cuts = np.concatenate(cuts)
        self.y, self.clip, self.when, self.held, self.source = (np.concatenate(v) for v in (y, clip, when, held, source))
        self.key = self.clip * 1e8 + self.when

    def rows(self, i, lags):
        """The cut of each lag ago: the last one that is at least so old, or the oldest of this clip that is not much older."""
        out = [i]
        for lag in lags:
            j = np.searchsorted(self.key, self.key[i] - lag, 'right') - 1
            ok = (j >= 0) & (self.clip[j] == self.clip[i]) & (self.when[i] - self.when[j] < lag + 80)
            out.append(np.where(ok, j, out[-1]))
        return np.stack(out, 1)


def see(cuts, rng=None, still=None):
    """(n, 3, 96, 96) bytes to (n, 3, 64, 64). With rng as another camera, hand and tracker would show them; `still` marks photos."""
    n, dev = len(cuts), cuts.device
    x = cuts.float() / 255
    s = (torch.arange(SIZE, device=dev) + 0.5) / SIZE * 2 - 1
    grid = torch.stack(torch.meshgrid(s, s, indexing='xy'), -1) * SIZE / CUT
    if rng is None:
        return F.grid_sample(x.flatten(0, 1)[:, None], grid.expand(n * 3, -1, -1, -1), align_corners=False)[:, 0].view(n, 3, SIZE, SIZE)
    r = lambda *shape: torch.rand(shape, device=dev)
    g = lambda *shape: torch.randn(shape, device=dev)
    # One hand is turned, larger and in a mirror the same way in all three; the tracker trembles in each of them anew.
    turn = (g(n, 1) * 0.25 + g(n, 3) * 0.05).flatten()
    size = torch.exp(g(n, 1) * 0.12 + g(n, 3) * 0.03).flatten()
    side = torch.where(r(n, 1) < 0.5, -1.0, 1.0).expand(n, 3).flatten()
    drift = g(n, 1, 2) * 0.10 + g(n, 3, 2) * 0.04  # more than this was tried, and made flicks worse
    drift = drift + still[:, None, None] * g(n, 1, 2) * 0.12 * torch.tensor([0., 1, 2], device=dev)[None, :, None]
    cos, sin = torch.cos(turn) * size, torch.sin(turn) * size
    m = torch.stack([torch.stack([cos * side, -sin * side], -1), torch.stack([sin, cos], -1)], 1)
    at = torch.einsum('nij,hwj->nhwi', m, grid) + drift.reshape(-1, 1, 1, 2) * SCALE / (CUT / 2)
    x = F.grid_sample(x.flatten(0, 1)[:, None], at, align_corners=False)
    # A small hand far away has few pixels, and a moving one is smeared.
    small = 24 + int(r(1) * 40)
    if r(1) < 0.5:
        x = F.interpolate(F.interpolate(x, size=small, mode='area'), size=SIZE, mode='bilinear', align_corners=False)
    x = x[:, 0].view(n, 3, SIZE, SIZE)
    if r(1) < 0.5:
        k = 1 + int(r(1) * 4)
        way = (k, 0) if r(1) < 0.5 else (0, k)
        smear = sum(torch.roll(x, (way[0] * j // 2, way[1] * j // 2), (2, 3)) for j in range(-2, 3)) / 5
        x = torch.where(r(n, 1, 1, 1) < 0.5, smear, x)
    light, gain, noise = torch.exp(g(n, 1, 1, 1) * 0.35), torch.exp(g(n, 1, 1, 1) * 0.25), r(n, 1, 1, 1) ** 2 * 0.06
    return (x ** light * gain + torch.randn_like(x) * noise).clamp(0, 1)


def quality(y, p):
    """The area under the curve, and how many touches are seen where 1% of the rest is taken for one."""
    order = np.argsort(p)
    rank = np.empty(len(p)); rank[order] = np.arange(1, len(p) + 1)
    n1 = y.sum(); n0 = len(y) - n1
    if not n1 or not n0:
        return float('nan'), float('nan')
    return (rank[y == 1].sum() - n1 * (n1 + 1) / 2) / n1 / n0, (p[y == 1] > np.quantile(p[y == 0], 0.99)).mean()


def judge(net, data, dev, most=20000):
    net.eval()
    told = {}
    for kind in np.unique(data.source):
        held = data.held | (kind == 'hagrid') & (np.arange(len(data.y)) % 20 == 0)
        i = np.flatnonzero((data.source == kind) & held & (data.y >= 0))
        i = i[:: max(1, len(i) // most)]
        if not len(i):
            continue
        with torch.no_grad():
            p = torch.cat([net(see(torch.from_numpy(data.cuts[data.rows(k, LAGS[1:])]).to(dev)))[:, 0].cpu() for k in np.array_split(i, len(i) // 512 + 1)]).numpy()
        told[kind] = quality(data.y[i], p)
    net.train()
    return told


def main():
    a = argparse.ArgumentParser()
    a.add_argument('work'); a.add_argument('out')
    a.add_argument('--steps', type=int, default=6000); a.add_argument('--batch', type=int, default=256)
    a.add_argument('--without', nargs='*', default=[]); a.add_argument('--seed', type=int, default=1)
    a = a.parse_args()
    dev = 'mps' if torch.backends.mps.is_available() else 'cuda' if torch.cuda.is_available() else 'cpu'
    torch.manual_seed(a.seed); rng = np.random.default_rng(a.seed)
    data = Data(a.work)
    learn = ~np.isin(data.source, a.without) & ~data.held & (data.y >= 0) & ~((data.source == 'hagrid') & (np.arange(len(data.y)) % 20 == 0))
    # Half of a batch touches. The own videos are few but the only ones with this way of plucking.
    share = {'own': 0.3, 'hagrid': 0.3, 'ipn': 0.35}
    pools = {(k, v): np.flatnonzero(learn & (data.source == k) & (data.y == v)) for k in np.unique(data.source) for v in (0, 1)}
    print({f'{k} {v}': len(p) for (k, v), p in pools.items()}, dev, flush=True)
    pools = {k: p for k, p in pools.items() if len(p)}
    weights = np.array([share[k] for k, _ in pools]); names = list(pools)
    net = Net().to(dev)
    print(sum(p.numel() for p in net.parameters()), 'numbers', flush=True)
    best = torch.optim.AdamW(net.parameters(), lr=2e-3, weight_decay=0.02)
    plan = torch.optim.lr_scheduler.OneCycleLR(best, 2e-3, a.steps, pct_start=0.1)
    began, total = time.time(), 0.0
    for step in range(1, a.steps + 1):
        # As many touches as not, whichever sources there are.
        counts = [round(a.batch * w / sum(u for u, (_, t) in zip(weights, names) if t == v) / 2) for w, (_, v) in zip(weights, names)]
        i = np.concatenate([rng.choice(pools[k], n) for k, n in zip(names, counts)])
        cuts = torch.from_numpy(data.cuts[data.rows(i, [max(15, rng.normal(l, 15)) for l in LAGS[1:]])]).to(dev)
        still = torch.from_numpy((data.source[i] == 'hagrid').astype(np.float32)).to(dev)
        y = torch.from_numpy(data.y[i].astype(np.float32)).to(dev)
        loss = F.binary_cross_entropy_with_logits(net(see(cuts, rng, still))[:, 0], y * 0.94 + 0.03)
        best.zero_grad(); loss.backward(); best.step(); plan.step()
        total += loss.item() if step % 20 == 0 else 0
        if step % 1000 == 0 or step == a.steps:
            print(step, f'{time.time() - began:.0f}s loss {total / 50:.3f}', ' '.join(f'{k} {q[0]:.4f}/{q[1]:.3f}' for k, q in judge(net, data, dev).items()), flush=True)
            total = 0.0
    torch.save({'net': net.state_dict(), 'without': a.without}, a.out)


if __name__ == '__main__':
    main()
