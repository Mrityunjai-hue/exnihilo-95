/**
 * src/engine/ml/class/docs/unsupervised.ts — Beginner-First Docs for All 26 Unsupervised Algorithms
 *
 * Clustering (10), Dimensionality Reduction (10), Association Rules (3), Anomaly Detection (3).
 */

import type { MlAlgoDoc } from './types';

export const UNSUPERVISED_DOCS: Record<string, MlAlgoDoc> = {
  // ── CLUSTERING (10) ───────────────────────────────────────────────────────
  uns_kmeans: {
    needsLabels: 'No',
    plainSummary: 'K-Means groups unlabeled dots into K neat neighborhoods by placing K center pins (centroids), assigning every dot to its closest pin, and sliding each pin to the middle of its assigned dots until nobody switches teams.',
    analogy: 'Picking 3 spots on a city map for pizza delivery hubs, assigning every house to its nearest hub, then moving each hub to the center of its assigned houses.',
    storySteps: [
      'Drop K starting centroid pins randomly among the dots.',
      'Color every dot by whichever centroid pin sits closest.',
      'Move each centroid pin to the exact average (x, y) of its colored dots.',
      'Repeat until centroids stop sliding and assignments freeze.',
    ],
    howToReadGraph: 'Colored dots belong to the same group; crisp + crosses mark the sliding centroid pins. Watch Inertia drop toward a flat floor.',
    workedExample: {
      title: 'One centroid update step',
      lines: [
        'Dots assigned to Cluster 0: (1,2), (3,4), (5,6)',
        'New centroid = ((1+3+5)/3, (2+4+6)/3) = (3.0, 4.0)',
      ],
      takeaway: 'Every update shrinks total squared distance (Inertia) — guaranteed to settle!',
    },
    formulaSymbols: [
      { sym: 'μ_{c(i)}', meaning: 'Average center pin of dot i’s cluster.' },
      { sym: '‖xᵢ − μ‖²', meaning: 'Squared distance from dot to its center pin.' },
    ],
    paramEffects: {
      k: { low: 'Forces distinct blobs into one giant group.', high: 'Splits natural blobs into arbitrary pie slices.' },
      iters: { low: 'Stops before pins settle at centers.', high: 'Converges cleanly.' },
    },
    mistakes: [
      'Using K-Means on crescent moons or concentric rings — it only cuts straight Voronoi borders!',
      'Guessing K blindly instead of checking the Elbow curve or Silhouette score.',
    ],
  },
  uns_kmedoids: {
    needsLabels: 'No',
    plainSummary: 'K-Medoids works like K-Means, EXCEPT every cluster center MUST be a real data point (a medoid) rather than an imaginary average! That makes it far tougher against extreme outliers pulling centers off course.',
    analogy: 'Electing an actual living neighbor as block representative instead of placing an imaginary pin in the middle of an empty lake.',
    storySteps: [
      'Pick K real dots as initial medoids.',
      'Assign every dot to its closest medoid.',
      'Inside each cluster, test swapping the medoid with every member to lower total distance.',
      'Keep swaps that cut cost until none improve further.',
    ],
    howToReadGraph: 'Medoids are marked with a crisp square outline right on top of actual data points — notice they ignore lone extreme outliers!',
    workedExample: {
      title: 'Why medoids beat averages on outliers',
      lines: [
        'Cluster x = [1, 2, 3, 100]',
        'Average (K-Means) = 26.5 (ruined by 100!)',
        'Medoid (K-Medoids) = 2 (right inside the real cluster!)',
      ],
      takeaway: 'Real centers ignore crazy outlier distortion.',
    },
    formulaSymbols: [
      { sym: 'd(xᵢ, medoid)', meaning: 'Actual distance (not squared) to the chosen real member.' },
    ],
    paramEffects: {
      k: { low: 'Merges distinct groups.', high: 'Over-fragments tidy blobs.' },
      iters: { low: 'Misses better medoid swaps.', high: 'Locks onto lowest-cost real centers.' },
    },
    mistakes: [
      'Running K-Medoids on 100k rows — checking pairwise swaps scales quadratically O(n²·k).',
    ],
  },
  uns_agglomerative: {
    needsLabels: 'No',
    plainSummary: 'Agglomerative Clustering builds a family tree (dendrogram) from the bottom up: every dot begins alone, then the two closest groups merge together over and over until everything unites into one giant root.',
    analogy: 'Organizing a school tournament bracket where nearest buddies pair up first, then winning pairs join into bigger teams.',
    storySteps: [
      'Treat all N dots as N separate tiny clusters.',
      'Measure cluster-to-cluster distance using your chosen linkage rule.',
      'Merge the two closest clusters and record the merge height.',
      'Repeat until one root tree remains; slice horizontally to get K clusters.',
    ],
    howToReadGraph: 'Curved tree branches connect merged pairs — taller vertical gaps mean genuinely well-separated clusters!',
    workedExample: {
      title: 'Single vs. Complete linkage',
      lines: [
        'Single: distance between CLOSEST dots (chains moons well).',
        'Complete: distance between FARTHEST dots (compact round blobs).',
        'Average: balanced mean pairwise distance.',
      ],
      takeaway: 'Switch Linkage slider to watch merge shape adapt live.',
    },
    formulaSymbols: [
      { sym: 'D(Cₐ, C_b)', meaning: 'Distance between two candidate groups to merge.' },
    ],
    paramEffects: {
      k: { low: 'Slices high up near the root (few giant groups).', high: 'Slices low (many fine subgroups).' },
      linkage: { low: 'Single linkage chains long shapes.', high: 'Complete linkage keeps tight circles.' },
    },
    mistakes: [
      'Forgetting dendrograms get huge fast — avoid exact O(n²) merging beyond ~5,000 rows.',
    ],
  },
  uns_divisive: {
    needsLabels: 'No',
    plainSummary: 'Divisive Clustering (DIANA) works in reverse of Agglomerative: start with EVERY point in one big pile and repeatedly chop the most spread-out group in half until you reach K clusters.',
    analogy: 'Cutting a big sheet of pizza dough cleanly down the widest middle until you have the exact number of slices you want.',
    storySteps: [
      'Put all dots into one root cluster.',
      'Pick whichever cluster currently has the largest variance (widest spread).',
      'Split that cluster cleanly at the mean along its widest axis.',
      'Repeat until K active clusters exist.',
    ],
    howToReadGraph: 'Top-down curved tree shows which giant group split into left/right sub-branches at every step.',
    workedExample: {
      title: 'Picking which group to split first',
      lines: [
        'Group A variance = 0.08 (already tight)',
        'Group B variance = 0.42 (very wide!) → Split Group B first!',
      ],
      takeaway: 'Focuses effort on the messiest group first — often faster when you only need a small K.',
    },
    formulaSymbols: [
      { sym: 'Var(C)', meaning: 'Total x + y spread inside cluster C.' },
    ],
    paramEffects: {
      k: { low: 'Coarse top-level overview.', high: 'Splits down into finer pockets.' },
    },
    mistakes: [
      'Assuming divisive splits can separate intertwined rings cleanly — mean-axis cuts are straight.',
    ],
  },
  uns_dbscan: {
    needsLabels: 'No',
    plainSummary: 'DBSCAN discovers clusters of ANY crazy shape (moons, rings, snakes) by following crowds! Wherever at least minPts dots huddle inside radius ε, it grows a cluster outward — and lone dots get flagged honestly as Noise (−1).',
    analogy: 'Finding connected party crowds in a park: anyone standing with 3+ friends within arm’s reach joins the same crowd, while solo joggers are labeled "noise."',
    storySteps: [
      'Draw a circle of radius ε around an unvisited dot.',
      'If fewer than minPts live inside, label it temporary Noise (−1).',
      'If ≥ minPts live inside, mark it a Core point and start a new cluster!',
      'Keep absorbing reachable dense neighbors until the whole shape is filled.',
    ],
    howToReadGraph: 'Larger dots are dense Core points holding clusters together; red isolated dots are Noise (−1)! You don’t even have to guess K.',
    workedExample: {
      title: 'Checking if dot P is a core point (ε=0.35, minPts=3)',
      lines: [
        'Neighbors within 0.35 of P: 4 dots → 4 ≥ 3 → CORE point! Expands crowd.',
        'Neighbors within 0.35 of Q: 1 dot  → 1 < 3 → NOISE (−1).',
      ],
      takeaway: 'Handles outliers and curved shapes naturally without picking K.',
    },
    formulaSymbols: [
      { sym: 'N_ε(p)', meaning: 'All dots standing within distance ε of p.' },
      { sym: 'minPts', meaning: 'Minimum crowd count needed to call a spot dense.' },
    ],
    paramEffects: {
      eps: { low: 'Tiny circles — everything breaks into noise!', high: 'Giant circles merge separate blobs into one!' },
      minPts: { low: 'Tiny pairs turn into clusters.', high: 'Only thick dense cores survive.' },
    },
    mistakes: [
      'Using one global ε when one cluster is super dense and another is loosely spread out (use HDBSCAN!).',
    ],
  },
  uns_hdbscan: {
    needsLabels: 'No',
    plainSummary: 'HDBSCAN upgrades DBSCAN so it finds BOTH super-tight dense clusters AND looser spread-out clusters in the same picture automatically — keeping whichever groups stay most stable across density scales.',
    analogy: 'Spotting both packed downtown neighborhoods AND quiet suburban towns on the same map without forcing one fixed "people per block" cutoff.',
    storySteps: [
      'Measure how far each point must reach to find its core neighbors.',
      'Test clusters across changing density scales from tight to loose.',
      'Preserve the most persistent, stable groups.',
      'Label floating stray dots honestly as Noise (−1).',
    ],
    howToReadGraph: 'Notice how core dots anchor dense groups while stray outliers turn crisp red without being stuffed unfairly into a cluster.',
    workedExample: {
      title: 'Why HDBSCAN needs less tweaking',
      lines: [
        'DBSCAN breaks if dense cluster needs ε=0.1 and sparse needs ε=0.4.',
        'HDBSCAN keeps both by tracking cluster stability across ε!',
      ],
      takeaway: 'Your go-to modern upgrade over DBSCAN for messy real-world embeddings.',
    },
    formulaSymbols: [
      { sym: 'core_k(p)', meaning: 'Distance to p’s k-th closest neighbor (measures local sparsity).' },
    ],
    paramEffects: {
      eps: { low: 'Tighter selective cores.', high: 'Connects broader regions.' },
      minCluster: { low: 'Allows tiny micro-clusters.', high: 'Keeps only major substantial groups.' },
    },
    mistakes: [
      'Forcing zero noise when genuine garbage rows exist — red noise flags are a feature, not a bug!',
    ],
  },
  uns_optics: {
    needsLabels: 'No',
    plainSummary: 'OPTICS doesn’t force a single flat cluster answer right away — it arranges your dots in a clever walk order so every dense cluster shows up as a deep valley in a Reachability Plot.',
    analogy: 'Walking across a mountain range and plotting elevation: every deep valley marks a cozy village (cluster), and steep tall peaks mark empty gaps separating villages!',
    storySteps: [
      'Compute every dot’s core distance to its k-th neighbor.',
      'Start walking, always jumping next to the closest reachable unvisited dot.',
      'Record reachability distance along the walk.',
      'Read off valleys as clusters of varying density.',
    ],
    howToReadGraph: 'Low flat troughs along the curve = dense clusters. Tall upward spikes = transitions/outliers between clusters!',
    workedExample: {
      title: 'Reading a reachability valley',
      lines: [
        'Dots 1–10: reachability ≈ 0.12 (deep valley → Cluster A!)',
        'Dot 11: reachability jumps to 0.78 (mountain peak → gap!)',
        'Dots 12–22: reachability ≈ 0.15 (new valley → Cluster B!)',
      ],
      takeaway: 'See multi-density structure visually before committing to a single cutoff.',
    },
    formulaSymbols: [
      { sym: 'reach(p,o)', meaning: 'Effective step distance jumping from o to p.' },
    ],
    paramEffects: {
      minPts: { low: 'Noisier spiky valleys.', high: 'Smooth clean big valleys.' },
    },
    mistakes: [
      'Forgetting that OPTICS produces an ordering curve — you still pick a valley height cut afterward.',
    ],
  },
  uns_meanshift: {
    needsLabels: 'No',
    plainSummary: 'Mean Shift places a soft window over every dot and repeatedly slides it uphill toward the densest spot nearby. Dots that ride the hill to the exact same peak automatically form one cluster — no need to choose K!',
    analogy: 'Dropping marbles onto a hilly density landscape in reverse gravity: marbles roll uphill and clump neatly right at every mountain peak.',
    storySteps: [
      'Put a Gaussian bell window of width bandwidth around every dot.',
      'Compute the weighted average position of all dots inside the window.',
      'Slide the dot to that denser average and save its breadcrumb trail.',
      'Group dots that land on the exact same peak (mode).',
    ],
    howToReadGraph: 'Thin glowing trails literally trace each dot’s journey climbing toward the + mode peaks!',
    workedExample: {
      title: 'Picking bandwidth wisely',
      lines: [
        'Bandwidth = 0.15 → every tiny bump is its own peak (6 modes).',
        'Bandwidth = 0.40 → clean smooth peaks (3 main modes!).',
      ],
      takeaway: 'Bandwidth directly controls how zoomed-in or zoomed-out your cluster view is.',
    },
    formulaSymbols: [
      { sym: 'K(x−xᵢ)', meaning: 'Gaussian weight giving nearby dots much stronger pull.' },
    ],
    paramEffects: {
      bandwidth: { low: 'Splits blobs into many tiny micro-peaks.', high: 'Blends everything into one giant peak.' },
    },
    mistakes: [
      'Running Mean Shift on 10,000+ rows in high dimensions — pairwise kernel sums get slow quickly.',
    ],
  },
  uns_gmm: {
    needsLabels: 'No',
    plainSummary: 'Gaussian Mixture Model (GMM) upgrades K-Means from rigid circles to stretchy soft probability ellipses! Instead of forcing a border dot to pick 100% Team A, GMM honestly says "70% Team A, 30% Team B."',
    analogy: 'Weather zones fading smoothly into each other instead of drawing hard brick walls between Sunny and Rainy.',
    storySteps: [
      'Place K Gaussian bell ellipses (center μₖ, spread Σₖ).',
      'E-Step: calculate every dot’s soft probability share for each ellipse.',
      'M-Step: slide and stretch each ellipse using those soft weights.',
      'Repeat E & M until log-likelihood stops improving.',
    ],
    howToReadGraph: 'Dashed ovals show each Gaussian’s 2σ spread. Soft transparency reflects how strongly borderline points split membership.',
    workedExample: {
      title: 'Soft probability assignment',
      lines: [
        'Dot sits halfway between oval A and oval B',
        'K-Means: 100% A, 0% B (overconfident!)',
        'GMM: 52% A, 48% B (honest uncertainty!)',
      ],
      takeaway: 'Use GMM whenever clusters overlap or stretch into ovals.',
    },
    formulaSymbols: [
      { sym: 'πₖ', meaning: 'Overall size weight of cluster k.' },
      { sym: 'N(μₖ, Σₖ)', meaning: 'Bell-curve ellipse defining shape & location.' },
    ],
    paramEffects: {
      k: { low: 'Merges neighboring ovals.', high: 'Splits one blob into overlapping sub-ovals.' },
    },
    mistakes: [
      'Expecting GMM ellipses to wrap U-shaped moons accurately — try Spectral or DBSCAN for curves.',
    ],
  },
  uns_spectral: {
    needsLabels: 'No',
    plainSummary: 'Spectral Clustering turns your dots into a friendship graph where nearby dots hold hands, then uses eigenvectors (the Fiedler vector) of the graph Laplacian to snip the weakest bridge between communities — solving rings and moons cleanly!',
    analogy: 'Finding two tightly connected friend cliques connected by only one shy hallway link and gently cutting right across that weak bridge.',
    storySteps: [
      'Connect dots with RBF edge weights (strong for close, zero for far).',
      'Build normalized Graph Laplacian L = I − D⁻¹/² W D⁻¹/².',
      'Extract the second-smallest eigenvector (Fiedler vector).',
      'Split positive values (+) into Cluster 0 and negative (−) into Cluster 1.',
    ],
    howToReadGraph: 'Step 1 shows the similarity graph; Step 2 shows the Fiedler bar chart flipping sign right between clusters; Step 3 colors the cut graph!',
    workedExample: {
      title: 'Sign split on Fiedler vector',
      lines: [
        'Node scores: [+0.31, +0.28, +0.25, −0.27, −0.30, −0.29]',
        'Positive = Community A, Negative = Community B!',
      ],
      takeaway: 'Graph cuts slice curved rings & moons that stump K-Means.',
    },
    formulaSymbols: [
      { sym: 'W', meaning: 'Weighted friendship matrix between dots.' },
      { sym: 'D', meaning: 'Degree matrix summing each node’s connections.' },
    ],
    paramEffects: {
      gamma: { low: 'Everyone connects to everyone — blurs shape.', high: 'Only nearest neighbors link — traces rings sharply!' },
      k: { low: '2-way main cut.', high: '3-way split using next eigenvector.' },
    },
    mistakes: [
      'Setting γ too low on concentric rings — weak cross-ring edges short-circuit the clean cut.',
    ],
  },

  // ── DIMENSIONALITY REDUCTION (10) ─────────────────────────────────────────
  uns_pca: {
    needsLabels: 'No',
    plainSummary: 'PCA squashes high-dimensional data down to 2D or 3D while losing as little information as possible — by rotating to find the exact camera angle where your point cloud looks widest!',
    analogy: 'Taking a photo of a 3D bicycle from the side instead of straight from the front: the side view shows wheels, frame, and handlebars clearly (maximum variance!).',
    storySteps: [
      'Center every column so its average is 0.',
      'Compute the covariance matrix showing which columns move together.',
      'Find eigenvectors (directions) & eigenvalues (variance captured).',
      'Keep only the top 2 directions and project every dot flat.',
    ],
    howToReadGraph: 'Step 1 bars show how much total information each axis preserves (C1+C2 often keep >85%!). Step 3 shows the flattened 2D view.',
    workedExample: {
      title: 'Explained variance ratio',
      lines: [
        'Eigenvalues: [3.2, 0.6, 0.15, 0.05] (total = 4.0)',
        'PC1 keeps 3.2/4 = 80%, PC2 keeps 0.6/4 = 15% → 95% kept in just 2D!',
      ],
      takeaway: 'Cut features in half while retaining almost all the useful signal.',
    },
    formulaSymbols: [
      { sym: 'v', meaning: 'Principal axis direction (eigenvector).' },
      { sym: 'λ', meaning: 'Variance spread captured along that axis.' },
    ],
    paramEffects: {
      paramA: { low: 'Tighter compression.', high: 'Retains more subtle variance.' },
    },
    mistakes: [
      'Running PCA before scaling features — big-number columns steal PC1 completely!',
      'Using linear PCA to flatten a curved Swiss roll (try UMAP or Isomap!).',
    ],
  },
  uns_svd: {
    needsLabels: 'No',
    plainSummary: 'SVD factorizes ANY rectangular table into three tidy pieces (U, Σ, Vᵀ) without even needing a square matrix. It powers movie recommenders, topic search (LSA), and image compression.',
    analogy: 'Breaking a giant smoothie menu into 3 simple cards: what flavors each customer loves (U), how popular each flavor is (Σ), and what flavors each smoothie contains (Vᵀ).',
    storySteps: [
      'Compute singular directions capturing dominant row/column patterns.',
      'Rank singular values σ₁ ≥ σ₂ ≥ … from strongest to weakest.',
      'Drop tiny tail values to compress noise away.',
      'Project data onto the top-k low-rank axes.',
    ],
    howToReadGraph: 'The bar chart tracks energy kept per singular component; scatter view reveals main structure cleanly.',
    workedExample: {
      title: 'Image compression intuition',
      lines: [
        'A 1000×1000 photo needs 1,000,000 numbers.',
        'Keeping top 20 singular components stores only 40,020 numbers (25× smaller!).',
      ],
      takeaway: 'Low-rank approximations keep the big picture and toss tiny static.',
    },
    formulaSymbols: [
      { sym: 'U, Vᵀ', meaning: 'Orthogonal rotation directions for rows and columns.' },
      { sym: 'Σ', meaning: 'Diagonal list of importance weights (singular values).' },
    ],
    paramEffects: {
      paramA: { low: 'Extreme compression (drops nuance).', high: 'Near-lossless detail.' },
    },
    mistakes: [
      'Forgetting TruncatedSVD works straight on sparse word-count matrices without centering (saves huge RAM!).',
    ],
  },
  uns_ica: {
    needsLabels: 'No',
    plainSummary: 'ICA solves the classic "Cocktail Party Problem": given mixed microphone recordings combining two talking voices (or sine + square waves), it unmixes them back into the crisp original independent sources!',
    analogy: 'Listening to a band playing piano and drums in one audio track and cleanly separating them into two solo audio stems.',
    storySteps: [
      'Observe mixed signals overlapping in time.',
      'Whiten the signals so they have equal variance and zero correlation.',
      'Rotate axes to maximize non-Gaussianity (kurtosis) — peaks & sharp corners separate!',
      'Output clean unmixed independent waveforms.',
    ],
    howToReadGraph: 'Step 1 shows tangled mixed waves. Step 3 recovers the crisp blue Sine wave and emerald Square wave separately!',
    workedExample: {
      title: 'Two mics mixing two voices',
      lines: [
        'Mic 1 = 0.72 × Sine + 0.48 × Square',
        'Mic 2 = 0.42 × Sine − 0.78 × Square',
        'ICA inverts the mixing matrix → recovers pure Sine and pure Square!',
      ],
      takeaway: 'PCA only makes waves uncorrelated; ICA makes them truly independent.',
    },
    formulaSymbols: [
      { sym: 'W', meaning: 'Learned unmixing matrix reversing the overlap.' },
    ],
    paramEffects: {
      paramA: { low: 'Extracts 2 main sources.', high: 'Matches number of microphones.' },
    },
    mistakes: [
      'Trying to unmix two pure Gaussian hiss tracks — ICA requires non-Gaussian signal shapes!',
    ],
  },
  uns_fa: {
    needsLabels: 'No',
    plainSummary: 'Factor Analysis assumes your observed columns (like 10 math/reading test scores) are really driven by a few hidden "latent factors" (like Analytical Skill) plus separate measurement noise per column.',
    analogy: 'Measuring height, shoe size, and arm span — all three really reflect one hidden factor: overall body size!',
    storySteps: [
      'Look for groups of columns rising and falling together.',
      'Model each feature as weighted hidden factors Λz plus private noise ε.',
      'Estimate shared covariance while discounting unique column noise.',
      'Project observations onto the latent factor plane.',
    ],
    howToReadGraph: 'Bars show strength of shared factors; 2D scatter places similar observations near each other.',
    workedExample: {
      title: 'Survey compression',
      lines: [
        '5 questions about "sleep, focus, stress, mood, energy"',
        'Factor Analysis uncovers 2 hidden factors: "Rest" and "Stress".',
      ],
      takeaway: 'Ideal for psychology, surveys, and noisy sensor arrays.',
    },
    formulaSymbols: [
      { sym: 'Λ', meaning: 'Factor loadings linking hidden traits to observed scores.' },
      { sym: 'ε', meaning: 'Unique noise belonging only to one column.' },
    ],
    paramEffects: {
      paramA: { low: 'Captures only broadest shared theme.', high: 'Adds finer secondary factors.' },
    },
    mistakes: [
      'Confusing Factor Analysis (models shared correlations + noise) with PCA (maximizes total raw variance).',
    ],
  },
  uns_nmf: {
    needsLabels: 'No',
    plainSummary: 'NMF breaks non-negative data (like word counts or pixel brightness) into purely ADDITIVE positive parts (W × H ≥ 0). Because nothing ever subtracts, every basis part stays super human-readable!',
    analogy: 'Painting any shade of green by adding yellow + blue paint — never "negative red paint"!',
    storySteps: [
      'Ensure all input values are zero or positive.',
      'Factorize V ≈ W · H keeping every entry ≥ 0.',
      'Each part in H captures a clean recognizable ingredient (e.g. nose, eye, mouth).',
      'W tells how much of each ingredient builds every sample.',
    ],
    howToReadGraph: 'Notice the axes start at 0.0 (first quadrant only!) — every coordinate is strictly non-negative.',
    workedExample: {
      title: 'Topic parts on news articles',
      lines: [
        'Article = 0.7 × [goal, match, team] + 0.3 × [city, stadium, ticket]',
        'Easy for humans to name Topic 1 = Sports, Topic 2 = Venue!',
      ],
      takeaway: 'Use NMF whenever subtraction doesn’t make real-world sense.',
    },
    formulaSymbols: [
      { sym: 'W, H ≥ 0', meaning: 'Strictly non-negative additive building blocks.' },
    ],
    paramEffects: {
      paramA: { low: 'Coarse broad themes.', high: 'Fine specific part recipes.' },
    },
    mistakes: [
      'Feeding negative standardized z-scores — NMF crashes on negative inputs!',
    ],
  },
  uns_kpca: {
    needsLabels: 'No',
    plainSummary: 'Kernel PCA adds the RBF kernel trick to PCA so curved shapes like concentric rings unroll cleanly onto straight 2D axes where linear classifiers can separate them effortlessly.',
    analogy: 'Unrolling a cinnamon bun flat onto the counter so you can slice neatly down the middle instead of spiraling.',
    storySteps: [
      'Build pairwise RBF similarity matrix K between all points.',
      'Center the kernel matrix in invisible feature space.',
      'Relax/extract top nonlinear components.',
      'View the unrolled 2D projection.',
    ],
    howToReadGraph: 'Step 1 → 6 shows points migrating smoothly to preserve RBF similarity distances while Stress drops.',
    workedExample: {
      title: 'Why RBF separates rings',
      lines: [
        'Inner ring dots sit very close to center → high similarity cluster.',
        'Outer ring dots sit far from inner → cleanly pulled apart!',
      ],
      takeaway: 'Unlocks linear workflows on curved non-linear shapes.',
    },
    formulaSymbols: [
      { sym: 'γ', meaning: 'Controls how quickly RBF similarity fades with distance.' },
    ],
    paramEffects: {
      paramA: { low: 'Acts almost like plain linear PCA.', high: 'Wraps tightly around local rings.' },
    },
    mistakes: [
      'Running Kernel PCA on 50k rows — the n×n kernel matrix fills RAM fast (use UMAP for big visuals).',
    ],
  },
  uns_tsne: {
    needsLabels: 'No',
    plainSummary: 't-SNE turns high-dimensional closeness into probabilities and arranges dots on a flat 2D screen so close friends stay close while strangers spread out cleanly — using a heavy-tailed Student-t curve to avoid crowding.',
    analogy: 'Seating wedding guests at a big hall so best friends sit tightly at the same table while distant acquaintances get polite breathing room.',
    storySteps: [
      'Measure high-dim neighbor similarity probabilities P.',
      'Place dots randomly on 2D canvas.',
      'Compute heavy-tailed 2D similarity Q.',
      'Gently pull matching friends closer & repel mismatches to shrink KL divergence.',
    ],
    howToReadGraph: 'Step through iterations to watch tangled clouds separate into crisp color neighborhoods as Stress falls.',
    workedExample: {
      title: 'Student-t tail magic',
      lines: [
        'In 2D there’s less room than in 100D.',
        'Heavy tails give far strangers gentle space without crushing close friends together!',
      ],
      takeaway: 'Amazing for inspecting local clusters — NEVER judge distance between far islands!',
    },
    formulaSymbols: [
      { sym: 'KL(P ‖ Q)', meaning: 'Mismatch between real neighborhoods and 2D map.' },
    ],
    paramEffects: {
      paramA: { low: 'Focuses intensely on tiny local cliques.', high: 'Pulls broader global structure together.' },
    },
    mistakes: [
      'Reading meaning into cluster sizes or empty gaps between t-SNE islands — both are visual artifacts!',
    ],
  },
  uns_umap: {
    needsLabels: 'No',
    plainSummary: 'UMAP builds a fuzzy neighborhood graph of your high-dimensional data and lays it flat in 2D faster than t-SNE while preserving BOTH tight local clusters AND much better global layout!',
    analogy: 'Drafting a subway map: keeps every nearby station tightly connected AND preserves overall north/south city layout nicely.',
    storySteps: [
      'Connect every dot to its nearest local neighbors.',
      'Assign fuzzy edge probabilities reflecting local density.',
      'Optimize 2D coordinates minimizing cross-entropy against the graph.',
      'Stop once local cliques & global structure stabilize.',
    ],
    howToReadGraph: 'Watch neighbors group cleanly step-by-step while Stress steadily flattens.',
    workedExample: {
      title: 'Why teams pick UMAP over t-SNE',
      lines: [
        '10× faster on 100k embeddings AND keeps far clusters more faithfully placed.',
      ],
      takeaway: 'Modern default for exploring embeddings in ML & bioinformatics.',
    },
    formulaSymbols: [
      { sym: 'n_neighbors', meaning: 'Balances fine local detail vs. big-picture layout.' },
    ],
    paramEffects: {
      paramA: { low: 'Breaks data into tiny micro-islands.', high: 'Highlights smooth global continents.' },
    },
    mistakes: [
      'Feeding UMAP coordinates blindly as exact distance metrics inside risk-sensitive models.',
    ],
  },
  uns_isomap: {
    needsLabels: 'No',
    plainSummary: 'Isomap measures distance NOT by cutting straight through empty air, but by walking step-by-step along a k-NN graph (geodesic distance) — letting it unroll curved manifolds cleanly!',
    analogy: 'Measuring walking distance between two hikers along a winding mountain trail instead of drilling a straight tunnel through rock.',
    storySteps: [
      'Link each dot to its closest neighbors.',
      'Compute shortest-path trail distance along graph edges.',
      'Embed dots flat in 2D matching those trail distances.',
      'Watch folded shapes unfold naturally.',
    ],
    howToReadGraph: 'Step through relaxation as points match true manifold spacing.',
    workedExample: {
      title: 'Straight-line vs. trail distance',
      lines: [
        'Across a C-shape: straight gap = 0.2, walking along curve = 1.8!',
        'Isomap respects 1.8 so the C unrolls straight.',
      ],
      takeaway: 'Preserves curved geometry that fools straight-line PCA.',
    },
    formulaSymbols: [
      { sym: 'd_G(i, j)', meaning: 'Shortest trail length through neighbor edges.' },
    ],
    paramEffects: {
      paramA: { low: 'Tracks winding bends tightly.', high: 'Relaxes toward broader distances.' },
    },
    mistakes: [
      'Letting one noisy outlier bridge across a gap ("short-circuiting" the trail!).',
    ],
  },
  uns_lle: {
    needsLabels: 'No',
    plainSummary: 'Locally Linear Embedding (LLE) describes every dot as a tiny recipe made from its closest neighbors (e.g. 60% Alice + 40% Bob), then arranges the dots flat in 2D keeping those exact same neighbor recipes intact!',
    analogy: 'Moving a photo collage onto a flat table while keeping every sticky note sitting in the same spot between its 3 favorite neighbors.',
    storySteps: [
      'Find each dot’s closest neighbors.',
      'Compute linear weights Wᵢⱼ recreating xᵢ from those neighbors.',
      'Freeze Wᵢⱼ and solve for 2D coordinates preserving those exact blends.',
      'Inspect the unrolled 2D layout.',
    ],
    howToReadGraph: 'Points shift step-by-step until local neighbor relationships click smoothly into place.',
    workedExample: {
      title: 'Local blend recipe',
      lines: [
        'x_mid = 0.5 × x_left + 0.5 × x_right',
        'In 2D, x_mid stays squarely halfway between x_left and x_right!',
      ],
      takeaway: 'Local geometry stays faithfully preserved even when global shape bends.',
    },
    formulaSymbols: [
      { sym: 'Wᵢⱼ', meaning: 'Fraction of neighbor j used to reconstruct dot i.' },
    ],
    paramEffects: {
      paramA: { low: 'Tiny tight local patches.', high: 'Broader overlapping patches.' },
    },
    mistakes: [
      'Feeding duplicate identical points — zero distances destabilize local weight math.',
    ],
  },

  // ── ASSOCIATION RULES (3) ─────────────────────────────────────────────────
  uns_apriori: {
    needsLabels: 'No',
    plainSummary: 'Apriori mines "frequently bought together" rules from shopping baskets using one genius shortcut: if Bread alone is rarely bought, then Bread + Caviar MUST be even rarer — so skip checking it completely!',
    analogy: 'If hardly anyone buys anchovies, you don’t waste time checking how often people buy anchovies + chocolate + strawberries!',
    storySteps: [
      'Count how often every single item shows up (Support).',
      'Cross out (prune) items below minSup immediately.',
      'Combine surviving items into pairs and count their joint Support.',
      'Compute Confidence & Lift to keep only genuinely surprising rules.',
    ],
    howToReadGraph: 'Crossed-out faded rows were pruned early! Right column ranks winning rules by Confidence (% chance B follows A) and Lift (>1× = real link!).',
    workedExample: {
      title: 'Bread → Milk across 10 baskets',
      lines: [
        'Bread appears in 7/10 (70%), Milk in 7/10 (70%), Both in 5/10 (50%)',
        'Confidence = 5/7 = 71% ("when Bread is bought, Milk shows up 71% of the time")',
        'Lift = 0.71 / 0.70 = 1.02× (slightly stronger than pure chance)',
      ],
      takeaway: 'Always check Lift — high confidence alone can just mean B is already super popular!',
    },
    formulaSymbols: [
      { sym: 'Support', meaning: 'Fraction of ALL baskets containing both items.' },
      { sym: 'Confidence', meaning: 'Chance of buying B given A is already in cart.' },
      { sym: 'Lift', meaning: 'Boost over random chance (>1.0 = real relationship).' },
    ],
    paramEffects: {
      minSup: { low: 'Explores tons of rare niche pairs.', high: 'Keeps only major bestseller combos.' },
      minConf: { low: 'Lets weaker guesses through.', high: 'Shows only ultra-reliable rules.' },
    },
    mistakes: [
      'Mistaking high Confidence on bananas (everyone buys bananas!) for a genuine causal link — always check Lift!',
    ],
  },
  uns_fpgrowth: {
    needsLabels: 'No',
    plainSummary: 'FP-Growth discovers the EXACT same shopping-basket rules as Apriori, but skips generating thousands of candidate pairs by compressing all baskets into one compact prefix tree (FP-Tree)!',
    analogy: 'Filing similar street addresses onto one shared folder tree ("City → Street → House") instead of listing every possible combination separately.',
    storySteps: [
      'Count single items and keep those passing minSup.',
      'Sort each basket by item popularity.',
      'Insert every basket into one shared Root tree, bumping counts along matching branches.',
      'Read frequent combinations & score Confidence/Lift directly off the tree!',
    ],
    howToReadGraph: 'Step 1 shows the curved prefix FP-Tree with basket counts inside every branch. Step 2 flips to the extracted strong rules!',
    workedExample: {
      title: 'Shared branch compression',
      lines: [
        'Basket 1: [Bread, Milk, Butter]',
        'Basket 2: [Bread, Milk, Eggs]',
        'Both share Root → Bread(2) → Milk(2), only branching at the final item!',
      ],
      takeaway: 'Reads the dataset just TWICE — blazingly fast on millions of receipts.',
    },
    formulaSymbols: [
      { sym: 'Branch count', meaning: 'How many baskets share that exact popular prefix.' },
    ],
    paramEffects: {
      minSup: { low: 'Grows deeper busier prefix tree.', high: 'Prunes down to compact top combos.' },
      minConf: { low: 'Keeps broader suggestions.', high: 'Only strongest predictions remain.' },
    },
    mistakes: [
      'Expecting different rule answers from Apriori — FP-Growth finds identical rules, just way faster!',
    ],
  },
  uns_eclat: {
    needsLabels: 'No',
    plainSummary: 'Eclat flips the receipt table sideways: instead of listing "Basket 1 contains Bread, Milk", it stores "Bread was in baskets {1,2,4,5}" — then counts pairs simply by intersecting two ID lists!',
    analogy: 'Comparing the guest-list numbers of two clubs ("Chess club: #1, #3, #5" ∩ "Coding club: #3, #5, #8" = 2 shared members!).',
    storySteps: [
      'Build a vertical Transaction-ID (TID) set for every frequent item.',
      'Intersect TID(A) ∩ TID(B) to count joint appearances instantly.',
      'Prune pairs below minSup.',
      'Emit strong rules ranked by Lift.',
    ],
    howToReadGraph: 'Itemsets passing support stay bold with progress bars; faded struck-through pairs are pruned.',
    workedExample: {
      title: 'TID set intersection',
      lines: [
        'TID(Diapers) = {3, 4, 6, 9}',
        'TID(Beer)    = {3, 4, 9}',
        'Intersection = {3, 4, 9} → size 3 / 10 = 30% support!',
      ],
      takeaway: 'Fast set intersections avoid rescanning raw baskets repeatedly.',
    },
    formulaSymbols: [
      { sym: '|TID(A) ∩ TID(B)|', meaning: 'Number of receipts containing both A and B.' },
    ],
    paramEffects: {
      minSup: { low: 'Keeps smaller overlapping sets.', high: 'Only big overlaps survive.' },
      minConf: { low: 'More permissive rules.', high: 'Strict reliable rules only.' },
    },
    mistakes: [
      'Using Eclat when millions of unique items barely fit TID lists in memory — switch to FP-Growth.',
    ],
  },

  // ── ANOMALY DETECTION (3) ─────────────────────────────────────────────────
  uns_iforest: {
    needsLabels: 'No',
    plainSummary: 'Isolation Forest spots outliers by making completely RANDOM straight cuts across your space. Normal crowded points take LOTS of cuts to fence off alone — while weird outliers sit in empty space and get fenced off in just 1–2 cuts!',
    analogy: 'Imagine slicing a cake with random knife chops: one stray raisin sitting out on the empty rim gets sliced off immediately, while raisins packed in the middle take forever to separate!',
    storySteps: [
      'Pick a random axis (x or y) and a random slice position.',
      'Repeat slicing until every dot is isolated in its own box.',
      'Average how many slices each dot took across an ensemble of random trees.',
      'Flag the dots with the SHORTEST isolation paths as red anomalies!',
    ],
    howToReadGraph: 'Dashed amber lines show actual random slice cuts; isolated red dots took the fewest cuts to trap alone!',
    workedExample: {
      title: 'Path length intuition',
      lines: [
        'Normal dot inside cluster: trapped after 6.2 cuts on average.',
        'Outlier far off in corner: trapped after 1.8 cuts → ANOMALY!',
      ],
      takeaway: 'Blazing fast O(T·ψ log ψ) without computing slow pairwise distances.',
    },
    formulaSymbols: [
      { sym: 'E[h(x)]', meaning: 'Average number of cuts needed to isolate dot x.' },
      { sym: 'c(n)', meaning: 'Expected normal depth for dataset size n.' },
    ],
    paramEffects: {
      contamination: { low: 'Flags only the most extreme outliers.', high: 'Flags a larger border ring of unusual dots.' },
    },
    mistakes: [
      'Setting contamination = 0.1 when real fraud is only 0.2% — you’ll flood humans with false alarms!',
    ],
  },
  uns_ocsvm: {
    needsLabels: 'No',
    plainSummary: 'One-Class SVM learns a tight elastic boundary wrapping around normal data ONLY — so anything arriving far outside that safe zone is flagged as a novelty or anomaly!',
    analogy: 'Drawing a velvet rope closely around your regular guests at a party so any surprise crasher wandering outside immediately stands out.',
    storySteps: [
      'Compute center and radial reach of normal samples.',
      'Fit a smooth boundary enclosing (1 − ν) of normal points.',
      'Flag dots falling farthest outside the boundary as red anomalies.',
      'Compare outlier distance scores on the bar chart.',
    ],
    howToReadGraph: 'Step 1 shows the dashed safe zone enclosing normal points with outliers in red; Step 2 ranks anomaly scores.',
    workedExample: {
      title: 'Novelty detection',
      lines: [
        'Train strictly on 10,000 healthy engine logs.',
        'New reading lands far outside the safe zone → trigger warning!',
      ],
      takeaway: 'Awesome when you have plenty of healthy examples and almost zero failures to study.',
    },
    formulaSymbols: [
      { sym: 'ν', meaning: 'Upper cap on fraction of normal dots allowed outside the rope.' },
    ],
    paramEffects: {
      contamination: { low: 'Wide forgiving rope.', high: 'Tight strict rope flagging edge points.' },
    },
    mistakes: [
      'Training One-Class SVM on dirty data packed with unlabeled failures — it wraps the failures right inside "normal"!',
    ],
  },
  uns_lof: {
    needsLabels: 'No',
    plainSummary: 'Local Outlier Factor (LOF) asks: "How crowded is my neighborhood compared to my neighbors’ neighborhoods?" Even a dot sitting close to a super-tight cluster pops right out if it stands alone relative to its friends!',
    analogy: 'Standing 10 meters from the next person is totally normal in a quiet suburb, but standing 10 meters apart inside a packed subway car looks weirdly isolated!',
    storySteps: [
      'Find each dot’s k nearest neighbors.',
      'Estimate each dot’s local density (tight vs. spread out).',
      'Divide neighbors’ average density by this dot’s density.',
      'Scores much greater than 1.0 flag local anomalies!',
    ],
    howToReadGraph: 'Step 1 flags red outlier dots; Step 2 compares k-neighbor distance scores so anomalies stand out tallest.',
    workedExample: {
      title: 'LOF ratio meaning',
      lines: [
        'LOF ≈ 1.0 → just as crowded as neighbors (totally normal!)',
        'LOF = 3.5 → 3.5× sparser than neighbors (likely outlier!)',
      ],
      takeaway: 'Beats global distance methods when clusters have different densities.',
    },
    formulaSymbols: [
      { sym: 'lrd', meaning: 'Local reachability density around a point.' },
    ],
    paramEffects: {
      contamination: { low: 'Flags only sharpest density drops.', high: 'Marks sparser edge dots too.' },
    },
    mistakes: [
      'Picking k too tiny (k=2) — tiny lucky pairs trick LOF into missing small outlier clusters.',
    ],
  },
};
