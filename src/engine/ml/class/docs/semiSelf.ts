/**
 * src/engine/ml/class/docs/semiSelf.ts — Beginner-First Docs for Semi-Supervised (3) & Self-Supervised (5)
 */

import type { MlAlgoDoc } from './types';

export const SEMI_SELF_DOCS: Record<string, MlAlgoDoc> = {
  semi_self_training: {
    needsLabels: 'Few',
    plainSummary: 'Self-Training starts with just a tiny handful of labeled examples (6 dots!) and trains a classifier. Whenever it feels super confident about an unlabeled dot (≥ τ), it trusts its own guess, labels that dot ("pseudo-label"), and learns from it in the next round!',
    analogy: 'Doing a jigsaw puzzle by placing the 6 obvious corner pieces first, then locking in pieces you are 95% sure match, making the rest easier every round.',
    storySteps: [
      'Train initially using only the 6 labeled seed points.',
      'Score every remaining unlabeled dot for class confidence.',
      'Promote dots scoring ≥ threshold τ into temporary pseudo-labels.',
      'Re-run rounds until almost the entire map is labeled.',
    ],
    howToReadGraph: 'Solid bright dots are known/confident labels; semi-transparent dots are newly added pseudo-labels; red dots remain unlabeled.',
    workedExample: {
      title: 'Threshold τ = 0.72 decision',
      lines: [
        'Dot A: P(blue) = 0.89 ≥ 0.72 → promoted to pseudo-blue!',
        'Dot B: P(blue) = 0.56 < 0.72 → left unlabeled for now.',
      ],
      takeaway: 'Saves huge human labeling costs when unlabeled data is abundant.',
    },
    formulaSymbols: [
      { sym: 'τ', meaning: 'Minimum confidence required before trusting a pseudo-label.' },
      { sym: 'L', meaning: 'Growing pool of labeled + pseudo-labeled points.' },
    ],
    paramEffects: {
      threshold: { low: 'Labels fast, but risks locking in early mistakes!', high: 'Very cautious — slower growth, cleaner accuracy.' },
    },
    mistakes: [
      'Setting τ too low so one wrong confident guess snowballs ("confirmation bias")!',
    ],
  },
  semi_co_training: {
    needsLabels: 'Few',
    plainSummary: 'Co-Training uses TWO different viewpoints of the same data — View A labels the easiest unlabeled dots for View B, and View B returns the favor for View A, keeping each other honest!',
    analogy: 'Two study partners reading different textbooks on the same topic and quizzing each other to fill in missing notes.',
    storySteps: [
      'Split clues into two distinct views (e.g. text vs. metadata, or x-axis vs. isotropic).',
      'Round 1: View A predicts confident pseudo-labels and shares them with View B.',
      'Round 2: View B adds its own confident picks back to View A.',
      'Watch coverage and agreement climb together across alternating rounds.',
    ],
    howToReadGraph: 'Each step alternates distance weighting view — watch the red unlabeled dots steadily turn into soft blue/amber pseudo-labels.',
    workedExample: {
      title: 'Webpage classification example',
      lines: [
        'View A reads page text; View B reads link anchor text pointing to the page.',
        'Both views independently confirm "University page" → high trust!',
      ],
      takeaway: 'Two genuinely different views reduce blind-spot echo chambers.',
    },
    formulaSymbols: [
      { sym: 'View A / B', meaning: 'Two complementary perspectives taking turns labeling.' },
    ],
    paramEffects: {
      threshold: { low: 'Aggressive cross-labeling.', high: 'Conservative verified labels only.' },
    },
    mistakes: [
      'Using two identical copies of the same features — Co-Training loses all benefit without diversity!',
    ],
  },
  semi_label_prop: {
    needsLabels: 'Few',
    plainSummary: 'Label Propagation connects all dots into a similarity web and lets the 6 known seed colors literally bleed/diffuse smoothly along nearby edges until connected clusters share the same color!',
    analogy: 'Dropping 3 drops of blue ink on one side of a sponge and 3 drops of amber ink on the other — ink spreads smoothly into matching pockets.',
    storySteps: [
      'Connect nearby dots with strong RBF similarity weights.',
      'Clamp the 6 true seed dots to their known colors.',
      'Each round, every unlabeled dot absorbs the weighted average color of its neighbors.',
      'Stop once colors settle smoothly across connected moons or clusters.',
    ],
    howToReadGraph: 'Watch the color wave expand outward from the initial 6 dots across dense curved chains!',
    workedExample: {
      title: 'Neighbor diffusion',
      lines: [
        'Unlabeled dot near 3 blue neighbors (weights 0.9) and 1 far amber (0.1)',
        'Blue share = 0.9 / (0.9 + 0.1) = 90% → adopts blue!',
      ],
      takeaway: 'Shines whenever connected shapes share the same true label.',
    },
    formulaSymbols: [
      { sym: 'T', meaning: 'Normalized neighbor transition matrix carrying color.' },
      { sym: 'α', meaning: 'Balance between trusting neighbors vs. initial clamped labels.' },
    ],
    paramEffects: {
      threshold: { low: 'Diffuses quickly across sparse gaps.', high: 'Spreads strictly inside tight dense clusters.' },
    },
    mistakes: [
      'Letting noisy outlier dots build a bridge directly connecting two opposing classes.',
    ],
  },
  self_simclr: {
    needsLabels: 'Self',
    plainSummary: 'SimCLR learns rich embeddings with ZERO human labels by playing a matching game: take one photo, make two augmented versions (crop + tint), and train the encoder to pull those matching twins together while pushing strangers apart on a unit circle!',
    analogy: 'Recognizing your friend whether they wear sunglasses or a winter hat, while instantly telling them apart from strangers in a crowd.',
    storySteps: [
      'Create two augmented views (solid & faded dot of the same color) per item.',
      'Project both views onto the unit circle.',
      'Compute InfoNCE contrastive loss rewarding close matching twins and penalizing close strangers.',
      'Watch same-color pairs zip tightly together around the circle!',
    ],
    howToReadGraph: 'Matching solid + faded dots of the same color glide closer together step-by-step around the dashed unit circle.',
    workedExample: {
      title: 'InfoNCE temperature τ',
      lines: [
        'Twin similarity = 0.9, stranger avg = 0.2',
        'At τ = 0.2: exp(4.5) = 90 vs exp(1.0) = 2.7 → strong pull!',
      ],
      takeaway: 'Contrastive learning powers modern label-free vision and audio models.',
    },
    formulaSymbols: [
      { sym: 'sim⁺', meaning: 'Dot-product similarity between two matching views.' },
      { sym: 'τ', meaning: 'Temperature controlling how sharply hard negatives get pushed.' },
    ],
    paramEffects: {
      temperature: { low: 'Obsesses harshly over nearest tough strangers.', high: 'Softer gentler spreading around the circle.' },
    },
    mistakes: [
      'Training SimCLR with tiny batch sizes (only 4 negatives) — use MoCo’s queue when GPU memory is small.',
    ],
  },
  self_moco: {
    needsLabels: 'Self',
    plainSummary: 'MoCo (Momentum Contrast) solves SimCLR’s huge-batch problem by keeping a slow-moving copy of its encoder (momentum update) plus a rolling dictionary queue of thousands of past negatives!',
    analogy: 'Studying flashcards against a big steady library wall of old cards instead of needing to buy 10,000 fresh cards at once.',
    storySteps: [
      'Encode current query view with the fast query encoder θ_q.',
      'Encode matching key view with the smooth momentum encoder θ_k.',
      'Score twin match against a large queue of stored negative keys.',
      'Slowly blend θ_k ← m·θ_k + (1−m)·θ_q so the key space stays consistent.',
    ],
    howToReadGraph: 'Positive query/key pairs tighten smoothly onto matching spots around the unit circle as InfoNCE drops.',
    workedExample: {
      title: 'Momentum blend with m = 0.999',
      lines: [
        'θ_k keeps 99.9% of its steady self and absorbs only 0.1% of the latest θ_q.',
      ],
      takeaway: 'Smooth slow updates keep thousands of old queued vectors comparable!',
    },
    formulaSymbols: [
      { sym: 'm', meaning: 'Momentum smoothing factor (usually 0.99–0.999).' },
      { sym: 'K_queue', meaning: 'Size of the rolling negative dictionary.' },
    ],
    paramEffects: {
      temperature: { low: 'Sharp contrastive separation.', high: 'Softer relaxed pull.' },
    },
    mistakes: [
      'Updating key weights directly with SGD instead of momentum — old queue vectors turn stale and misaligned.',
    ],
  },
  self_bert_mlm: {
    needsLabels: 'Self',
    plainSummary: 'BERT pretrains by playing "fill in the blank": hide one word as [MASK] inside a sentence, read ALL words to BOTH the left AND right with full self-attention, and guess the hidden word!',
    analogy: 'Reading "The local [BLANK] model learns fast" — peeking both backward AND forward immediately hints at "SQL" or "language".',
    storySteps: [
      'Replace a chosen word with the special token [MASK].',
      'Compute full bidirectional self-attention across every token pair.',
      'Combine context clues from left AND right neighbors.',
      'Predict softmax probabilities for the missing word.',
    ],
    howToReadGraph: 'Step 1 shows the rounded attention heatmap (brighter = stronger focus). Step 2 shows top candidate probabilities filling [MASK].',
    workedExample: {
      title: 'Bidirectional clue power',
      lines: [
        'Sentence: "I deposited cash at the [MASK] before it closed."',
        '"cash" (left) + "closed" (right) → top guess: "bank" (91%)!',
      ],
      takeaway: 'Reading both directions makes BERT unbeatable for search, NER, and tagging.',
    },
    formulaSymbols: [
      { sym: 'x_{\\M}', meaning: 'All visible unmasked words surrounding the blank.' },
    ],
    paramEffects: {
      maskPos: { low: 'Hides early word in the sentence.', high: 'Hides later word near the end.' },
    },
    mistakes: [
      'Trying to use BERT directly to write long stories — it was trained to fill blanks, not generate forward.',
    ],
  },
  self_gpt_causal: {
    needsLabels: 'Self',
    plainSummary: 'GPT pretrains by playing "predict the next word": hide EVERYTHING to the right using a strict triangular causal mask so each token can only look backward, never peek at the future!',
    analogy: 'Writing a sentence blindfolded to future pages — you can only read what you already typed to pick the very next word.',
    storySteps: [
      'Apply an upper-triangular −∞ mask blocking all future positions j > i.',
      'Run softmax so future attention cells drop strictly to 0.00.',
      'Aggregate past context left-to-right.',
      'Output next-token probabilities for the final word.',
    ],
    howToReadGraph: 'Notice the crisp dark zero triangle in the top-right half of the heatmap — zero future peeking allowed!',
    workedExample: {
      title: 'Why causal mask enables generation',
      lines: [
        '"The local" → predicts "SQL"',
        '"The local SQL" → predicts "model"',
        '"The local SQL model" → predicts "learns"...',
      ],
      takeaway: 'Every single sentence becomes dozens of free self-supervised training examples!',
    },
    formulaSymbols: [
      { sym: 'x_{<t}', meaning: 'Strictly past tokens typed before position t.' },
    ],
    paramEffects: {
      maskPos: { low: 'Highlights early context window.', high: 'Focuses deeper sequence history.' },
    },
    mistakes: [
      'Forgetting the causal mask during training — the model trivially copies the answer right next to it and learns nothing!',
    ],
  },
  self_mae: {
    needsLabels: 'Self',
    plainSummary: 'Masked Autoencoder (MAE) applies BERT’s blank-filling trick to IMAGES: randomly hide 65–75% of the pixel patches, feed only visible patches into the encoder, and train a decoder to repaint the missing pieces!',
    analogy: 'Covering 2/3 of a photo with sticky notes and challenging an artist to paint the hidden stripes, curves, and corners cleanly back.',
    storySteps: [
      'Randomly hide maskRatio fraction of the 12×12 image patches.',
      'Feed only visible unmasked pixels to the encoder.',
      'Decoder fills missing spots step-by-step using surrounding visible context.',
      'Measure reconstruction MSE strictly on the hidden pixels.',
    ],
    howToReadGraph: 'Left grid is the input digit with dashed hidden cells; right grid paints the live reconstruction improving across decoder passes!',
    workedExample: {
      title: 'Why hide so much (65–75%)?',
      lines: [
        'Hide only 5% → model just copies the neighbor pixel blindly.',
        'Hide 70% → model MUST understand true shape ("this is a curve of digit 3!").',
      ],
      takeaway: 'High masking forces real visual understanding AND speeds up encoder training 3×!',
    },
    formulaSymbols: [
      { sym: 'x_vis', meaning: 'Small unmasked subset of visible patches.' },
      { sym: 'MSE', meaning: 'Squared pixel gap between true hidden patches and guesses.' },
    ],
    paramEffects: {
      maskRatio: { low: 'Easy neighbor copying — weaker features.', high: 'Hard exciting shape guessing — richer representation.' },
    },
    mistakes: [
      'Using low mask ratio (10%) like text — images have tons of redundant neighbor pixels so low masking cheats!',
    ],
  },
};
