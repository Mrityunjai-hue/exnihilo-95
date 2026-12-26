/**
 * src/engine/ml/class/code/semiSelf.ts — 8 Complete Self-Contained Runnable Python Scripts
 */

export const SEMI_SELF_PYTHON_CODE: Record<string, string> = {
  semi_self_training: `import numpy as np
from sklearn.datasets import make_moons
from sklearn.semi_supervised import SelfTrainingClassifier
from sklearn.svm import SVC
from sklearn.metrics import accuracy_score

X, y_true = make_moons(n_samples=200, noise=0.14, random_state=42)
rng = np.random.default_rng(42)
# Hide 90% of labels (-1 means unlabeled)
y_masked = y_true.copy()
y_masked[rng.random(len(y_true)) < 0.90] = -1
print(f"Labeled seeds: {int((y_masked != -1).sum())} | Unlabeled: {int((y_masked == -1).sum())}")

clf = SelfTrainingClassifier(SVC(probability=True, gamma=2.0), threshold=0.78)
clf.fit(X, y_masked)
print(f"Accuracy on ALL 200 points: {accuracy_score(y_true, clf.predict(X)):.3f}")`,

  semi_co_training: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score

X, y = make_classification(n_samples=240, n_features=6, n_informative=4, random_state=42)
view_a, view_b = X[:, :3], X[:, 3:]
labeled = np.zeros(len(y), dtype=bool); labeled[:24] = True  # only 10% labeled

for r in range(4):
    clf_a = LogisticRegression().fit(view_a[labeled], y[labeled])
    clf_b = LogisticRegression().fit(view_b[labeled], y[labeled])
    unlab = np.where(~labeled)[0]
    if len(unlab) == 0: break
    pa = clf_a.predict_proba(view_a[unlab]).max(axis=1)
    pb = clf_b.predict_proba(view_b[unlab]).max(axis=1)
    pick_a = unlab[pa > 0.88]
    pick_b = unlab[pb > 0.88]
    for i in pick_a: y[i] = clf_a.predict(view_a[i:i+1])[0]; labeled[i] = True
    for i in pick_b: y[i] = clf_b.predict(view_b[i:i+1])[0]; labeled[i] = True
    print(f"Round {r+1}: labeled pool grew to {int(labeled.sum())}/{len(y)}")`,

  semi_label_prop: `import numpy as np
from sklearn.datasets import make_moons
from sklearn.semi_supervised import LabelPropagation
from sklearn.metrics import accuracy_score

X, y_true = make_moons(n_samples=220, noise=0.08, random_state=42)
y_masked = np.full(len(y_true), -1)
# Provide only 6 known seeds (3 per moon)
y_masked[[0, 20, 40, 1, 21, 41]] = y_true[[0, 20, 40, 1, 21, 41]]

lp = LabelPropagation(kernel="rbf", gamma=12.0)
lp.fit(X, y_masked)
print(f"Seeded labels: 6 -> Accuracy across ALL 220 points: {accuracy_score(y_true, lp.transduction_):.3f}")`,

  self_simclr: `import torch
import torch.nn as nn
import torch.nn.functional as F

# Minimal runnable SimCLR InfoNCE contrastive loss demo
torch.manual_seed(42)
encoder = nn.Sequential(nn.Linear(16, 32), nn.ReLU(), nn.Linear(32, 8))
opt = torch.optim.Adam(encoder.parameters(), lr=1e-2)

def info_nce_loss(z1, z2, temp=0.25):
    z1, z2 = F.normalize(z1, dim=1), F.normalize(z2, dim=1)
    logits = (z1 @ z2.T) / temp
    targets = torch.arange(len(z1))
    return F.cross_entropy(logits, targets)

base = torch.randn(32, 16)
for step in range(1, 51):
    v1 = base + 0.15 * torch.randn_like(base)  # augmented view 1
    v2 = base + 0.15 * torch.randn_like(base)  # augmented view 2
    loss = info_nce_loss(encoder(v1), encoder(v2))
    opt.zero_grad(); loss.backward(); opt.step()
    if step in (1, 10, 25, 50):
        print(f"Step {step:2d} | InfoNCE loss: {loss.item():.4f}")`,

  self_moco: `import copy
import torch
import torch.nn as nn
import torch.nn.functional as F

torch.manual_seed(42)
q_enc = nn.Sequential(nn.Linear(16, 32), nn.ReLU(), nn.Linear(32, 8))
k_enc = copy.deepcopy(q_enc)  # momentum key encoder
opt = torch.optim.Adam(q_enc.parameters(), lr=1e-2)
queue = F.normalize(torch.randn(64, 8), dim=1)

@torch.no_grad()
def momentum_update(m=0.95):
    for pq, pk in zip(q_enc.parameters(), k_enc.parameters()):
        pk.data = m * pk.data + (1 - m) * pq.data

base = torch.randn(16, 16)
for step in range(1, 31):
    q = F.normalize(q_enc(base + 0.1 * torch.randn_like(base)), dim=1)
    with torch.no_grad():
        k = F.normalize(k_enc(base + 0.1 * torch.randn_like(base)), dim=1)
    l_pos = (q * k).sum(dim=1, keepdim=True)
    l_neg = q @ queue.T
    logits = torch.cat([l_pos, l_neg], dim=1) / 0.2
    loss = F.cross_entropy(logits, torch.zeros(len(q), dtype=torch.long))
    opt.zero_grad(); loss.backward(); opt.step()
    momentum_update()
    if step in (1, 10, 30):
        print(f"Step {step:2d} | MoCo loss: {loss.item():.4f}")`,

  self_bert_mlm: `import torch
import torch.nn.functional as F

# Bidirectional self-attention on a sentence with [MASK] (zero downloads!)
torch.manual_seed(0)
tokens = ["The", "local", "[MASK]", "model", "learns", "fast"]
d = 8
X = torch.randn(len(tokens), d)
Wq, Wk, Wv = [torch.randn(d, d) * 0.4 for _ in range(3)]

Q, K, V = X @ Wq, X @ Wk, X @ Wv
# No mask -> every token reads BOTH left and right context!
attn = F.softmax((Q @ K.T) / (d ** 0.5), dim=-1)
out = attn @ V
print("Row sum check:", attn.sum(dim=-1).round(decimals=2).tolist())
print("[MASK] attention weights over sentence:", attn[2].round(decimals=2).tolist())`,

  self_gpt_causal: `import torch
import torch.nn.functional as F

# Causal self-attention blocking ALL future tokens (GPT core!)
torch.manual_seed(0)
tokens = ["The", "local", "SQL", "model", "learns", "fast"]
T, d = len(tokens), 8
X = torch.randn(T, d)
Q, K, V = X, X, X

scores = (Q @ K.T) / (d ** 0.5)
# Upper-triangular mask sets future positions j > i to -inf
causal_mask = torch.triu(torch.ones(T, T), diagonal=1).bool()
scores = scores.masked_fill(causal_mask, float("-inf"))
attn = F.softmax(scores, dim=-1)
print("Causal attention matrix (notice upper-right is strictly 0.00!):")
print(attn.round(decimals=2))`,

  self_mae: `import numpy as np

# Masked Autoencoder (MAE): hide 65% of patches, rebuild from visible neighbors
rng = np.random.default_rng(7)
img = np.zeros((12, 12))
img[2:10, 3:9] = 1.0  # bright rectangle
img[4:8, 5:7] = 0.0   # hollow center

mask = rng.random((12, 12)) < 0.65
masked_img = np.where(mask, np.nan, img)

# Simple iterative neighbor decoder illustrating masked reconstruction
recon = np.where(mask, 0.0, img)
for it in range(1, 6):
    nxt = recon.copy()
    for r in range(1, 11):
        for c in range(1, 11):
            if mask[r, c]:
                nxt[r, c] = recon[r-1:r+2, c-1:c+2].mean()
    recon = nxt
    mse = ((img[mask] - recon[mask]) ** 2).mean()
    print(f"Decoder pass {it} | Hidden-patch MSE: {mse:.4f}")`,
};
