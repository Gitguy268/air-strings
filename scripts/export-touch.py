"""Writes models/touch.onnx and checks that it gives the same answers. python scripts/export-touch.py touch.pt [OUT]"""
import importlib.util, sys
from pathlib import Path
import numpy as np, onnxruntime, torch
HERE = Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('train', HERE / 'train-touch.py')
train = importlib.util.module_from_spec(spec)
spec.loader.exec_module(train)

net = train.Net()
net.load_state_dict(torch.load(sys.argv[1], map_location='cpu')['net'])
net = torch.nn.Sequential(net, torch.nn.Flatten(0), torch.nn.Sigmoid()).eval()
out = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE.parent / 'models/touch.onnx'
example = torch.rand(2, 3, 64, 64)
torch.onnx.export(net, example, str(out), input_names=['cuts'], output_names=['touch'], dynamic_axes={k: {0: 'hands'} for k in ('cuts', 'touch')}, opset_version=17, dynamo=False)
session = onnxruntime.InferenceSession(str(out), providers=['CPUExecutionProvider'])
for n in (1, 2):
    got = session.run(None, {'cuts': example[:n].numpy()})[0]
    assert np.abs(got - net(example[:n]).detach().numpy()).max() < 1e-4
print(out, out.stat().st_size, 'bytes, same answers as PyTorch')
