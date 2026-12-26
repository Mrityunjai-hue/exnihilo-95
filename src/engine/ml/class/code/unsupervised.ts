/**
 * src/engine/ml/class/code/unsupervised.ts — 26 Complete Self-Contained Runnable Python Scripts
 */

const clusterTpl = (imports: string, body: string, title: string, data = 'X, _ = make_blobs(n_samples=220, centers=3, cluster_std=0.65, random_state=42)') => `import numpy as np
import matplotlib.pyplot as plt
from sklearn.datasets import make_blobs, make_moons
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import silhouette_score
${imports}

# 1. Create & scale an unlabeled 2D dataset
${data}
X = StandardScaler().fit_transform(X)

# 2. Fit clustering algorithm
${body}

# 3. Report discovered clusters, noise count & silhouette score
n_clusters = len(set(labels) - {-1})
n_noise = int(np.sum(labels == -1))
print(f"Clusters found: {n_clusters} | Noise points: {n_noise}")
valid = labels != -1
if n_clusters >= 2 and valid.sum() > n_clusters:
    print(f"Silhouette score: {silhouette_score(X[valid], labels[valid]):.3f}")

# 4. Plot colored clusters
plt.figure(figsize=(6.8, 4.4))
plt.scatter(X[:, 0], X[:, 1], c=labels, cmap="tab10", s=34, alpha=0.88)
plt.title("${title}")
plt.xlabel("Feature 1"); plt.ylabel("Feature 2"); plt.tight_layout(); plt.show()`;

const dimTpl = (imports: string, body: string, title: string) => `import numpy as np
import matplotlib.pyplot as plt
from sklearn.datasets import load_iris
from sklearn.preprocessing import StandardScaler
${imports}

# 1. Load classic 4-feature Iris dataset & standardize columns
data = load_iris()
X = StandardScaler().fit_transform(data.data)
y = data.target

# 2. Reduce 4D -> 2D
${body}
print("Original shape:", X.shape, "-> Projected shape:", Z.shape)

# 3. Plot the 2D embedding colored by true species (for visual check only!)
plt.figure(figsize=(6.8, 4.4))
sc = plt.scatter(Z[:, 0], Z[:, 1], c=y, cmap="viridis", s=36, alpha=0.9)
plt.title("${title}")
plt.xlabel("Component 1"); plt.ylabel("Component 2")
plt.legend(*sc.legend_elements(), title="Species"); plt.tight_layout(); plt.show()`;

