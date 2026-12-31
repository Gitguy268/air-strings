"""Writes models/fast-hands.onnx and checks that it gives the same answers. python scripts/export-fast.py fast-hands.pt"""
import importlib.util, sys
from pathlib import Path
import numpy as np, onnxruntime, torch
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('train', HERE / 'train-fast.py')
train = importlib.util.module_from_spec(spec)
spec.loader.exec_module(train)

net = train.Net()
net.load_state_dict(torch.load(sys.argv[1], map_location='cpu')['net'])
net.eval()
out = HERE.parent / 'models/fast-hands.onnx'
out.parent.mkdir(exist_ok=True)
example = (torch.rand(2, 2, 64, 64), torch.rand(2, 84) * 2 - 1)
torch.onnx.export(net, example, str(out), input_names=['crops', 'points'], output_names=['moves'], dynamic_axes={k: {0: 'hands'} for k in ('crops', 'points', 'moves')}, opset_version=17, dynamo=False)
session = onnxruntime.InferenceSession(str(out), providers=['CPUExecutionProvider'])
for n in (1, 2):
    got = session.run(None, {'crops': example[0][:n].numpy(), 'points': example[1][:n].numpy()})[0]
    assert np.abs(got - net(example[0][:n], example[1][:n]).detach().numpy()).max() < 1e-4
print(out, out.stat().st_size, 'bytes, same answers as PyTorch')
