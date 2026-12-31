"""Writes models/beats.onnx from the small network of Beat This! and checks that it gives the same answers.
pip install git+https://github.com/CPJKU/beat_this onnx onnxruntime, then python scripts/export-beats.py"""
from pathlib import Path
import numpy as np, onnxruntime, torch
from beat_this.inference import load_model
from rotary_embedding_torch import RotaryEmbedding

class Beats(torch.nn.Module):
    def __init__(self):
        super().__init__()
        self.net = load_model('small0', 'cpu').eval()

    def forward(self, picture):
        out = self.net(picture)
        return torch.stack([out['beat'], out['downbeat']], -1)

net = Beats().eval()
for part in net.modules():
    if isinstance(part, RotaryEmbedding):
        part.cache_if_possible = False  # what is kept from an earlier length would end up in the file
out = Path(__file__).resolve().parent.parent / 'models/beats.onnx'
picture = torch.rand(1, 1500, 128) * 5
with torch.no_grad():
    torch.onnx.export(net, (picture,), str(out), input_names=['picture'], output_names=['beats'], opset_version=17, dynamo=False)
    right = net(picture).numpy()
got = onnxruntime.InferenceSession(str(out), providers=['CPUExecutionProvider']).run(None, {'picture': picture.numpy()})[0]
assert np.abs(got - right).max() < 1e-3
print(out, out.stat().st_size, 'bytes, same answers as PyTorch')