export const UNSUPERVISED_PYTHON_CODE: Record<string, string> = {
  uns_kmeans: clusterTpl('from sklearn.cluster import KMeans', 'model = KMeans(n_clusters=3, n_init="auto", random_state=42)\nlabels = model.fit_predict(X)\nprint("Inertia:", round(model.inertia_, 2))', 'K-Means Clustering (K=3)'),
  uns_kmedoids: clusterTpl('from sklearn_extra.cluster import KMedoids', 'model = KMedoids(n_clusters=3, random_state=42)\nlabels = model.fit_predict(X)\nprint("Medoid indices:", model.medoid_indices_)', 'K-Medoids (PAM)'),
  uns_agglomerative: clusterTpl('from sklearn.cluster import AgglomerativeClustering', 'model = AgglomerativeClustering(n_clusters=3, linkage="average")\nlabels = model.fit_predict(X)', 'Agglomerative Hierarchical Clustering'),
  uns_divisive: `import numpy as np
from sklearn.datasets import make_blobs
from sklearn.metrics import silhouette_score

# Top-down DIANA divisive clustering via recursive max-variance axis split
X, _ = make_blobs(n_samples=150, centers=3, cluster_std=0.6, random_state=42)
groups = [np.arange(len(X))]
target_k = 3

while len(groups) < target_k:
    # Pick whichever group has the largest spread (total variance)
    spreads = [X[g].var(axis=0).sum() if len(g) >= 2 else -1 for g in groups]
    idx = int(np.argmax(spreads))
    g = groups.pop(idx)
    axis = int(np.argmax(X[g].var(axis=0)))
    split = np.mean(X[g, axis])
    groups.extend([g[X[g, axis] < split], g[X[g, axis] >= split]])

labels = np.zeros(len(X), dtype=int)
for cid, g in enumerate(groups):
    labels[g] = cid
print("Cluster sizes:", [len(g) for g in groups])
print(f"Silhouette score: {silhouette_score(X, labels):.3f}")`,

  uns_dbscan: clusterTpl('from sklearn.cluster import DBSCAN', 'model = DBSCAN(eps=0.35, min_samples=5)\nlabels = model.fit_predict(X)', 'DBSCAN on Crescent Moons', 'X, _ = make_moons(n_samples=240, noise=0.07, random_state=42)'),
  uns_hdbscan: clusterTpl('from sklearn.cluster import HDBSCAN', 'model = HDBSCAN(min_cluster_size=12)\nlabels = model.fit_predict(X)', 'HDBSCAN Multi-Density Clustering', 'X, _ = make_moons(n_samples=260, noise=0.08, random_state=42)'),
  uns_optics: clusterTpl('from sklearn.cluster import OPTICS', 'model = OPTICS(min_samples=8)\nlabels = model.fit_predict(X)\nprint("First 10 reachability values:", np.round(model.reachability_[model.ordering_[:10]], 3))', 'OPTICS Density Ordering', 'X, _ = make_moons(n_samples=220, noise=0.08, random_state=42)'),
  uns_meanshift: clusterTpl('from sklearn.cluster import MeanShift', 'model = MeanShift(bandwidth=0.85)\nlabels = model.fit_predict(X)\nprint("Modes found:", len(model.cluster_centers_))', 'Mean Shift Mode Finding'),
  uns_gmm: clusterTpl('from sklearn.mixture import GaussianMixture', 'model = GaussianMixture(n_components=3, covariance_type="full", random_state=42)\nlabels = model.fit_predict(X)\nprint("BIC score:", round(model.bic(X), 1))', 'Gaussian Mixture Model (EM)'),
  uns_spectral: clusterTpl('from sklearn.cluster import SpectralClustering', 'model = SpectralClustering(n_clusters=2, affinity="nearest_neighbors", random_state=42)\nlabels = model.fit_predict(X)', 'Spectral Graph Clustering', 'X, _ = make_moons(n_samples=220, noise=0.06, random_state=42)'),

  uns_pca: dimTpl('from sklearn.decomposition import PCA', 'pca = PCA(n_components=2)\nZ = pca.fit_transform(X)\nprint("Explained variance:", np.round(pca.explained_variance_ratio_, 3))', 'PCA (Top 2 Principal Components)'),
  uns_svd: dimTpl('from sklearn.decomposition import TruncatedSVD', 'svd = TruncatedSVD(n_components=2, random_state=42)\nZ = svd.fit_transform(X)\nprint("Singular values:", np.round(svd.singular_values_, 2))', 'Truncated SVD Projection'),
  uns_ica: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.decomposition import FastICA

# 1. Generate 2 independent waveforms: Sine + Square
t = np.linspace(0, 8, 500)
s1 = np.sin(2.5 * t)
s2 = np.sign(np.sin(1.2 * t))
S_true = np.c_[s1, s2]

# 2. Mix them like two microphones in a noisy room
mix = np.array([[0.8, 0.5], [0.4, -0.9]])
X_mixed = S_true @ mix.T

# 3. Unmix with FastICA (zero knowledge of mixing matrix!)
ica = FastICA(n_components=2, random_state=42)
S_rec = ica.fit_transform(X_mixed)
print("Correlation between recovered sources:", round(float(np.corrcoef(S_rec.T)[0, 1]), 4))

fig, ax = plt.subplots(2, 1, figsize=(7, 4.5), sharex=True)
ax[0].plot(t, X_mixed); ax[0].set_title("Observed Mixed Microphones")
ax[1].plot(t, S_rec); ax[1].set_title("Recovered Independent Sources (ICA)")
plt.tight_layout(); plt.show()`,

  uns_fa: dimTpl('from sklearn.decomposition import FactorAnalysis', 'fa = FactorAnalysis(n_components=2, random_state=42)\nZ = fa.fit_transform(X)\nprint("Noise variances:", np.round(fa.noise_variance_, 3))', 'Factor Analysis (Latent Factors)'),
  uns_nmf: `import numpy as np
from sklearn.datasets import load_iris
from sklearn.decomposition import NMF

# NMF requires strictly non-negative inputs (>= 0)
X = load_iris().data
model = NMF(n_components=2, init="nndsvda", max_iter=500, random_state=42)
W = model.fit_transform(X)
H = model.components_
print("W shape (samples x parts):", W.shape)
print("H basis parts:\\n", np.round(H, 2))
print("Reconstruction error:", round(model.reconstruction_err_, 3))`,

  uns_kpca: dimTpl('from sklearn.decomposition import KernelPCA', 'kpca = KernelPCA(n_components=2, kernel="rbf", gamma=0.5)\nZ = kpca.fit_transform(X)', 'Kernel PCA (RBF Manifold)'),
  uns_tsne: dimTpl('from sklearn.manifold import TSNE', 'tsne = TSNE(n_components=2, perplexity=25, random_state=42)\nZ = tsne.fit_transform(X)', 't-SNE Local Neighborhood Map'),
  uns_umap: dimTpl('import umap', 'reducer = umap.UMAP(n_neighbors=15, min_dist=0.1, random_state=42)\nZ = reducer.fit_transform(X)', 'UMAP Topology-Preserving Map'),
  uns_isomap: dimTpl('from sklearn.manifold import Isomap', 'iso = Isomap(n_neighbors=10, n_components=2)\nZ = iso.fit_transform(X)', 'Isomap Geodesic Unrolling'),
  uns_lle: dimTpl('from sklearn.manifold import LocallyLinearEmbedding', 'lle = LocallyLinearEmbedding(n_neighbors=12, n_components=2, random_state=42)\nZ = lle.fit_transform(X)', 'Locally Linear Embedding (LLE)'),

  uns_apriori: `import pandas as pd
from mlxtend.preprocessing import TransactionEncoder
from mlxtend.frequent_patterns import apriori, association_rules

baskets = [
    ["Bread", "Milk", "Butter"], ["Bread", "Milk", "Eggs"],
    ["Milk", "Diapers", "Beer"], ["Bread", "Milk", "Diapers", "Beer"],
    ["Bread", "Butter", "Jam"],  ["Milk", "Diapers", "Butter"],
    ["Bread", "Eggs", "Coffee"], ["Bread", "Milk", "Coffee"],
    ["Diapers", "Beer", "Chips"],["Bread", "Milk", "Butter", "Eggs"],
]
te = TransactionEncoder()
df = pd.DataFrame(te.fit_transform(baskets), columns=te.columns_)
freq = apriori(df, min_support=0.3, use_colnames=True)
rules = association_rules(freq, metric="confidence", min_threshold=0.6)
print(rules[["antecedents", "consequents", "support", "confidence", "lift"]].sort_values("lift", ascending=False).head(8))`,

  uns_fpgrowth: `import pandas as pd
from mlxtend.preprocessing import TransactionEncoder
from mlxtend.frequent_patterns import fpgrowth, association_rules

baskets = [
    ["Bread", "Milk", "Butter"], ["Bread", "Milk", "Eggs"],
    ["Milk", "Diapers", "Beer"], ["Bread", "Milk", "Diapers", "Beer"],
    ["Bread", "Butter", "Jam"],  ["Milk", "Diapers", "Butter"],
    ["Bread", "Eggs", "Coffee"], ["Bread", "Milk", "Coffee"],
    ["Diapers", "Beer", "Chips"],["Bread", "Milk", "Butter", "Eggs"],
]
te = TransactionEncoder()
df = pd.DataFrame(te.fit_transform(baskets), columns=te.columns_)
# FP-Growth skips slow candidate generation using a compact prefix tree
freq = fpgrowth(df, min_support=0.3, use_colnames=True)
rules = association_rules(freq, metric="lift", min_threshold=1.0)
print(rules[["antecedents", "consequents", "support", "confidence", "lift"]].sort_values("lift", ascending=False).head(8))`,

  uns_eclat: `from itertools import combinations

baskets = [
    ["Bread", "Milk", "Butter"], ["Bread", "Milk", "Eggs"],
    ["Milk", "Diapers", "Beer"], ["Bread", "Milk", "Diapers", "Beer"],
    ["Bread", "Butter", "Jam"],  ["Milk", "Diapers", "Butter"],
    ["Bread", "Eggs", "Coffee"], ["Bread", "Milk", "Coffee"],
    ["Diapers", "Beer", "Chips"],["Bread", "Milk", "Butter", "Eggs"],
]
N = len(baskets)
min_sup = 0.3

# Build vertical TID-sets (which basket IDs contain each item)
tids = {}
for i, b in enumerate(baskets):
    for item in b:
        tids.setdefault(item, set()).add(i)

freq_items = sorted([it for it, s in tids.items() if len(s)/N >= min_sup])
print("Frequent 1-items:", freq_items)

# Fast set intersection finds pair support in O(|TID|)
for i in range(len(freq_items)):
    for j in range(i + 1, len(freq_items)):
        a, b = freq_items[i], freq_items[j]
        sup = len(tids[a] & tids[b]) / N
        if sup >= min_sup:
            print(f"({a}, {b}) -> support = {sup:.0%}")`,

  uns_iforest: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.ensemble import IsolationForest

rng = np.random.default_rng(42)
X_normal = rng.normal(0, 0.5, size=(180, 2))
X_outliers = rng.uniform(-2.8, 2.8, size=(18, 2))
X = np.vstack([X_normal, X_outliers])

iso = IsolationForest(contamination=0.09, random_state=42)
flags = iso.fit_predict(X)  # -1 = anomaly, +1 = normal
print(f"Flagged anomalies: {int((flags == -1).sum())} / {len(X)}")

plt.scatter(X[:, 0], X[:, 1], c=(flags == -1), cmap="coolwarm", s=32)
plt.title("Isolation Forest (red = short random-cut anomalies)")
plt.tight_layout(); plt.show()`,

  uns_ocsvm: `import numpy as np
import matplotlib.pyplot as plt
from sklearn.svm import OneClassSVM

rng = np.random.default_rng(42)
X_train = rng.normal(0, 0.5, size=(180, 2))  # healthy data ONLY
X_test = np.vstack([rng.normal(0, 0.5, size=(40, 2)), rng.uniform(-2.5, 2.5, size=(10, 2))])

oc = OneClassSVM(kernel="rbf", nu=0.08, gamma="scale").fit(X_train)
flags = oc.predict(X_test)  # -1 = novelty/anomaly
print(f"Detected novelties on unseen test: {int((flags == -1).sum())} / {len(X_test)}")

plt.scatter(X_test[:, 0], X_test[:, 1], c=(flags == -1), cmap="coolwarm", s=34)
plt.title("One-Class SVM (trained on healthy points only)")
plt.tight_layout(); plt.show()`,

  uns_lof: `import numpy as np
from sklearn.neighbors import LocalOutlierFactor

rng = np.random.default_rng(42)
dense = rng.normal(-2, 0.25, size=(100, 2))
sparse = rng.normal(2, 0.9, size=(80, 2))
outliers = np.array([[-0.6, 0.2], [4.5, -2.5]])
X = np.vstack([dense, sparse, outliers])

lof = LocalOutlierFactor(n_neighbors=12, contamination=0.04)
flags = lof.fit_predict(X)
print("Outlier scores (last 2 injected):", np.round(-lof.negative_outlier_factor_[-2:], 2))
print(f"Total flagged: {int((flags == -1).sum())}")`,
};
