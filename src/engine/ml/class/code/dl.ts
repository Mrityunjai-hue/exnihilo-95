/**
 * src/engine/ml/class/code/dl.ts — 20 Complete Self-Contained Runnable Python Scripts (PyTorch)
 */

const cnnTpl = (name: string, extra = '') => `import torch
import torch.nn as nn
import torch.nn.functional as F

# Runnable ${name} micro-demo on a batch of 16 grayscale images
torch.manual_seed(42)
X = torch.randn(16, 1, 16, 16)
y = (X[:, 0, :8, :].mean(dim=(1, 2)) > 0).long()

${extra}
opt = torch.optim.Adam(model.parameters(), lr=1e-2)
for epoch in range(1, 21):
    logits = model(X)
    loss = F.cross_entropy(logits, y)
    opt.zero_grad(); loss.backward(); opt.step()
    if epoch in (1, 5, 10, 20):
        acc = (logits.argmax(1) == y).float().mean().item()
        print(f"${name} epoch {epoch:2d} | loss={loss.item():.4f} | acc={acc:.2%}")`;

export const DL_PYTHON_CODE: Record<string, string> = {
  dl_mlp: `import torch
import torch.nn as nn
import matplotlib.pyplot as plt
from sklearn.datasets import make_moons

# 1. Real 2D non-linear moons dataset
X_np, y_np = make_moons(n_samples=240, noise=0.18, random_state=42)
X = torch.tensor(X_np, dtype=torch.float32)
y = torch.tensor(y_np, dtype=torch.float32).unsqueeze(1)

# 2. Build a 2-layer tanh MLP in PyTorch
net = nn.Sequential(
    nn.Linear(2, 12), nn.Tanh(),
    nn.Linear(12, 8), nn.Tanh(),
    nn.Linear(8, 1), nn.Sigmoid(),
)
opt = torch.optim.Adam(net.parameters(), lr=0.05)
criterion = nn.BCELoss()

# 3. Train & watch real BCE loss fall
losses = []
for epoch in range(1, 161):
    preds = net(X)
    loss = criterion(preds, y)
    opt.zero_grad(); loss.backward(); opt.step()
    losses.append(loss.item())
    if epoch in (1, 40, 80, 160):
        acc = ((preds >= 0.5).float() == y).float().mean().item()
        print(f"Epoch {epoch:3d} | BCE Loss: {loss.item():.4f} | Acc: {acc:.2%}")

plt.plot(losses); plt.title("MLP Training Loss Curve")
plt.xlabel("Epoch"); plt.ylabel("BCE Loss"); plt.tight_layout(); plt.show()`,

  dl_lenet: cnnTpl('LeNet-5', 'model = nn.Sequential(nn.Conv2d(1, 6, 3, padding=1), nn.ReLU(), nn.AvgPool2d(2), nn.Conv2d(6, 12, 3, padding=1), nn.ReLU(), nn.Flatten(), nn.Linear(12*8*8, 2))'),
  dl_alexnet: cnnTpl('AlexNet (Micro)', 'model = nn.Sequential(nn.Conv2d(1, 8, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2), nn.Dropout(0.2), nn.Flatten(), nn.Linear(8*8*8, 2))'),
  dl_vgg: cnnTpl('VGG (Stacked 3x3)', 'model = nn.Sequential(nn.Conv2d(1, 8, 3, padding=1), nn.ReLU(), nn.Conv2d(8, 8, 3, padding=1), nn.ReLU(), nn.MaxPool2d(2), nn.Flatten(), nn.Linear(8*8*8, 2))'),
  dl_resnet: `import torch
import torch.nn as nn
import torch.nn.functional as F

class ResBlock(nn.Module):
    def __init__(self, ch):
        super().__init__()
        self.c1 = nn.Conv2d(ch, ch, 3, padding=1)
        self.c2 = nn.Conv2d(ch, ch, 3, padding=1)
    def forward(self, x):
        # Express skip highway keeps gradient strong!
        return F.relu(x + self.c2(F.relu(self.c1(x))))

model = nn.Sequential(nn.Conv2d(1, 8, 3, padding=1), ResBlock(8), ResBlock(8), nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(8, 2))
x = torch.randn(16, 1, 16, 16)
y = torch.randint(0, 2, (16,))
loss = F.cross_entropy(model(x), y)
loss.backward()
print("First-layer gradient norm WITH skip highway:", round(model[0].weight.grad.norm().item(), 4))`,

  dl_efficientnet: cnnTpl('EfficientNet (Depthwise)', 'model = nn.Sequential(nn.Conv2d(1, 8, 3, padding=1), nn.Conv2d(8, 8, 3, padding=1, groups=8), nn.Conv2d(8, 12, 1), nn.ReLU(), nn.AdaptiveAvgPool2d(1), nn.Flatten(), nn.Linear(12, 2))'),

  dl_rnn: `import torch
import torch.nn as nn

# Compare early-timestep gradient strength inside a vanilla RNN
torch.manual_seed(0)
x = torch.randn(1, 16, 4, requires_grad=True)
rnn = nn.RNN(input_size=4, hidden_size=8, batch_first=True)
out, _ = rnn(x)
out[0, -1].sum().backward()
grads = x.grad[0].abs().mean(dim=1)
print("Vanilla RNN gradient (t=0 early vs t=15 latest):", round(grads[0].item(), 5), "vs", round(grads[-1].item(), 5))`,

  dl_lstm: `import torch
import torch.nn as nn

# LSTM cell-state conveyor belt keeps early gradients alive!
torch.manual_seed(0)
x = torch.randn(1, 16, 4, requires_grad=True)
lstm = nn.LSTM(input_size=4, hidden_size=8, batch_first=True)
out, _ = lstm(x)
out[0, -1].sum().backward()
grads = x.grad[0].abs().mean(dim=1)
print("LSTM gradient (t=0 early vs t=15 latest):", round(grads[0].item(), 5), "vs", round(grads[-1].item(), 5))`,

  dl_gru: `import torch
import torch.nn as nn

torch.manual_seed(0)
x = torch.randn(1, 16, 4, requires_grad=True)
gru = nn.GRU(input_size=4, hidden_size=8, batch_first=True)
out, h_last = gru(x)
out[0, -1].sum().backward()
grads = x.grad[0].abs().mean(dim=1)
ratio = grads[0].item() / max(grads[-1].item(), 1e-8)
print("GRU final hidden shape:", tuple(h_last.shape))
print("GRU gradient (t=0 early vs t=15 latest):", round(grads[0].item(), 5), "vs", round(grads[-1].item(), 5))
print("Memory retention ratio (t0 / t15):", round(ratio, 3))`,

  dl_transformer: `import math
import torch
import torch.nn.functional as F

torch.manual_seed(42)
tokens = ["The", "local", "SQL", "model", "learns", "fast"]
T, d_k = len(tokens), 16
X = torch.randn(T, d_k)
Wq, Wk, Wv = [torch.randn(d_k, d_k) * 0.25 for _ in range(3)]

# Core scaled dot-product self-attention
Q, K, V = X @ Wq, X @ Wk, X @ Wv
scores = (Q @ K.T) / math.sqrt(d_k)
attn = F.softmax(scores, dim=-1)
out = attn @ V

print("Output shape:", tuple(out.shape))
for tok, row in zip(tokens, attn):
    top = int(row.argmax())
    print(f"{tok:7s} focuses strongest on '{tokens[top]}' ({row[top]:.2f})")`,

  dl_bert: `import torch
import torch.nn as nn

# Bidirectional Transformer Encoder (BERT-style core with MLM head)
torch.manual_seed(42)
vocab_size, d_model = 500, 32
embed = nn.Embedding(vocab_size, d_model)
encoder_layer = nn.TransformerEncoderLayer(d_model=d_model, nhead=4, batch_first=True)
bert_block = nn.TransformerEncoder(encoder_layer, num_layers=2)
mlm_head = nn.Linear(d_model, vocab_size)

input_ids = torch.randint(0, vocab_size, (2, 10))
h = bert_block(embed(input_ids))
logits = mlm_head(h)
print("Contextual embeddings shape:", tuple(h.shape))
print("MLM token logits shape     :", tuple(logits.shape))`,

  dl_gpt: `import torch
import torch.nn as nn

# Causal Transformer Decoder (GPT-style triangular mask)
T, D = 8, 32
layer = nn.TransformerEncoderLayer(d_model=D, nhead=4, batch_first=True)
gpt_block = nn.TransformerEncoder(layer, num_layers=2)
mask = torch.triu(torch.ones(T, T), diagonal=1).bool()
x = torch.randn(2, T, D)
out = gpt_block(x, mask=mask)
print("Causal GPT hidden states shape:", tuple(out.shape))`,

  dl_vit: `import torch
import torch.nn as nn

# Slice 16x16 image into 4x4 patches + [CLS] token -> Transformer!
B, P, D = 4, 16, 24
patch_embed = nn.Conv2d(1, D, kernel_size=4, stride=4)  # 4x4 grid = 16 patches
cls_tok = nn.Parameter(torch.randn(1, 1, D))
enc = nn.TransformerEncoder(nn.TransformerEncoderLayer(D, 4, batch_first=True), 2)

imgs = torch.randn(B, 1, 16, 16)
patches = patch_embed(imgs).flatten(2).transpose(1, 2)
seq = torch.cat([cls_tok.expand(B, -1, -1), patches], dim=1)
out = enc(seq)
print("ViT sequence shape (1 CLS + 16 patches):", tuple(out.shape))`,

  dl_autoencoder: `import torch
import torch.nn as nn
import torch.nn.functional as F

torch.manual_seed(42)
X = torch.randn(64, 16)
enc = nn.Sequential(nn.Linear(16, 8), nn.ReLU(), nn.Linear(8, 2))
dec = nn.Sequential(nn.Linear(2, 8), nn.ReLU(), nn.Linear(8, 16))
opt = torch.optim.Adam(list(enc.parameters()) + list(dec.parameters()), lr=1e-2)

for ep in range(1, 101):
    loss = F.mse_loss(dec(enc(X)), X)
    opt.zero_grad(); loss.backward(); opt.step()
    if ep in (1, 50, 100):
        print(f"AE epoch {ep:3d} | Recon MSE: {loss.item():.4f}")`,

  dl_vae: `import torch
import torch.nn as nn
import torch.nn.functional as F

torch.manual_seed(42)
X = torch.randn(64, 16)
fc_h = nn.Linear(16, 8)
fc_mu, fc_lv = nn.Linear(8, 2), nn.Linear(8, 2)
dec = nn.Sequential(nn.Linear(2, 8), nn.ReLU(), nn.Linear(8, 16))
opt = torch.optim.Adam(list(fc_h.parameters()) + list(fc_mu.parameters()) + list(fc_lv.parameters()) + list(dec.parameters()), lr=1e-2)

for ep in range(1, 81):
    h = F.relu(fc_h(X))
    mu, lv = fc_mu(h), fc_lv(h)
    z = mu + torch.randn_like(mu) * torch.exp(0.5 * lv)  # reparameterization trick
    recon = F.mse_loss(dec(z), X)
    kl = -0.5 * torch.mean(1 + lv - mu.pow(2) - lv.exp())
    loss = recon + 0.1 * kl
    opt.zero_grad(); loss.backward(); opt.step()
    if ep in (1, 40, 80):
        print(f"VAE epoch {ep:2d} | Recon={recon.item():.3f} | KL={kl.item():.3f}")`,

  dl_gan: `import torch
import torch.nn as nn

# Live 2D GAN: Generator learns to turn noise into a circle of radius 1!
torch.manual_seed(42)
G = nn.Sequential(nn.Linear(2, 16), nn.ReLU(), nn.Linear(16, 2))
D = nn.Sequential(nn.Linear(2, 16), nn.ReLU(), nn.Linear(16, 1), nn.Sigmoid())
opt_g = torch.optim.Adam(G.parameters(), lr=1e-2)
opt_d = torch.optim.Adam(D.parameters(), lr=1e-2)
bce = nn.BCELoss()

for step in range(1, 201):
    angles = torch.rand(64) * 6.283
    real = torch.stack([torch.cos(angles), torch.sin(angles)], dim=1)
    fake = G(torch.randn(64, 2))
    d_loss = bce(D(real), torch.ones(64, 1)) + bce(D(fake.detach()), torch.zeros(64, 1))
    opt_d.zero_grad(); d_loss.backward(); opt_d.step()
    g_loss = bce(D(fake), torch.ones(64, 1))
    opt_g.zero_grad(); g_loss.backward(); opt_g.step()
    if step in (1, 100, 200):
        print(f"Step {step:3d} | D(loss)={d_loss.item():.3f} | G(loss)={g_loss.item():.3f} | avg radius={fake.norm(dim=1).mean().item():.2f}")`,

  dl_diffusion: `import torch
import torch.nn as nn
import torch.nn.functional as F

# Tiny 1D DDPM forward noise + reverse denoiser training
torch.manual_seed(42)
betas = torch.linspace(1e-3, 0.08, 30)
alpha_bar = torch.cumprod(1 - betas, dim=0)
net = nn.Sequential(nn.Linear(3, 32), nn.SiLU(), nn.Linear(32, 2))
opt = torch.optim.Adam(net.parameters(), lr=1e-2)

for step in range(1, 121):
    a = torch.rand(64) * 6.283
    x0 = torch.stack([torch.cos(a), torch.sin(a)], dim=1)
    t = torch.randint(0, 30, (64,))
    eps = torch.randn_like(x0)
    ab = alpha_bar[t].unsqueeze(1)
    xt = ab.sqrt() * x0 + (1 - ab).sqrt() * eps
    pred_eps = net(torch.cat([xt, (t/30).unsqueeze(1)], dim=1))
    loss = F.mse_loss(pred_eps, eps)
    opt.zero_grad(); loss.backward(); opt.step()
    if step in (1, 60, 120):
        print(f"Step {step:3d} | Noise-prediction MSE: {loss.item():.4f}")`,

  dl_gnn: `import numpy as np

# 3-hop Message Passing on a 7-node social graph (seeds A=+1, F=-1)
adj = np.array([
    [0,1,1,0,0,0,0], [1,0,1,0,0,0,1], [1,1,0,0,0,0,1],
    [0,0,0,0,1,1,1], [0,0,0,1,0,1,1], [0,0,0,1,1,0,0],
    [0,1,1,1,1,0,0],
], dtype=float)
h = np.array([1.0, 0, 0, 0, 0, -1.0, 0])
for hop in range(1, 4):
    h = np.tanh((h + adj @ h) / (1 + adj.sum(axis=1)) * 1.4)
    print(f"Hop {hop} node scores:", np.round(h, 2).tolist())`,

  dl_gcn: `import numpy as np

# Degree-normalized GCN layer: D^(-1/2) A_hat D^(-1/2) H
A = np.array([[0,1,1,0],[1,0,1,1],[1,1,0,0],[0,1,0,0]], dtype=float)
A_hat = A + np.eye(4)
deg = A_hat.sum(axis=1)
d_inv_sqrt = np.diag(1.0 / np.sqrt(deg))
norm_adj = d_inv_sqrt @ A_hat @ d_inv_sqrt
H = np.array([[1.0, 0.0], [0.2, 0.2], [0.0, 0.0], [0.0, 1.0]])
W = np.array([[0.8, 0.2], [0.1, 0.9]])
H_next = np.maximum(0, norm_adj @ H @ W)  # ReLU
print("Degrees (with self-loops):", deg.tolist())
print("GCN updated node embeddings:\\n", np.round(H_next, 3))`,

  dl_gat: `import numpy as np

# Dynamic edge attention (GAT): matching neighbors get thicker attention weights!
feats = np.array([1.0, 0.8, -0.9, 0.95])
edges = [(0, 1), (0, 2), (0, 3)]
weights = []
for i, j in edges:
    compat = feats[i] * feats[j]
    alpha = 1.0 / (1.0 + np.exp(-2.5 * compat))
    weights.append(alpha)
    print(f"Edge {i} -> {j} | compat={compat:+.2f} | learned attention α={alpha:.3f}")
norm = np.array(weights) / sum(weights)
agg = sum(w * feats[j] for w, (_, j) in zip(norm, edges))
print("Normalized softmax attention:", np.round(norm, 3))
print(f"Node 0 updated representation: {agg:+.3f}")`,
};
