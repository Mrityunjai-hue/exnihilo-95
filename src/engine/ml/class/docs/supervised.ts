/**
 * src/engine/ml/class/docs/supervised.ts — Beginner-First Docs for All 35 Supervised Algorithms
 *
 * Regression (12), Classification (12), Ensemble Methods (11). Every entry has simple English,
 * a unique everyday analogy, concrete steps, worked numbers, symbol meanings & real mistakes.
 */

import type { MlAlgoDoc } from './types';

export const SUPERVISED_DOCS: Record<string, MlAlgoDoc> = {
  // ── REGRESSION (12) ───────────────────────────────────────────────────────
  reg_simple_linear: {
    needsLabels: 'Yes',
    plainSummary: 'Simple Linear Regression draws one straight line through a cloud of points so you can guess a number (y) from a single clue (x). It tilts the slope and shifts the height until the average squared gap between the line and the dots is as small as possible.',
    analogy: 'Stretching a wooden ruler across scatter-shot chalk dots on a blackboard and nudging it until it sits right down the middle of all dots at once.',
    storySteps: [
      'Start with a flat guess line (slope w = 0, height b = 0).',
      'Measure how far above or below the line every real dot sits (the error).',
      'Square those errors so big misses hurt more and minus signs cancel out.',
      'Nudge the slope w and height b slightly downhill and repeat until the line stops improving.',
    ],
    howToReadGraph: 'Blue dots are your real data. The glowing line is the model’s straight-line guess. Tiny red vertical dashes show the error (how far each dot misses the line).',
    workedExample: {
      title: 'Predict exam score from hours studied',
      lines: [
        'Suppose your learned line is: score = 10 × hours + 40',
        'Student studies 2 hrs → guess = 10(2) + 40 = 60',
        'Actual score was 64 → error = 64 − 60 = +4 (squared = 16)',
        'Student studies 5 hrs → guess = 10(5) + 40 = 90',
      ],
      takeaway: 'Every extra hour studied adds +10 points — completely transparent and easy to verify!',
    },
    formulaSymbols: [
      { sym: 'ŷ', meaning: 'The model’s predicted number.' },
      { sym: 'w', meaning: 'Slope — how fast y changes when x increases by 1.' },
      { sym: 'b', meaning: 'Intercept — where the line crosses x = 0.' },
      { sym: 'L', meaning: 'Mean Squared Error (MSE) — average squared miss.' },
    ],
    paramEffects: {
      lr: { low: 'Line creeps very slowly toward the dots.', high: 'Line bounces wildly back and forth and can overshoot!' },
      epochs: { low: 'Stops before the line finishes tilting.', high: 'Settles nicely onto the best line (extra steps just wait).' },
    },
    mistakes: [
      'Using a straight line on clearly curved data — check the dots visually first!',
      'Letting one wild outlier yank the whole slope way off course.',
    ],
  },
  reg_multiple_linear: {
    needsLabels: 'Yes',
    plainSummary: 'Multiple Linear Regression works just like Simple Linear, except it listens to several clues at once (like house size, bedrooms, AND age). It gives every clue its own weight so you can see which clue pushes the answer up or down the most.',
    analogy: 'Calculating your grocery bill by adding (weight of apples × price per apple) + (loaves of bread × price per loaf) + a flat delivery fee.',
    storySteps: [
      'Line up all input clues in columns side by side (here x and x²−0.3).',
      'Give every clue a starting weight of 0.',
      'Combine them into one prediction: b + w₁x₁ + w₂x₂.',
      'Adjust every weight together each epoch to shrink the average squared error.',
    ],
    howToReadGraph: 'Even though the formula is linear in the weights, combining x and x²−0.3 lets the glowing line bend smoothly through curved blue points!',
    workedExample: {
      title: 'Estimate rent from size & bedrooms',
      lines: [
        'rent = 300 + 1.2 × sq_ft + 250 × bedrooms',
        'Apartment: 800 sq_ft, 2 beds → 300 + 960 + 500 = $1,760',
        'Drop 1 bed (−250) → $1,510 while holding sq_ft steady',
      ],
      takeaway: 'Weights let you answer "what changes if just one feature moves?" clearly.',
    },
    formulaSymbols: [
      { sym: 'x₁, x₂, …, xₚ', meaning: 'The individual input clues (features).' },
      { sym: 'w₁, w₂, …, wₚ', meaning: 'How strongly each clue moves the prediction.' },
      { sym: 'b', meaning: 'Base starting value when all clues are 0.' },
    ],
    paramEffects: {
      lr: { low: 'Weights converge slowly.', high: 'Updates bounce and fail to settle.' },
      epochs: { low: 'Leaves bend under-fitted.', high: 'Reaches the exact least-squares curve.' },
    },
    mistakes: [
      'Putting two copy-cat clues (like height in cm AND height in inches) together without Ridge.',
      'Comparing weights before putting all clues on the same numeric scale.',
    ],
  },
  reg_polynomial: {
    needsLabels: 'Yes',
    plainSummary: 'Polynomial Regression adds powers of your input (x², x³, x⁴…) so a linear solver can bend into smooth S-curves and arches. Higher degrees can twist through more points, but twisting too hard memorizes noise instead of the true trend.',
    analogy: 'Replacing a stiff wooden ruler with a flexible bendy wire: gentle curves trace a hill cleanly, while too many bends look like messy spaghetti.',
    storySteps: [
      'Expand every single x value into a row of powers: [1, x, x², …, xᵈ].',
      'Solve the exact linear system (Ordinary Least Squares) to pick weights for every power.',
      'Increase the degree d step-by-step and watch the curve gain extra bends.',
      'Check if extra bends genuinely lower error or just wiggle wildly between dots.',
    ],
    howToReadGraph: 'Step through degrees 1 → 5. Degree 1 is straight, degree 3 usually hugs a smooth wave cleanly, and degrees 7–9 start whipping off the edges!',
    workedExample: {
      title: 'Curve degree d = 2 on x = 3',
      lines: [
        'Input clue: x = 3',
        'Expanded features: [1, 3, 9]',
        'Weights: [2, 0.5, 1] → ŷ = 2 + 0.5(3) + 1(9) = 12.5',
      ],
      takeaway: 'It is still "linear" in the weights — only the input columns are squared/cubed.',
    },
    formulaSymbols: [
      { sym: 'd', meaning: 'Highest power (degree) — controls how bendy the curve can get.' },
      { sym: 'xʲ', meaning: 'Input x raised to power j.' },
      { sym: 'wⱼ', meaning: 'Learned weight multiplying xʲ.' },
    ],
    paramEffects: {
      degree: { low: 'Too stiff — misses obvious curves (underfitting).', high: 'Too wiggly — memorizes random dots and explodes at edges (overfitting)!' },
      alpha: { low: 'Unrestrained curve twisting.', high: 'Tames huge weights so the curve calms down.' },
    },
    mistakes: [
      'Trusting a high-degree curve to predict outside the range of your training dots.',
      'Chasing 0.000 training error — a wiggly curve usually fails badly on new data.',
    ],
  },
  reg_ridge: {
    needsLabels: 'Yes',
    plainSummary: 'Ridge Regression fits a flexible curve just like Polynomial Regression, but adds a rubber-band penalty that charges a tax for huge weights. That gently pulls extreme wiggles back toward a calm, trustworthy curve without throwing any feature away.',
    analogy: 'Letting a dancer move freely on stage, but gently attaching light elastic bands to their wrists so they never flail wildly out of control.',
    storySteps: [
      'Start with a bendy high-degree polynomial basis (e.g. degree 7).',
      'Add a penalty λ × (sum of squared weights) directly to the MSE error.',
      'Solve the damped matrix equation (XᵀX + λI)⁻¹Xᵀy in one exact step.',
      'Watch the curve flatten cleanly as penalty strength λ increases.',
    ],
    howToReadGraph: 'As λ steps higher, look at the curve edges stop whipping wildly and check ‖w‖₂ shrink — that number measures total weight size.',
    workedExample: {
      title: 'Why L2 shrinks big weights harder',
      lines: [
        'Weight w = 10 → L2 tax = 10² = 100 (huge penalty!)',
        'Weight w = 2  → L2 tax = 2² = 4 (tiny penalty)',
        'So Ridge aggressively cuts 10 down while leaving small weights mostly intact.',
      ],
      takeaway: 'Squaring weights stops any single clue from dominating the prediction.',
    },
    formulaSymbols: [
      { sym: 'λ', meaning: 'Penalty strength (bigger λ = flatter, calmer curve).' },
      { sym: '‖w‖₂²', meaning: 'Sum of all weights squared (the L2 tax).' },
      { sym: 'y − Xw', meaning: 'Prediction errors across all points.' },
    ],
    paramEffects: {
      alpha: { low: 'Nearly plain polynomial — risks edge wiggles.', high: 'Over-flattened near-horizontal line (underfits).' },
      degree: { low: 'Simple gentle basis.', high: 'Rich basis where Ridge must work harder to keep smooth.' },
    },
    mistakes: [
      'Expecting Ridge to delete useless features completely — it shrinks them near zero, never exact zero (use Lasso for that).',
      'Forgetting to scale features first so a tiny-unit feature doesn’t get taxed unfairly.',
    ],
  },
  reg_lasso: {
    needsLabels: 'Yes',
    plainSummary: 'Lasso Regression adds an absolute-value penalty (L1) that behaves like a strict budget: weak or noisy features don’t just shrink — they snap straight to exactly 0. That makes Lasso an automatic feature selector.',
    analogy: 'Packing a carry-on suitcase with a strict weight limit: instead of slicing every shirt in half, you leave the unnecessary shirts completely at home.',
    storySteps: [
      'Build candidate features (polynomial powers x¹ … xᵈ).',
      'Loop over each weight one at a time (Coordinate Descent).',
      'Subtract λ from each weight’s magnitude; anything smaller than λ snaps cleanly to 0.',
      'Repeat sweeps until only the essential non-zero terms survive.',
    ],
    howToReadGraph: 'Watch the curve simplify while the Active metric counts how many powers survive (e.g. 2/6). Zeroed powers disappear completely!',
    workedExample: {
      title: 'Soft-thresholding rule with λ = 0.5',
      lines: [
        'Raw weight score = +2.0 → 2.0 − 0.5 = +1.5 (kept!)',
        'Raw weight score = +0.3 → smaller than 0.5 → becomes 0.0 (dropped!)',
        'Raw weight score = −1.2 → −(1.2 − 0.5) = −0.7 (kept!)',
      ],
      takeaway: 'Any feature too weak to clear the threshold λ gets wiped cleanly to zero.',
    },
    formulaSymbols: [
      { sym: '‖w‖₁', meaning: 'Sum of absolute values |w₁| + |w₂| + … (creates sharp zeros).' },
      { sym: 'λ', meaning: 'Minimum strength needed for a feature to stay alive.' },
    ],
    paramEffects: {
      alpha: { low: 'Almost every noisy term survives.', high: 'Everything zeroes out leaving a flat average line!' },
      degree: { low: 'Fewer candidates to pick from.', high: 'Shows Lasso pruning many weak high-degree powers.' },
    },
    mistakes: [
      'Trusting Lasso to pick the "right" twin from two identical clues — it drops one arbitrarily.',
      'Cranking λ too high and accidentally wiping out a genuinely useful trend.',
    ],
  },
  reg_elastic_net: {
    needsLabels: 'Yes',
    plainSummary: 'Elastic Net blends Ridge (smooth grouping) and Lasso (clean zeros) into one knob called l1_ratio. It keeps correlated clues working nicely together while still dropping truly useless noise.',
    analogy: 'A balanced diet combining strict portion control (Lasso) with steady cardio (Ridge) — you get the best benefits of both without the downsides.',
    storySteps: [
      'Split total penalty α into an L1 slice (α × l1_ratio) and an L2 slice (α × (1 − l1_ratio)).',
      'Sweep each weight with Coordinate Descent.',
      'Apply L1 soft-thresholding to knock out weak terms to zero.',
      'Divide by (1 + L2) so correlated strong features share weight smoothly.',
    ],
    howToReadGraph: 'Drag L1 Ratio from 0 (pure Ridge) to 1 (pure Lasso) and watch the active term count drop while curve smoothness adapts.',
    workedExample: {
      title: 'Mixing α = 0.4 at l1_ratio = 0.5',
      lines: [
        'L1 penalty = 0.4 × 0.5 = 0.2 (drops tiny noise)',
        'L2 penalty = 0.4 × 0.5 = 0.2 (shares weight between twin clues)',
      ],
      takeaway: 'Set l1_ratio = 0.5 as a strong safe default when you have dozens of correlated clues.',
    },
    formulaSymbols: [
      { sym: 'α', meaning: 'Overall regularization budget.' },
      { sym: 'ρ', meaning: 'L1 Ratio: 0 = pure Ridge, 1 = pure Lasso.' },
    ],
    paramEffects: {
      l1Ratio: { low: 'Smooth Ridge behavior — keeps all features.', high: 'Sparse Lasso behavior — zeros weak features fast.' },
      alpha: { low: 'Follows raw dots closely.', high: 'Flattens predictions toward the mean.' },
    },
    mistakes: [
      'Leaving l1_ratio at 0.5 when you actually know only 2 clues matter (use 0.9+ or Lasso).',
      'Forgetting to standardize inputs before mixing penalties.',
    ],
  },
  reg_decision_tree: {
    needsLabels: 'Yes',
    plainSummary: 'A Regression Decision Tree plays "20 questions" with your x values, chopping the number line into flat shelves and predicting the average y inside every shelf. Each cut chooses the split that makes both halves as consistent as possible.',
    analogy: 'Sorting books on shelves by height: once grouped, you just guess the average height of the shelf a book sits on.',
    storySteps: [
      'Start with all points in one big bucket and predict their overall average.',
      'Try every possible cutoff x ≤ threshold and compute total squared error on left + right.',
      'Lock in the single split that reduces error the most.',
      'Repeat inside each child bucket until reaching maxDepth or minLeaf.',
    ],
    howToReadGraph: 'Notice the staircase shape! Every flat horizontal ledge equals one leaf node predicting the average of points inside that x-range.',
    workedExample: {
      title: 'Choosing a split on 4 prices',
      lines: [
        'Points: x=[1,2,3,4], y=[10,12,50,52]',
        'Split at x ≤ 2.5 → Left avg=11 (error=2), Right avg=51 (error=2)',
        'Total error drops from 1,604 down to just 4!',
      ],
      takeaway: 'One smart split slashes huge variance instantly.',
    },
    formulaSymbols: [
      { sym: 'SSE_L + SSE_R', meaning: 'Combined spread inside left and right groups after splitting.' },
      { sym: 'argmin', meaning: 'Pick the split giving the smallest possible value.' },
    ],
    paramEffects: {
      maxDepth: { low: 'Only 1–2 big flat steps (underfits curves).', high: 'Tiny choppy steps chasing every noisy dot (overfits)!' },
      minSamplesLeaf: { low: 'Allows 1-dot spiky leaves.', high: 'Forces calmer wider shelves.' },
    },
    mistakes: [
      'Asking a tree to extrapolate past the highest training x — it stays stuck flat forever!',
      'Using deep single trees on noisy data instead of averaging a Random Forest.',
    ],
  },
  reg_random_forest: {
    needsLabels: 'Yes',
    plainSummary: 'Random Forest Regression builds a whole team of slightly different Decision Trees (each trained on a random resample of your data) and averages their answers. Individual jagged mistakes cancel out, leaving a remarkably smooth, dependable curve.',
    analogy: 'Instead of asking one friend to guess how many jellybeans are in a jar, ask 100 friends and take the average — the crowd is shockingly accurate!',
    storySteps: [
      'Draw a random bootstrap sample of your training points (with replacement).',
      'Grow a Decision Tree on that slightly shuffled copy.',
      'Repeat until you have T independent trees.',
      'For any x, average every tree’s prediction into one calm curve.',
    ],
    howToReadGraph: 'Step from 1 tree → 10 trees and watch the blocky single staircase melt into a smooth, reliable wave that resists single noisy points.',
    workedExample: {
      title: 'Averaging 3 trees at x = 0.2',
      lines: [
        'Tree 1 predicts 0.42 (slightly high)',
        'Tree 2 predicts 0.28 (slightly low)',
        'Tree 3 predicts 0.35 → Forest avg = (0.42+0.28+0.35)/3 = 0.35',
      ],
      takeaway: 'Random errors push in opposite directions and cancel when averaged.',
    },
    formulaSymbols: [
      { sym: 'T', meaning: 'Total number of trees voting together.' },
      { sym: 'treeₜ(x)', meaning: 'Prediction from tree number t.' },
    ],
    paramEffects: {
      nTrees: { low: 'Still looks jagged like 1–2 trees.', high: 'Smooth, steady curve with diminishing gains past ~100.' },
      maxDepth: { low: 'Flat gentle steps.', high: 'Captures sharp local bends sharply.' },
    },
    mistakes: [
      'Expecting Random Forest to predict rising future trends higher than past max values — it still cannot extrapolate!',
      'Using too few trees (like 3) and mistaking lucky noise for real accuracy.',
    ],
  },
  reg_gradient_boosting: {
    needsLabels: 'Yes',
    plainSummary: 'Gradient Boosting builds trees one after another like a relay team: the first tree makes a rough guess, the second tree fixes ONLY the mistakes left over, the third fixes the remaining smaller mistakes, and so on.',
    analogy: 'Sculpting wood: start with a rough chainsaw cut, switch to a chisel for big bumps, and finish with fine sandpaper for tiny imperfections.',
    storySteps: [
      'Start with a constant prediction equal to the average y.',
      'Compute every point’s leftover error (residual = actual − current guess).',
      'Train a shallow tree specifically to predict those leftover errors.',
      'Add a small fraction η of the new tree to the running prediction and repeat.',
    ],
    howToReadGraph: 'Watch the curve lock onto the blue points tighter every single round while the MSE trend dives smoothly downward.',
    workedExample: {
      title: 'Two boosting rounds on y = 10',
      lines: [
        'Start guess = 6 → residual left = 10 − 6 = +4',
        'Round 1 tree predicts +4, shrinkage η = 0.5 → new guess = 6 + 2 = 8',
        'Round 2 residual = +2 → new guess = 8 + 0.5(2) = 9 (getting closer!)',
      ],
      takeaway: 'Small careful corrections beat one giant risky jump.',
    },
    formulaSymbols: [
      { sym: 'Fₘ(x)', meaning: 'Total ensemble prediction after round m.' },
      { sym: 'η', meaning: 'Shrinkage learning rate — keeps each tree humble.' },
      { sym: 'hₘ(x)', meaning: 'Shallow tree predicting leftover errors.' },
    ],
    paramEffects: {
      nTrees: { low: 'Leaves obvious shape un-fitted.', high: 'Can memorize noise if shrinkage is also high.' },
      lr: { low: 'Learns gently and accurately.', high: 'Overshoots residuals quickly.' },
    },
    mistakes: [
      'Running hundreds of boosting rounds with high learning rate η on noisy data without early stopping.',
      'Confusing Random Forest (parallel averaging) with Boosting (sequential error fixing).',
    ],
  },
  reg_svr: {
    needsLabels: 'Yes',
    plainSummary: 'Support Vector Regression (SVR) draws a flexible road with a forgiving "no-penalty lane" of width ±ε around it. Any point inside the lane costs zero error — only points sticking outside become Support Vectors that tug the curve.',
    analogy: 'Paving a bike path with cushioned bumpers: staying near the center is fine, and engineers only bend the path where riders actually hit the curb.',
    storySteps: [
      'Center an ε-wide tolerance tube around the current prediction curve.',
      'Ignore small jitter falling quietly inside that tube.',
      'Compute RBF similarity pull from points poking outside the tube (Support Vectors).',
      'Update α weights up to cost cap C until the tube hugs the main trend cleanly.',
    ],
    howToReadGraph: 'Points with dashed rings around them are Support Vectors — they alone hold up the entire glowing curve!',
    workedExample: {
      title: 'Inside vs. outside ε = 0.10 tube',
      lines: [
        'Point A: actual=0.50, pred=0.45 → |err|=0.05 ≤ 0.10 → ignored! (cost = 0)',
        'Point B: actual=0.80, pred=0.45 → |err|=0.35 > 0.10 → becomes Support Vector!',
      ],
      takeaway: 'Tiny sensor jitter gets ignored automatically without shaking the curve.',
    },
    formulaSymbols: [
      { sym: 'ε', meaning: 'Half-width of the forgiven error tube.' },
      { sym: 'C', meaning: 'Strictness penalty for points escaping the tube.' },
      { sym: 'γ', meaning: 'How local the RBF curve bends around each dot.' },
    ],
    paramEffects: {
      epsilon: { low: 'Nearly every dot pulls the curve tightly.', high: 'Wide lazy tube ignores lots of points.' },
      C: { low: 'Stays smooth even if dots poke out.', high: 'Bends aggressively to rescue outliers.' },
      gamma: { low: 'Broad smooth wave.', high: 'Sharp bumpy humps around individual dots.' },
    },
    mistakes: [
      'Running SVR without scaling features first — RBF distance breaks when units differ wildly.',
      'Setting γ too high and creating spiky bumps that fail between points.',
    ],
  },
  reg_knn: {
    needsLabels: 'Yes',
    plainSummary: 'KNN Regression is delightfully lazy: it does ZERO training math. Whenever you ask for a prediction at x, it simply finds the k closest known data points and returns the average of their y values.',
    analogy: 'Guessing a house’s value by checking the average sale price of the 5 closest houses on the exact same street.',
    storySteps: [
      'Store all training dots (no fitting equation needed!).',
      'For any new x position, measure distance to every stored dot.',
      'Pick the k closest neighbors.',
      'Output the plain mean of those k neighbors’ y values.',
    ],
    howToReadGraph: 'Step k from 1 → 11: at k=1 the curve snaps sharply to every dot (blocky overfitting). At k=5–7 it smooths nicely!',
    workedExample: {
      title: 'Predict at x = 2.0 with k = 3',
      lines: [
        '3 closest points have y = [4, 6, 5]',
        'Prediction = (4 + 6 + 5) / 3 = 5.0',
      ],
      takeaway: 'Zero training math, instant intuitive logic — just look at your neighbors.',
    },
    formulaSymbols: [
      { sym: 'k', meaning: 'How many nearest neighbors vote on the average.' },
      { sym: 'Nₖ(x)', meaning: 'Set of the k closest training points to x.' },
    ],
    paramEffects: {
      k: { low: 'k=1 memorizes every noisy bump exactly.', high: 'Flattens out real peaks by averaging too wide.' },
    },
    mistakes: [
      'Using KNN on high-dimensional tables (50+ columns) where everything feels equally far away.',
      'Forgetting that KNN stores the whole dataset and slows down when you have millions of rows.',
    ],
  },
  reg_gp: {
    needsLabels: 'Yes',
    plainSummary: 'A Gaussian Process doesn’t guess just ONE curve — it averages over every smooth curve that passes near your dots. As a superpower, it tells you BOTH the best guess (mean μ) AND exactly how unsure it is (±2σ confidence ribbon)!',
    analogy: 'Stretching a flexible metal wire through fixed map pins: right at each pin the wire cannot wiggle (tiny uncertainty), while across wide empty gaps between pins it can wobble higher or lower (wide uncertainty).',
    storySteps: [
      'Pick a similarity kernel (RBF) saying "dots with nearby x should have nearby y."',
      'Build the covariance matrix K comparing how close every pair of observed dots is.',
      'Condition on observed dots using matrix inverse (K + σ²I)⁻¹ to compute the best curve μ*.',
      'Compute remaining wiggle room Σ* everywhere else so gaps visibly flare wide!',
    ],
    howToReadGraph: 'Blue halo dots are observed points. The glowing line is the best mean guess μ(x). The darker inner band is ±1σ (~68% confidence) and the lighter outer band is ±2σ (~95% confidence). Notice bands pinch tight on data and flare wide in empty gaps!',
    workedExample: {
      title: 'Two close points vs. a far gap',
      lines: [
        'At x = 0.0 (right next to a dot at y = 0.2): μ = 0.20, σ = 0.04 (very sure!)',
        'At x = 0.8 (no dots nearby!): μ drifts back toward 0.0, σ = 0.65 (honestly unsure!)',
      ],
      takeaway: 'Knowing when your model does NOT know is priceless in science, robotics, and tuning.',
    },
    formulaSymbols: [
      { sym: 'μ*', meaning: 'Best predicted mean curve at new x points.' },
      { sym: 'Σ*', meaning: 'Remaining uncertainty variance (take √ to get σ).' },
      { sym: 'K', meaning: 'Similarity grid between all observed points.' },
      { sym: 'K*', meaning: 'Similarity between new query x and observed points.' },
      { sym: 'σ²I', meaning: 'Expected measurement noise preventing exact overfitting.' },
    ],
    paramEffects: {
      lengthScale: { low: 'Quickly loses confidence away from dots — wiggly curve.', high: 'Assumes smooth broad waves spanning wide gaps.' },
      noise: { low: 'Pins curve tightly through every dot (can overfit jitter).', high: 'Treats dots as noisy and draws a calmer relaxed band.' },
    },
    mistakes: [
      'Trying to fit an exact GP on 50,000 rows — matrix inversion scales as O(n³) and stalls!',
      'Using an overly tiny noise σ = 0 on real noisy data, causing wild wiggly curves.',
    ],
  },

  // ── CLASSIFICATION (12) ───────────────────────────────────────────────────
  cls_logistic: {
    needsLabels: 'Yes',
    plainSummary: 'Despite its name, Logistic Regression is a classifier! It computes a straight-line score and squashes it through an S-shaped sigmoid curve so every prediction is a clean probability between 0% and 100%.',
    analogy: 'A dimmer switch that smoothly glides from 0% ("definitely No") through 50% ("toss-up") up to 100% ("definitely Yes") as evidence adds up.',
    storySteps: [
      'Compute a linear score z = w·x + b for every point.',
      'Pass z through sigmoid σ(z) = 1 / (1 + e⁻ᶻ) to turn it into probability p.',
      'Measure cross-entropy error between p and the true label (0 or 1).',
      'Shift w and b downhill until the 50% boundary cleanly separates both colors.',
    ],
    howToReadGraph: 'Blue vs. champagne washes show predicted class probabilities. Deep tint = confident; pale strip down the middle = the 50% decision line.',
    workedExample: {
      title: 'Score to spam probability',
      lines: [
        'z = +3.0 → σ(+3) = 95% chance of Spam',
        'z =  0.0 → σ(0)  = 50% coin flip (boundary!)',
        'z = −2.0 → σ(−2) = 12% chance of Spam',
      ],
      takeaway: 'Probabilities let you set custom risk cutoffs (e.g. flag email only above 85%).',
    },
    formulaSymbols: [
      { sym: 'p(y=1|x)', meaning: 'Probability that point x belongs to class 1.' },
      { sym: 'e⁻⁽ʷᵀˣ⁺ᵇ⁾', meaning: 'Exponential shaping the smooth 0-to-1 S-curve.' },
    ],
    paramEffects: {
      lr: { low: 'Boundary rotates very slowly.', high: 'Probability edges bounce aggressively.' },
      epochs: { low: 'Stops before reaching full sharpness.', high: 'Locks into clean optimal separation.' },
    },
    mistakes: [
      'Expecting one straight line to solve concentric circles or XOR without extra features.',
      'Thinking "regression" means predicting continuous dollars — it predicts probabilities!',
    ],
  },
  cls_perceptron: {
    needsLabels: 'Yes',
    plainSummary: 'The Perceptron is the granddaddy of neural networks (1958). It draws a straight line and only updates the line when it makes a mistake on a training point — pushing the line gently toward the missed dot.',
    analogy: 'A teacher grading flashcards who ignores cards you already nailed and only reviews the exact cards you got wrong.',
    storySteps: [
      'Initialize line weights w and bias b to zero.',
      'Check each point’s sign: if y × (w·x + b) > 0, celebrate and skip!',
      'If wrong (≤ 0), nudge w += η·y·x and b += η·y toward that dot.',
      'Repeat epochs until zero mistakes remain (if linearly separable).',
    ],
    howToReadGraph: 'Notice the sharp crisp boundary flipping step-by-step whenever a dot falls on the wrong side.',
    workedExample: {
      title: 'Fixing one wrong dot',
      lines: [
        'Dot x=(1,0), true y=+1, current w=(−0.5, 0) → wrong sign!',
        'Update with η=0.5: w_new = (−0.5, 0) + 0.5(+1)(1,0) = (0, 0)',
        'Next update flips it positive so the dot lands correctly!',
      ],
      takeaway: 'Mistake-driven learning is simple enough to run by hand on paper.',
    },
    formulaSymbols: [
      { sym: 'y', meaning: 'True label written as +1 or −1.' },
      { sym: 'η', meaning: 'Step size nudging the line after each mistake.' },
    ],
    paramEffects: {
      lr: { low: 'Small cautious nudges.', high: 'Big aggressive jumps back and forth.' },
      epochs: { low: 'Leaves early mistakes unfixed.', high: 'Solves separable classes cleanly.' },
    },
    mistakes: [
      'Waiting for it to converge on overlapping moons or XOR — it loops forever!',
      'Expecting confidence percentages — a classic Perceptron only outputs hard Yes/No.',
    ],
  },
  cls_lda: {
    needsLabels: 'Yes',
    plainSummary: 'Linear Discriminant Analysis (LDA) summarizes each class as a bell-shaped cloud sharing the exact same spread (covariance Σ), then draws the cleanest straight Bayes line halfway between the two centers.',
    analogy: 'Assuming both boys’ and girls’ heights have the same bell-curve width and drawing the fair dividing line right between their averages.',
    storySteps: [
      'Find the mean center μ₀ and μ₁ of each class.',
      'Measure the pooled average spread Σ shared by both classes.',
      'Compute a log-Gaussian score for both clouds at every pixel.',
      'Color every pixel by whichever class has the higher likelihood.',
    ],
    howToReadGraph: 'Dashed ellipses show each class center & spread. Because both share Σ, the boundary between them is always a crisp straight line.',
    workedExample: {
      title: 'Equal spread, shifted centers',
      lines: [
        'Class 0 center: μ₀ = (−0.5, 0), Class 1 center: μ₁ = (+0.5, 0)',
        'Midpoint boundary sits cleanly at x = 0.0!',
      ],
      takeaway: 'LDA works surprisingly well even with tiny datasets because it shares covariance.',
    },
    formulaSymbols: [
      { sym: 'μₖ', meaning: 'Center point (average) of class k.' },
      { sym: 'Σ', meaning: 'Shared bell-curve spread matrix.' },
      { sym: 'πₖ', meaning: 'Starting share of class k in your data.' },
    ],
    paramEffects: {
      shrink: { low: 'Follows exact measured correlation.', high: 'Relaxes ellipse toward a simpler circle.' },
    },
    mistakes: [
      'Using LDA when one class is tiny and tight while the other spreads hugely wide (switch to QDA!).',
    ],
  },
  cls_qda: {
    needsLabels: 'Yes',
    plainSummary: 'Quadratic Discriminant Analysis (QDA) upgrades LDA by giving EVERY class its own custom covariance ellipse — letting the decision boundary bend into smooth curves, parabolas, or ovals.',
    analogy: 'Instead of requiring every team to stand inside identical hoops, each team gets a hoop shaped exactly like its own formation.',
    storySteps: [
      'Compute class centers μ₀ and μ₁.',
      'Measure a separate covariance ellipse Σ₀ and Σ₁ for each class.',
      'Score every (x, y) point against both tailored bell curves.',
      'Shade whichever ellipse explains each region better.',
    ],
    howToReadGraph: 'Compare the two dashed ellipses — notice how different sizes or tilts produce a gracefully curved boundary.',
    workedExample: {
      title: 'Narrow dot inside a wide ring',
      lines: [
        'Inner class variance = 0.04, outer class variance = 0.40',
        'A point close to center scores much higher under the tight inner bell curve!',
      ],
      takeaway: 'QDA handles curved density differences naturally without tuning a neural net.',
    },
    formulaSymbols: [
      { sym: 'Σₖ', meaning: 'Class k’s own private covariance ellipse.' },
      { sym: 'log|Σₖ|', meaning: 'Adjusts height so wider clouds don’t steal tight centers.' },
    ],
    paramEffects: {
      reg: { low: 'Sharp custom ellipses (risks overfitting tiny classes).', high: 'Smooths ellipses calmer and rounder.' },
    },
    mistakes: [
      'Fitting QDA with only 3–4 points in a class — covariance estimation explodes easily.',
    ],
  },
  cls_nb_gaussian: {
    needsLabels: 'Yes',
    plainSummary: 'Gaussian Naive Bayes assumes every feature behaves independently like its own simple bell curve inside each class. Even though that "naive" assumption is rarely 100% true, it runs lightning-fast and works great with tiny data.',
    analogy: 'Judging if a fruit is an apple by checking its weight bell curve and redness bell curve separately, then multiplying the odds together.',
    storySteps: [
      'Record the mean and variance of x and y separately for each class.',
      'Ignore diagonal tilt (assumes x and y don’t depend on each other).',
      'Multiply class probability by bell-curve likelihood along x and y.',
      'Pick the class with higher combined probability.',
    ],
    howToReadGraph: 'Notice the dashed ellipses always stay strictly upright (horizontal/vertical) — never tilted diagonally!',
    workedExample: {
      title: 'Independent odds multiply cleanly',
      lines: [
        'Given Class 1: P(x)=0.8, P(y)=0.5 → score = 0.8 × 0.5 = 0.40',
        'Given Class 0: P(x)=0.2, P(y)=0.6 → score = 0.2 × 0.6 = 0.12',
        'Class 1 wins easily (0.40 > 0.12)!',
      ],
      takeaway: 'Fastest probabilistic baseline to try first on any clean numeric table.',
    },
    formulaSymbols: [
      { sym: 'P(c|x)', meaning: 'Probability of class c after seeing clue x.' },
      { sym: 'N(μ, σ²)', meaning: 'Simple 1D bell curve along one feature axis.' },
    ],
    paramEffects: {
      smooth: { low: 'Tight sharp bell curves.', high: 'Adds gentle safety width so zero-variance never crashes.' },
    },
    mistakes: [
      'Expecting well-calibrated 99% probabilities when features are heavily correlated (it double-counts evidence!).',
    ],
  },
  cls_nb_multinomial: {
    needsLabels: 'Yes',
    plainSummary: 'Multinomial Naive Bayes counts how often each word appears in spam vs. normal emails. With Laplace smoothing (+α), even brand-new words never crash probabilities down to zero.',
    analogy: 'Tallying word stickers in two jars ("Spam" vs "Normal") and checking which jar holds more matching stickers for every word in a new email.',
    storySteps: [
      'Count how many times every vocabulary word appears in each class.',
      'Add Laplace smoothing α to every word count so zeros become tiny safe numbers.',
      'Compute log-odds ratio log(P(word|Spam) / P(word|Ham)).',
      'Add up word log-odds across a message to decide Spam or Normal.',
    ],
    howToReadGraph: 'Positive bars point strongly toward Spam ("free", "win"); negative bars point strongly toward Normal ("sql", "meeting").',
    workedExample: {
      title: 'Scoring word "free" with α = 1',
      lines: [
        'Appears 6× in Spam (total 16), 0× in Ham (total 19), vocab V=6',
        'P(free|Spam) = (6+1)/(16+6) = 0.32, P(free|Ham) = (0+1)/(19+6) = 0.04',
        'Ratio = 8× more likely in Spam!',
      ],
      takeaway: 'One tiny +α smoothing prevents a single unseen word from ruining the whole vote.',
    },
    formulaSymbols: [
      { sym: 'α', meaning: 'Laplace smoothing constant (usually 1.0).' },
      { sym: '|V|', meaning: 'Total unique words in your vocabulary.' },
    ],
    paramEffects: {
      alpha: { low: 'Rare words swing predictions violently.', high: 'Pulls every word gently toward neutral.' },
    },
    mistakes: [
      'Feeding negative scaled numbers (like z-scores) — Multinomial NB strictly requires non-negative counts!',
    ],
  },
  cls_nb_bernoulli: {
    needsLabels: 'Yes',
    plainSummary: 'Bernoulli Naive Bayes only asks a Yes/No question for every word: "Did this word show up at least once?" Unlike Multinomial NB, it doesn’t care whether you wrote "free" once or ten times — AND it notices missing words too.',
    analogy: 'A checklist with checkboxes: checked = 1, unchecked = 0. You care about presence/absence, not how thickly the checkmark was drawn.',
    storySteps: [
      'Turn every document into binary 1/0 flags (word present or absent).',
      'Estimate fraction of Spam vs. Ham docs containing each word (with +α).',
      'Multiply odds for present words AND absent words.',
      'Rank words by log-likelihood separation.',
    ],
    howToReadGraph: 'Each bar shows how strongly that word’s simple presence pushes the verdict toward Spam (+) or Ham (−).',
    workedExample: {
      title: 'Short tweet check',
      lines: [
        'Tweet: "win free win!" → binary flags: win=1, free=1, sql=0',
        'Counts each word just ONCE even though "win" appeared twice.',
      ],
      takeaway: 'Great for short messages where word repetition is rare or noisy.',
    },
    formulaSymbols: [
      { sym: 'xⱼ ∈ {0, 1}', meaning: 'Binary switch: 1 if word appears, 0 if absent.' },
      { sym: 'p_{cj}', meaning: 'Chance word j shows up in class c.' },
    ],
    paramEffects: {
      alpha: { low: 'Aggressive odds on small docs.', high: 'Calmer smoothed probabilities.' },
    },
    mistakes: [
      'Using Bernoulli on long essays where word frequency carries crucial meaning (use Multinomial NB).',
    ],
  },
  cls_knn: {
    needsLabels: 'Yes',
    plainSummary: 'KNN Classifier asks the k nearest labeled dots around a new spot to cast a majority vote. Small k creates wild jigsaw islands; larger k creates calm smooth neighborhoods.',
    analogy: 'Moving to a new street and guessing which sports team people cheer for by peeking at the flags on the 5 closest houses.',
    storySteps: [
      'Keep every labeled point in memory.',
      'Compute Euclidean distance from your query spot to every point.',
      'Select the k nearest neighbors.',
      'Return the fraction belonging to Class 1 (≥50% wins!).',
    ],
    howToReadGraph: 'Try k=1 (jagged pockets around single outliers) vs k=5 or k=9 (clean flowing boundary separating the moons!).',
    workedExample: {
      title: 'Vote with k = 5 neighbors',
      lines: [
        'Nearest 5 dots: [Class 1, Class 1, Class 0, Class 1, Class 0]',
        'Vote = 3/5 = 60% Class 1 → wins!',
      ],
      takeaway: 'Always pick odd k (3, 5, 7) on two-class tasks to avoid messy 50/50 ties.',
    },
    formulaSymbols: [
      { sym: 'k', meaning: 'Number of neighbors casting votes.' },
      { sym: 'mode', meaning: 'Whichever class appears most often.' },
    ],
    paramEffects: {
      k: { low: 'Chases individual noisy dots (high variance).', high: 'Blurs narrow curved shapes (high bias).' },
    },
    mistakes: [
      'Forgetting to scale columns — salary (0–100,000) will drown out age (0–100) in distance math!',
    ],
  },
  cls_svm_linear: {
    needsLabels: 'Yes',
    plainSummary: 'Linear SVM doesn’t settle for just ANY line that separates two classes — it hunts for the WIDEST possible street (margin) between them. Only the edge dots sitting right against the curb (Support Vectors) decide where the road sits.',
    analogy: 'Painting the center stripe right down the widest possible gap between two opposing parked cars so nobody accidentally clips a mirror.',
    storySteps: [
      'Test a separating line w·x + b = 0.',
      'Check hinge loss on every dot: safe points beyond margin ±1 pay zero penalty.',
      'Only dots inside the margin or on the wrong side push the line.',
      'Balance widest street (½‖w‖²) against penalty C for rule-breakers.',
    ],
    howToReadGraph: 'Dashed rings highlight the critical Support Vectors holding up the dividing line — moving far-away dots changes nothing!',
    workedExample: {
      title: 'Hinge margin check',
      lines: [
        'Dot A: y(w·x+b) = +2.4 ≥ 1 → completely safe (loss = 0)',
        'Dot B: y(w·x+b) = +0.4 < 1 → too close to curb! (loss = 0.6)',
      ],
      takeaway: 'Maximum margin gives strong real-world safety buffer on unseen data.',
    },
    formulaSymbols: [
      { sym: '½‖w‖²', meaning: 'Shrink this to widen the separating street.' },
      { sym: 'C', meaning: 'Strictness penalty on dots crossing the curb.' },
    ],
    paramEffects: {
      C: { low: 'Prefers a wide calm street even if 1–2 dots violate it.', high: 'Narrow strict street trying to get every single dot right.' },
      epochs: { low: 'Rough line position.', high: 'Settles cleanly on max-margin equilibrium.' },
    },
    mistakes: [
      'Forgetting feature scaling or applying Linear SVM directly to tangled concentric circles (use Kernel SVM!).',
    ],
  },
  cls_svm_kernel: {
    needsLabels: 'Yes',
    plainSummary: 'Kernel SVM uses the famous "RBF kernel trick" to wrap smooth flexible islands around non-linear shapes like moons, spirals, or concentric circles — without ever explicitly computing infinite extra columns!',
    analogy: 'Imagine red and blue marbles tangled on a flat table: lift the blue ones upward into 3D, slide a flat sheet between them, and look back down — it looks like a glowing magic ring!',
    storySteps: [
      'Measure radial similarity exp(−γ‖x − xᵢ‖²) between points.',
      'Only misclassified or margin points gain non-zero weight αᵢ (Support Vectors).',
      'Combine those weighted radial ripples into a smooth curvy landscape.',
      'Cut at 0 to separate nested circles or interlocking moons effortlessly.',
    ],
    howToReadGraph: 'Watch the dashed-ring Support Vectors trace the curve of the two moons while γ controls how tightly bubbles wrap each class.',
    workedExample: {
      title: 'RBF similarity with γ = 4',
      lines: [
        'Distance d = 0.0 (same spot) → similarity = exp(0) = 1.00',
        'Distance d = 0.5 → exp(−4 × 0.25) = 0.37',
        'Distance d = 1.0 → exp(−4 × 1.00) = 0.02 (barely felt)',
      ],
      takeaway: 'Every support vector radiates a soft local bump around itself.',
    },
    formulaSymbols: [
      { sym: 'γ', meaning: 'Controls how tight or wide each RBF bubble spreads.' },
      { sym: 'αᵢ', meaning: 'Weight carried by support vector i.' },
      { sym: 'C', meaning: 'Cap controlling how strongly one dot can pull.' },
    ],
    paramEffects: {
      gamma: { low: 'Broad smooth gentle curve.', high: 'Tiny polka-dot islands around individual points (overfits!).' },
      C: { low: 'Soft forgiving margin.', high: 'Hard strict boundary chasing outliers.' },
    },
    mistakes: [
      'Using gigantic γ and C together — you’ll get 100% training accuracy and awful test accuracy.',
    ],
  },
  cls_decision_tree: {
    needsLabels: 'Yes',
    plainSummary: 'A Classification Decision Tree splits your data with simple if/else rules (like x ≤ 0.15) to make every group as pure as possible. Switch Criterion right in the slider between CART (Gini), ID3 (Entropy), and C4.5 (Gain Ratio)!',
    analogy: 'Playing "Guess Who?" — asking "Does your character wear glasses?" first because it cleanly chops the board into pure groups fastest.',
    storySteps: [
      'Measure how mixed the current group’s labels are (Gini or Entropy).',
      'Test horizontal (y ≤ thr) and vertical (x ≤ thr) cuts across candidate points.',
      'Score purity improvement (or divide by SplitInfo for C4.5 Gain Ratio).',
      'Keep splitting left/right boxes until pure or reaching maxDepth.',
    ],
    howToReadGraph: 'Boundaries always look like crisp vertical and horizontal rectangle cuts matching the simple if/else rules.',
    workedExample: {
      title: 'Gini impurity of pure vs. mixed bag',
      lines: [
        '50% blue / 50% amber → Gini = 1 − (0.5² + 0.5²) = 0.50 (max messy)',
        '100% blue / 0% amber  → Gini = 1 − (1.0² + 0.0²) = 0.00 (perfect!)',
      ],
      takeaway: 'Every split tries to drive impurity down toward 0.00.',
    },
    formulaSymbols: [
      { sym: 'Gini', meaning: 'Chance a random item gets mislabeled if guessed by share.' },
      { sym: 'H', meaning: 'Entropy — how surprising/mixed the labels are in bits.' },
    ],
    paramEffects: {
      criterion: { low: 'CART Gini is fast & default.', high: 'C4.5 Gain Ratio avoids favoring splits with tons of tiny buckets.' },
      maxDepth: { low: 'Simple clean 1–2 rule overview.', high: 'Choppy tangled boxes memorizing noise.' },
    },
    mistakes: [
      'Thinking deeper trees are always better — past depth 4–6 on small data, trees memorize random quirks.',
    ],
  },
  cls_random_forest: {
    needsLabels: 'Yes',
    plainSummary: 'Random Forest combines dozens of Decision Trees — each given a slightly shuffled dataset AND a random subset of features at every split — so they disagree on mistakes and agree strongly on the true pattern.',
    analogy: 'A jury where every juror reads slightly different witness notes before voting; group consensus filters out individual biases.',
    storySteps: [
      'Bootstrap-sample training points randomly for each tree.',
      'Restrict each split to a random subset of axes (x or y).',
      'Train all trees independently in parallel.',
      'Average class probabilities across every tree for final verdict.',
    ],
    howToReadGraph: 'Compare against a single Decision Tree: Random Forest turns harsh rectangles into much smoother layered probability steps.',
    workedExample: {
      title: '4 trees voting on a moon point',
      lines: [
        'Probabilities: [0.8, 0.9, 0.4, 0.7]',
        'Average probability = (0.8+0.9+0.4+0.7)/4 = 0.70 → Class 1!',
      ],
      takeaway: 'Subspace randomness stops every tree from copying the exact same mistakes.',
    },
    formulaSymbols: [
      { sym: 'T', meaning: 'Total voting trees in the forest.' },
      { sym: 'Pₜ(c|x)', meaning: 'Class probability predicted by tree t.' },
    ],
    paramEffects: {
      nTrees: { low: 'Noisy uneven boundary.', high: 'Steady, reliable ensemble consensus.' },
      maxDepth: { low: 'Coarse rectangular patches.', high: 'Refined tight bends around moons.' },
    },
    mistakes: [
      'Expecting one giant tree to beat a forest of 50 modest trees — ensembles win almost every time on tables!',
    ],
  },

  // ── ENSEMBLE METHODS (11) ─────────────────────────────────────────────────
  ens_bagging: {
    needsLabels: 'Yes',
    plainSummary: 'Bagging (Bootstrap Aggregating) cures nervous, unstable models by training many copies on shuffled bootstrap samples and letting them vote. Unlike Random Forest, every tree still sees ALL features at every split.',
    analogy: 'Cooking the same recipe 10 times with slightly different handfuls of ingredients and averaging the taste score.',
    storySteps: [
      'Create B random datasets by sampling your rows with replacement.',
      'Fit a full-feature Decision Tree on each bootstrap copy.',
      'Collect every tree’s probability prediction.',
      'Average them to slash variance without increasing bias.',
    ],
    howToReadGraph: 'Watch the jagged single-tree corners soften cleanly as Learners count climbs.',
    workedExample: {
      title: 'Why sampling leaves ~37% out',
      lines: [
        'With n=10 rows picked with replacement, each row has ~35% chance to stay out (OOB).',
        'Those leftover rows double as a free built-in validation check!',
      ],
      takeaway: 'Parallel averaging makes high-variance trees calm and dependable.',
    },
    formulaSymbols: [
      { sym: 'B', meaning: 'Number of bootstrap copies trained in parallel.' },
      { sym: 'f_b(x)', meaning: 'Prediction from copy b.' },
    ],
    paramEffects: {
      nTrees: { low: 'Still sensitive to sample luck.', high: 'Rock-solid steady boundary.' },
      maxDepth: { low: 'Simpler base trees.', high: 'Richer trees where bagging helps most.' },
    },
    mistakes: [
      'Applying bagging to already ultra-stable models like plain Linear Regression (barely changes anything!).',
    ],
  },
  ens_random_forest: {
    needsLabels: 'Yes',
    plainSummary: 'The ensemble form of Random Forest adds feature-subset randomness on top of Bagging. If one feature is super strong, Bagged Trees all copy it identically — Random Forest forces trees to explore weaker helpful clues too!',
    analogy: 'Banning the team captain from shooting every ball in practice so the other players build real scoring skills too.',
    storySteps: [
      'Bootstrap a fresh dataset copy for tree b.',
      'At every split, hide some features and only search the random subset.',
      'Grow diverse decorrelated trees.',
      'Average all predictions together.',
    ],
    howToReadGraph: 'Compare against Bagged Trees — notice slightly smoother transitions along diagonal edges.',
    workedExample: {
      title: 'Correlation drops ensemble error',
      lines: [
        '10 identical trees with 80% accuracy still get 80%.',
        '10 diverse trees with 75% accuracy often jump past 88% when averaged!',
      ],
      takeaway: 'Diversity beats raw individual strength in ensembles.',
    },
    formulaSymbols: [
      { sym: '√p', meaning: 'Typical random subset of features inspected per split.' },
    ],
    paramEffects: {
      nTrees: { low: 'Higher random variance.', high: 'Calmer probability surface.' },
      maxDepth: { low: 'Under-splits complex curves.', high: 'Carves clean moons sharply.' },
    },
    mistakes: [
      'Forgetting that adding more trees never overfits a Random Forest — it just plateaus cleanly!',
    ],
  },
  ens_extra_trees: {
    needsLabels: 'Yes',
    plainSummary: 'Extra Trees (Extremely Randomized Trees) skips hunting for the single "best" split cutoff and picks random cut thresholds instead! That makes it dramatically faster AND often smoother on noisy tabular data.',
    analogy: 'Cutting a sandwich with quick blind chops instead of measuring every millimeter with calipers — averaged across 20 tries, the boundary comes out surprisingly smooth.',
    storySteps: [
      'Pick a random axis (x or y).',
      'Draw a random threshold straight from Uniform(min, max).',
      'Assign average class share to left & right halves.',
      'Average many randomized trees together.',
    ],
    howToReadGraph: 'Notice the crisp quilt-like soft shading emerging across the canvas as random splits blend smoothly.',
    workedExample: {
      title: '10× less split work',
      lines: [
        'Normal tree checks 100 candidate cuts per feature.',
        'Extra Trees checks just 1 random cut — super fast on huge tables!',
      ],
      takeaway: 'Try Extra Trees when Random Forest feels slow or slightly overfit.',
    },
    formulaSymbols: [
      { sym: 'thr', meaning: 'Randomly chosen split threshold inside feature bounds.' },
    ],
    paramEffects: {
      nTrees: { low: 'Patchy uneven quilt.', high: 'Velvety smooth probability map.' },
    },
    mistakes: [
      'Expecting tiny ensembles (4 trees) to look sharp — randomness needs enough trees to average cleanly.',
    ],
  },
  ens_adaboost: {
    needsLabels: 'Yes',
    plainSummary: 'AdaBoost builds tiny 1-split stumps in a chain. After every round, it turns up the volume (weight) on the exact dots the last stump got wrong — forcing the next stump to obsess over those hard cases.',
    analogy: 'Making a playlist where songs you keep forgetting automatically play twice as often until you finally memorize the lyrics.',
    storySteps: [
      'Give every training dot equal starting weight 1/n.',
      'Fit the best simple stump minimizing weighted mistakes.',
      'Reward accurate stumps with larger vote weight αₜ.',
      'Boost weights on missed dots, shrink easy dots, and repeat.',
    ],
    howToReadGraph: 'Watch the boundary sharpen around stubborn curved moon dots as boosting rounds climb from 1 → 12.',
    workedExample: {
      title: 'Stump vote weight α',
      lines: [
        'Error e = 0.10 (90% right) → α = 0.5 × ln(0.9/0.1) = +1.10 (loud vote!)',
        'Error e = 0.45 (barely guessing) → α = +0.10 (whisper vote)',
      ],
      takeaway: 'Smart stumps speak louder than lucky weak stumps.',
    },
    formulaSymbols: [
      { sym: 'αₜ', meaning: 'Voting loudness of stump t.' },
      { sym: 'eₜ', meaning: 'Weighted mistake rate in round t.' },
      { sym: 'wᵢ', meaning: 'Importance weight currently placed on dot i.' },
    ],
    paramEffects: {
      nRounds: { low: 'Simple boxy cross cuts.', high: 'Tight adaptive staircase hugging moons.' },
      lr: { low: 'Gentle careful steps.', high: 'Aggressive swings on hard dots.' },
    },
    mistakes: [
      'Running AdaBoost on data with mislabeled outliers — their weights explode as AdaBoost desperately tries to fit mistakes!',
    ],
  },
  ens_gbm: {
    needsLabels: 'Yes',
    plainSummary: 'Gradient Boosting Machine (GBM) generalizes AdaBoost to ANY smooth loss function by fitting each new shallow tree directly to the negative gradient (error slope) of the current model.',
    analogy: 'Hiking downhill in thick fog: every new tree points a tiny step in the steepest downward direction of error.',
    storySteps: [
      'Start with flat base log-odds predictions F₀.',
      'Compute gradient gᵢ = actual − probability at every dot.',
      'Fit a shallow tree to approximate those gradient arrows.',
      'Take step F ← F + η × tree and watch classification error drop.',
    ],
    howToReadGraph: 'Each step shifts color intensity smoothly as residual mistakes get corrected round by round.',
    workedExample: {
      title: 'Log-loss gradient sign',
      lines: [
        'True label = 1, current prob = 0.2 → gradient = +0.8 (push UP strongly!)',
        'True label = 1, current prob = 0.9 → gradient = +0.1 (tiny nudge)',
      ],
      takeaway: 'Big mistakes automatically get the loudest corrective gradients.',
    },
    formulaSymbols: [
      { sym: 'Fₘ', meaning: 'Cumulative score after m boosting trees.' },
      { sym: 'η', meaning: 'Learning rate controlling step size.' },
    ],
    paramEffects: {
      nRounds: { low: 'Leaves curved edge rough.', high: 'Very tight fit — watch for overfitting.' },
      lr: { low: 'Smooth robust convergence.', high: 'Fast but prone to overshoot.' },
    },
    mistakes: [
      'Leaving learning rate at 1.0 — always pair small η (0.05–0.2) with more rounds.',
    ],
  },
  ens_xgboost: {
    needsLabels: 'Yes',
    plainSummary: 'XGBoost supercharges Gradient Boosting by using BOTH the slope (1st derivative g) AND the curvature (2nd derivative h) plus an L2 penalty λ on leaf scores — making trees smarter, faster, and far harder to overfit.',
    analogy: 'Driving downhill with both a speedometer (gradient) AND brakes (curvature + L2 damping) so you glide fast without flying off curves.',
    storySteps: [
      'Compute gradient g = p − y and curvature h = p(1−p) for every row.',
      'Score candidate splits using regularized gain formula.',
      'Assign each leaf its exact Newton-optimal value −G / (H + λ).',
      'Add η × leaf to the running log-odds score.',
    ],
    howToReadGraph: 'Notice smooth disciplined borders — L2 damping keeps confident regions calm instead of extreme.',
    workedExample: {
      title: 'Regularized leaf value',
      lines: [
        'Sum gradients G = −4, Hessians H = 3, penalty λ = 1',
        'Optimal leaf = −(−4) / (3 + 1) = +1.0 (damped cleanly!)',
      ],
      takeaway: 'Without λ, tiny leaves with 1 row could produce wild gigantic scores.',
    },
    formulaSymbols: [
      { sym: 'G', meaning: 'Sum of gradients inside a leaf.' },
      { sym: 'H', meaning: 'Sum of curvatures (confidence weights).' },
      { sym: 'λ', meaning: 'L2 shrinkage preventing extreme leaf scores.' },
    ],
    paramEffects: {
      nRounds: { low: 'Gentle baseline.', high: 'High-accuracy curved fit.' },
      lr: { low: 'Safe refined steps.', high: 'Quick aggressive convergence.' },
    },
    mistakes: [
      'Skipping cross-validation / early stopping — XGBoost easily memorizes training quirks on small datasets.',
    ],
  },
  ens_lightgbm: {
    needsLabels: 'Yes',
    plainSummary: 'LightGBM speeds up boosting dramatically by bucketing continuous numbers into fast histograms (bins) and growing trees leaf-wise (splitting whichever single leaf shrinks loss most) instead of level-by-level.',
    analogy: 'Instead of sorting 1 million coins by exact micron, drop them into 256 labeled jars — finding the best cut takes milliseconds!',
    storySteps: [
      'Quantize continuous clues into discrete histogram bins.',
      'Pick the single leaf giving the highest error reduction right now.',
      'Split that leaf using fast bin sums.',
      'Repeat until num_leaves budget is reached.',
    ],
    howToReadGraph: 'Rapidly sharpens boundary pockets where errors cluster most.',
    workedExample: {
      title: 'Why histograms are blazing fast',
      lines: [
        'Checking 1,000,000 unique prices = 1,000,000 checks.',
        'Bucketing into 64 bins = just 64 checks (15,000× fewer!)',
      ],
      takeaway: 'LightGBM is the speed king on massive real-world tables.',
    },
    formulaSymbols: [
      { sym: 'ΔLoss', meaning: 'Error drop achieved by splitting the best histogram bin.' },
    ],
    paramEffects: {
      nRounds: { low: 'Fast rough pass.', high: 'Sharp refined boundary.' },
      lr: { low: 'Conservative steady updates.', high: 'Quick sharp steps.' },
    },
    mistakes: [
      'Running deep leaf-wise trees on tiny datasets (<500 rows) — it overfits much faster than level-wise trees!',
    ],
  },
  ens_catboost: {
    needsLabels: 'Yes',
    plainSummary: 'CatBoost grows symmetric "oblivious" trees where EVERY node at the same depth asks the exact same question! That tidy symmetry acts like powerful natural regularization and runs super fast at prediction time.',
    analogy: 'Using one clean checklist sheet for everyone (same question #1, same question #2) instead of giving every person a chaotic custom flowchart.',
    storySteps: [
      'At depth d, pick the single split rule helping ALL current leaves together.',
      'Apply that shared rule evenly across the whole tree level.',
      'Repeat for depths 1 … D forming a balanced 2^D table.',
      'Blend tree score with shrinkage η.',
    ],
    howToReadGraph: 'Symmetric cuts yield clean rectangular blocks that resist random outlier pokes.',
    workedExample: {
      title: 'Why oblivious trees are fast',
      lines: [
        'Depth 4 symmetric tree = just 4 yes/no bits → instant array lookup!',
      ],
      takeaway: 'Great strong defaults, especially when your table has lots of category columns.',
    },
    formulaSymbols: [
      { sym: 'd', meaning: 'Tree depth — 1 shared split rule per level.' },
    ],
    paramEffects: {
      nRounds: { low: 'Coarse balanced grid.', high: 'Smooth layered consensus.' },
      lr: { low: 'Steady safe updates.', high: 'Stronger per-tree weight.' },
    },
    mistakes: [
      'Over-tuning depth past 8 — memory doubles every level (2^d leaves).',
    ],
  },
  ens_voting: {
    needsLabels: 'Yes',
    plainSummary: 'Voting Ensemble puts three totally different model brains in a room — Logistic Regression, Decision Tree, and KNN — and lets them vote! Soft voting averages their confidence percentages; Hard voting counts plain 1-vs-0 hands.',
    analogy: 'Consulting a cardiologist, a radiologist, and a GP on one case — diverse viewpoints catch blind spots any single specialist misses.',
    storySteps: [
      'Train Base 1: Logistic Regression (smooth straight line).',
      'Train Base 2: Decision Tree (boxy rules).',
      'Train Base 3: KNN (local neighborhood votes).',
      'Combine via Soft average or Hard majority vote.',
    ],
    howToReadGraph: 'Step 1 → 2 → 3 → 4 to watch each individual model’s weakness get patched over by the final combined boundary!',
    workedExample: {
      title: 'Soft vs. Hard vote difference',
      lines: [
        'Models predict Class 1 probs: [0.45, 0.45, 0.99]',
        'Hard vote: NO, NO, YES → Class 0 wins (ignores 99% certainty!)',
        'Soft vote: avg = 0.63 → Class 1 wins!',
      ],
      takeaway: 'Soft voting almost always beats Hard voting when probabilities are calibrated.',
    },
    formulaSymbols: [
      { sym: 'p₁, p₂, p₃', meaning: 'Class probabilities from each diverse model.' },
      { sym: 'mode', meaning: 'Most frequent hard label vote.' },
    ],
    paramEffects: {
      hardVote: { low: 'Soft probability average (smoother, respects confidence).', high: 'Hard 2-of-3 majority vote.' },
    },
    mistakes: [
      'Voting 3 nearly identical models (e.g., 3 Logistic Regressions) — diversity is what creates the magic!',
    ],
  },
  ens_stacking: {
    needsLabels: 'Yes',
    plainSummary: 'Stacking takes Voting one step further: instead of averaging all base models equally, it trains a smart Stage-2 "judge" (meta-learner) to learn WHEN to trust Logistic vs. Tree vs. KNN!',
    analogy: 'A newspaper editor who learns over time to trust the finance reporter on stock news and the weather reporter on storms.',
    storySteps: [
      'Generate out-of-fold predictions from Logistic, Tree, and KNN.',
      'Stack those 3 predictions as brand-new columns.',
      'Train a simple meta-learner (usually Logistic Regression) on top.',
      'Predict using the learned trust weights.',
    ],
    howToReadGraph: 'Compare Step 4 against Steps 1–3 — the meta-learner smoothly keeps the strongest curvature from each base brain.',
    workedExample: {
      title: 'Meta-learner columns',
      lines: [
        'For row i: [LR=0.3, DT=0.8, KNN=0.9] → True=1',
        'Meta-learner discovers DT & KNN are sharper here and up-weights them!',
      ],
      takeaway: 'Always train the meta-learner on OUT-OF-FOLD predictions to prevent cheating.',
    },
    formulaSymbols: [
      { sym: 'g_meta', meaning: 'Stage-2 judge combining base predictions.' },
    ],
    paramEffects: {
      nFolds: { low: 'Coarser out-of-fold estimates.', high: 'Cleaner unbiased meta features.' },
    },
    mistakes: [
      'Training the meta-learner on in-sample predictions — it blindly worships whichever base model overfit most!',
    ],
  },
  ens_blending: {
    needsLabels: 'Yes',
    plainSummary: 'Blending is Stacking’s simpler cousin: hold out a clean validation slice, fit all base models on the rest, and combine them with clean fixed weights (here 25% Logistic + 35% Tree + 40% KNN).',
    analogy: 'Mixing a smoothie with explicit spoon ratios (¼ banana, ⅓ berry, ⅖ yogurt) tasted once on a fresh spoon.',
    storySteps: [
      'Fit Logistic Regression, Decision Tree, and KNN.',
      'Multiply each prediction by its assigned weight.',
      'Sum weights (0.25 + 0.35 + 0.40 = 1.00).',
      'Inspect how the weighted blend beats each standalone piece.',
    ],
    howToReadGraph: 'Watch the final step merge smooth linear stability with curved local detail.',
    workedExample: {
      title: 'Weighted blend calculation',
      lines: [
        'LR=0.20, DT=0.70, KNN=0.90',
        'Blend = 0.25(0.20) + 0.35(0.70) + 0.40(0.90) = 0.655 → Class 1!',
      ],
      takeaway: 'Easy, transparent, and hard to leak data if tuned on a separate holdout slice.',
    },
    formulaSymbols: [
      { sym: '0.25, 0.35, 0.40', meaning: 'Mixing weights summing to 1.0.' },
    ],
    paramEffects: {
      wKnn: { low: 'Relies more on straight linear & tree cuts.', high: 'Bends tightly with local KNN shapes.' },
    },
    mistakes: [
      'Choosing weights directly on the test set instead of a dedicated validation holdout.',
    ],
  },
};
