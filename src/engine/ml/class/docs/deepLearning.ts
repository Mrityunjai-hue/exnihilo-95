/**
 * src/engine/ml/class/docs/deepLearning.ts — Beginner-First Docs for All 20 Deep Learning Algorithms
 */

import type { MlAlgoDoc } from './types';

export const DL_DOCS: Record<string, MlAlgoDoc> = {
  dl_mlp: {
    needsLabels: 'Yes',
    plainSummary: 'A Multi-Layer Perceptron (MLP) stacks layers of tiny smooth math units (neurons) that bend straight lines together via tanh curves — letting a real neural net learn curved moons and XOR effortlessly through backpropagation!',
    analogy: 'Combining several bent flexible hinges together to sculpt any smooth curved fence around tricky flowerbeds.',
    storySteps: [
      'Multiply input (x, y) by hidden weights W₁ and pass through tanh to bend space.',
      'Combine hidden activations with output weights W₂ and sigmoid into probability p.',
      'Measure Binary Cross-Entropy loss against true labels.',
      'Backpropagate error gradients backward through every weight and repeat epochs!',
    ],
    howToReadGraph: 'Watch the straight wash smoothly warp into curved islands cleanly slicing moons or XOR as Loss falls and Accuracy climbs.',
    workedExample: {
      title: 'One forward neuron pass',
      lines: [
        'Input (0.5, −0.5), w=(1.2, −0.8), b=0 → z = 0.6 + 0.4 = +1.0',
        'Activation h = tanh(1.0) = +0.76 (smoothly squashed between −1 and +1!)',
      ],
      takeaway: 'Without non-linear tanh/ReLU, 100 stacked layers collapse back into 1 straight line.',
    },
    formulaSymbols: [
      { sym: 'tanh', meaning: 'Smooth S-curve bending inputs into [−1, +1].' },
      { sym: 'σ', meaning: 'Sigmoid turning final score into 0–1 probability.' },
    ],
    paramEffects: {
      hidden: { low: '2 units can only make simple bands.', high: '6–8 units carve silky nonlinear loops.' },
      lr: { low: 'Slow smooth training.', high: 'Fast but can overshoot & oscillate.' },
    },
    mistakes: [
      'Forgetting activation functions between linear layers — loses all curve-bending power!',
    ],
  },
  dl_lenet: {
    needsLabels: 'Yes',
    plainSummary: 'LeNet-5 (1998) pioneered Convolutional Neural Networks for reading postal digits! It slides tiny pattern-matching filters across an image to spot vertical edges, horizontal strokes, and curves automatically.',
    analogy: 'Holding a tiny magnifying stencil across every patch of a hand-drawn "3" and lighting up a bulb wherever the ink matches the stencil.',
    storySteps: [
      'Load the 12×12 input digit grid (click any pixel to draw your own!).',
      'Slide a 3×3 edge-detecting kernel across every interior pixel.',
      'Pass sums through ReLU = max(0, sum) keeping only strong positive matches.',
      'Summarize edges into pooled bars ready for final classification.',
    ],
    howToReadGraph: 'Left grid is your raw digit (click to paint!). Right grid shows bright pixels wherever your chosen filter fired strongly.',
    workedExample: {
      title: 'Vertical edge filter [-1, 0, +1]',
      lines: [
        'Uniform bright patch [1,1,1] → −1 + 0 + 1 = 0 (ignores flat areas!)',
        'Sharp edge [0,0,1] → 0 + 0 + 1 = +1 (lights up brightly!)',
      ],
      takeaway: 'Same tiny filter works everywhere — saves millions of parameters!',
    },
    formulaSymbols: [
      { sym: 'img * K', meaning: 'Sliding dot-product convolution matching kernel K.' },
      { sym: 'ReLU', meaning: 'Keeps positive detections, zeroes negatives.' },
    ],
    paramEffects: {
      kernel: { low: 'Vertical Edge highlights left/right strokes.', high: 'Laplacian highlights sharp corners & outlines.' },
    },
    mistakes: [
      'Flattening images straight into a giant MLP — throws away neighboring pixel geometry!',
    ],
  },
  dl_alexnet: {
    needsLabels: 'Yes',
    plainSummary: 'AlexNet (2012) kicked off the modern deep learning revolution by proving big GPU CNNs using ReLU activations + Dropout beat hand-engineered vision rules by a mile on ImageNet!',
    analogy: 'Upgrading a bicycle courier to a highway sports car: ReLU lets gradients zip fast without stalling, and Dropout keeps teams from getting lazy.',
    storySteps: [
      'Inspect the 12×12 input pixel tensor.',
      'Run convolution + fast ReLU clipping negative responses to 0.',
      'Apply conceptual pooling summarizing key edge channels.',
    ],
    howToReadGraph: 'Notice bright positive activations survive ReLU cleanly while dark zeros represent suppressed background pixels.',
    workedExample: {
      title: 'Why ReLU crushed sigmoid in 2012',
      lines: [
        'Sigmoid slope flattens near 0 at big inputs → training stalls.',
        'ReLU slope is always 1 for positive values → 6× faster training!',
      ],
      takeaway: 'Simple ideas (ReLU + Dropout + GPUs) changed AI forever.',
    },
    formulaSymbols: [
      { sym: 'max(0, z)', meaning: 'ReLU: passes positives straight through, clips negatives to 0.' },
    ],
    paramEffects: {
      kernel: { low: 'Vertical edges.', high: 'Corners / outline detection.' },
    },
    mistakes: [
      'Using AlexNet’s gigantic FC head in modern apps — ResNet & EfficientNet are far smaller and stronger.',
    ],
  },
  dl_vgg: {
    needsLabels: 'Yes',
    plainSummary: 'VGG-16 showed a beautifully clean rule: instead of big clunky 7×7 or 11×11 filters, just stack simple uniform 3×3 convolutions deep — getting the exact same view with fewer parameters and extra ReLU non-linearity!',
    analogy: 'Reading a page smoothly through two focused small lenses in sequence instead of squinting through one giant heavy lens.',
    storySteps: [
      'Feed the 12×12 digit tensor.',
      'Apply crisp uniform 3×3 kernel convolution + ReLU.',
      'Observe pooled feature summary across edge detectors.',
    ],
    howToReadGraph: 'Clean bright horizontal/vertical response highlights prove how tiny 3×3 filters isolate crisp strokes.',
    workedExample: {
      title: 'Two 3×3 = one 5×5 receptive field',
      lines: [
        'One 5×5 kernel = 25 weights.',
        'Two stacked 3×3 kernels = only 18 weights + an extra ReLU layer!',
      ],
      takeaway: 'Depth + tiny 3×3 kernels became the gold standard for CNN design.',
    },
    formulaSymbols: [
      { sym: '3×3', meaning: 'Standard tiny sliding neighborhood covering 9 pixels.' },
    ],
    paramEffects: {
      kernel: { low: 'Vertical stroke detection.', high: 'Corner/edge detection.' },
    },
    mistakes: [
      'Deploying VGG-16 (138M params!) on mobile phones when EfficientNet hits higher accuracy at 25× smaller size.',
    ],
  },
  dl_resnet: {
    needsLabels: 'Yes',
    plainSummary: 'ResNet solved the mystery of why 50-layer networks used to perform WORSE than 20-layer ones: by adding a simple skip wire y = F(x) + x, gradients fly straight back to layer 1 without fading out!',
    analogy: 'Installing an express elevator straight from floor 50 back to the lobby so important news never gets garbled passing through 49 hallways.',
    storySteps: [
      'Start with raw input features x.',
      'Compute residual tweak F(x) via stacked 3×3 convolutions.',
      'Add x directly back to F(x) along the skip highway.',
      'Pool rich high-level edge responses cleanly.',
    ],
    howToReadGraph: 'Click pixels on the input grid and watch the residual edge map adapt instantly across strokes.',
    workedExample: {
      title: 'Learning a tweak instead of everything',
      lines: [
        'If a layer isn’t needed, F(x) easily drops to 0 → output stays x!',
        'Gradients carry a direct "+1" highway backward unconditionally.',
      ],
      takeaway: 'Skip connections power practically EVERY modern CNN AND Transformer today.',
    },
    formulaSymbols: [
      { sym: 'F(x) + x', meaning: 'Residual block adding learned tweak back onto original input.' },
    ],
    paramEffects: {
      kernel: { low: 'Vertical edges.', high: 'Laplacian outline highlights.' },
    },
    mistakes: [
      'Forgetting residual connections when stacking very deep networks — gradients vanish rapidly.',
    ],
  },
  dl_efficientnet: {
    needsLabels: 'Yes',
    plainSummary: 'EfficientNet discovered the smart scaling recipe: instead of blindly making a CNN only deeper OR only wider, scale depth, width, AND image resolution TOGETHER in balanced harmony for peak accuracy per FLOP!',
    analogy: 'Upgrading a laptop by boosting CPU, RAM, AND screen evenly instead of stuffing 128 GB RAM onto a slow 10-year-old chip.',
    storySteps: [
      'Inspect compact 12×12 input.',
      'Run efficient feature extraction pass (ReLU map).',
      'Inspect balanced pooled summaries.',
    ],
    howToReadGraph: 'Right grid shows crisp high-contrast edge maps capturing digit geometry efficiently.',
    workedExample: {
      title: 'Compound scaling rule',
      lines: [
        'Increase φ = 1 → slightly deeper (α), slightly wider (β), slightly sharper image (γ).',
      ],
      takeaway: 'Reaches top accuracy at 5–10× smaller size than heavy legacy CNNs.',
    },
    formulaSymbols: [
      { sym: 'd, w, r', meaning: 'Depth, width, and input resolution scaled together by φ.' },
    ],
    paramEffects: {
      kernel: { low: 'Vertical strokes.', high: 'Corners & edges.' },
    },
    mistakes: [
      'Scaling resolution up without widening channels — network runs slow yet lacks capacity to use extra pixels.',
    ],
  },
  dl_rnn: {
    needsLabels: 'Yes',
    plainSummary: 'A Recurrent Neural Network (RNN) reads a sequence one step at a time, passing a tiny memory note hₜ forward to the next step. On long sequences, gradients shrink by ~0.66× every step until early words fade completely away!',
    analogy: 'Playing the game "Telephone" down a line of 15 students — by the end, the first word whispered at step 1 is barely remembered.',
    storySteps: [
      'Read sequence step t and blend input xₜ with previous memory hₜ₋₁.',
      'Squash with tanh to create new memory hₜ.',
      'During backprop through time (BPTT), multiply gradient backward step-by-step.',
      'Watch the red curve plummet toward 0 on earlier timesteps!',
    ],
    howToReadGraph: 'Look at the red gradient curve: far right (latest step) is strong (1.0), while far left (early word) vanishes near 0!',
    workedExample: {
      title: 'Vanishing gradient over 12 steps',
      lines: [
        '0.66¹² = 0.0068 → less than 1% of the signal reaches word #1!',
      ],
      takeaway: 'This exact flaw motivated LSTM, GRU, and Transformers.',
    },
    formulaSymbols: [
      { sym: 'hₜ', meaning: 'Hidden memory state passed from step t−1 to t.' },
    ],
    paramEffects: {
      seqLen: { low: 'Short 6-step clip still remembers early words.', high: '18-step clip wipes early memory completely!' },
    },
    mistakes: [
      'Using vanilla RNNs on paragraphs or long sensor logs — always upgrade to LSTM, GRU, or Transformer.',
    ],
  },
  dl_lstm: {
    needsLabels: 'Yes',
    plainSummary: 'LSTM rescues long-term memory by adding a protected conveyor belt (cell state cₜ) guarded by three smart gates: Forget (drop old info), Input (write new info), and Output (share what matters right now)!',
    analogy: 'Writing important reminders on a clean whiteboard (cell state) with a smart eraser (Forget gate) instead of shouting down a Telephone chain.',
    storySteps: [
      'Forget gate decides which old memories stay (≈1) or erase (≈0).',
      'Input gate writes fresh important facts onto the cell conveyor belt.',
      'Cell state glides smoothly forward with almost NO vanishing!',
      'Output gate reveals the relevant summary for this timestep.',
    ],
    howToReadGraph: 'Compare the glowing emerald LSTM line against the diving red vanilla RNN line — early memories stay brilliantly alive!',
    workedExample: {
      title: 'Retention over 12 steps',
      lines: [
        'Vanilla RNN: 0.66¹² = 0.7% memory left.',
        'LSTM cell highway: 0.96¹² = 61% memory still strong!',
      ],
      takeaway: 'Gated memory lets models remember subject/verb agreement across whole sentences.',
    },
    formulaSymbols: [
      { sym: 'fₜ', meaning: 'Forget gate (0 = wipe memory, 1 = keep memory).' },
      { sym: 'iₜ', meaning: 'Input gate controlling how much new detail enters.' },
      { sym: 'cₜ', meaning: 'Protected long-term cell conveyor belt.' },
    ],
    paramEffects: {
      seqLen: { low: 'Both hold up cleanly.', high: 'LSTM massively beats vanilla RNN!' },
    },
    mistakes: [
      'Training huge slow LSTMs on massive parallel text corpora where Transformers train 10× faster.',
    ],
  },
  dl_gru: {
    needsLabels: 'Yes',
    plainSummary: 'GRU streamlines LSTM by merging cell and hidden state into ONE cleaner vector controlled by just two gates — Update (z) and Reset (r). Fewer parameters, faster training, nearly identical long-range memory!',
    analogy: 'A sleeker sports edition of LSTM with two knobs instead of three that drives almost identically.',
    storySteps: [
      'Update gate zₜ balances keeping old memory vs. adopting new candidate.',
      'Reset gate rₜ controls how much past context to blend into the fresh candidate.',
      'Pass smooth gated signal forward across timesteps.',
      'Compare gradient survival cleanly against vanilla RNN.',
    ],
    howToReadGraph: 'Step 1 compares emerald GRU memory retention directly above the collapsing red RNN line.',
    workedExample: {
      title: 'Fewer weights = faster fit',
      lines: [
        'LSTM needs 4 gate matrix multiplications per step.',
        'GRU needs only 3 (25% lighter & often better on smaller datasets!).',
      ],
      takeaway: 'Pick GRU when you want LSTM-level accuracy with leaner compute.',
    },
    formulaSymbols: [
      { sym: 'zₜ', meaning: 'Update gate interpolating old vs. new state.' },
    ],
    paramEffects: {
      seqLen: { low: 'Strong retention.', high: 'Still holds early context far better than vanilla RNN.' },
    },
    mistakes: [
      'Assuming LSTM always beats GRU — benchmark both on small time-series data!',
    ],
  },
  dl_transformer: {
    needsLabels: 'Self',
    plainSummary: 'The Transformer threw out slow step-by-step loops completely! Using Self-Attention, EVERY word looks directly at EVERY other word in parallel — asking "who matches my Query?" and gathering their Value weighted by relevance!',
    analogy: 'Instead of reading a book strictly word-by-word through a keyhole, spreading the whole page open and instantly connecting pronouns back to the characters they mean.',
    storySteps: [
      'Project every token into three vectors: Query (what I want), Key (what I offer), Value (my info).',
      'Compute pairwise match scores Q Kᵀ / √d_k.',
      'Turn each row into probabilities summing to 1.0 using softmax.',
      'Output weighted blend over Value vectors across all tokens in parallel!',
    ],
    howToReadGraph: 'Step 1 shows the rounded 6×6 attention heatmap (bright teal = strong focus!). Step 2 zooms into one token’s bar weights.',
    workedExample: {
      title: 'Row sum always equals 1.00',
      lines: [
        'Attention row for "SQL": [0.06, 0.13, 0.59, 0.13, 0.06, 0.03] → sum = 1.00!',
        '59% focus stays on itself, 13% each links to "local" and "model".',
      ],
      takeaway: 'Parallel all-to-all attention unlocked trillion-parameter LLMs.',
    },
    formulaSymbols: [
      { sym: 'Q, K, V', meaning: 'Query (question), Key (label), Value (content) vectors.' },
      { sym: '√d_k', meaning: 'Scaling factor keeping dot products from exploding softmax.' },
    ],
    paramEffects: {
      temp: { low: 'Laser-sharp focus on 1 top word.', high: 'Soft wide blur sharing weight evenly.' },
    },
    mistakes: [
      'Forgetting ÷ √d_k — huge dot products saturate softmax gradients straight to zero!',
    ],
  },
  dl_bert: {
    needsLabels: 'Self',
    plainSummary: 'BERT uses the Encoder half of a Transformer with FULL bidirectional attention — every token sees the whole sentence from left to right AND right to left at the exact same moment.',
    analogy: 'Proofreading a full printed sentence with both eyes wide open instead of hiding the rest of the line.',
    storySteps: [
      'Tokenize input text into clean pieces.',
      'Run full unmasked Q Kᵀ attention across every pair.',
      'Blend bidirectional representations for every token.',
      'Inspect attention focus bars.',
    ],
    howToReadGraph: 'Notice there is NO dark zero triangle — every cell across the full 6×6 matrix can attend anywhere!',
    workedExample: {
      title: 'Disambiguating "river bank" vs "bank loan"',
      lines: [
        'Token "bank" attends heavily to "river" or "loan" sitting on either side!',
      ],
      takeaway: 'Unbeatable backbone for embeddings, sentiment, NER, and enterprise search.',
    },
    formulaSymbols: [
      { sym: 'Bi-dir', meaning: 'Full attention allowing both past & future token links.' },
    ],
    paramEffects: {
      temp: { low: 'Crisp strong peaks.', high: 'Evenly spread global context.' },
    },
    mistakes: [
      'Using BERT for open-ended chat generation — pair GPT/decoder models for writing new text.',
    ],
  },
  dl_gpt: {
    needsLabels: 'Self',
    plainSummary: 'GPT uses the Decoder half of a Transformer with a strict CAUSAL triangle mask: every word can ONLY attend to itself and earlier words — enabling crisp one-token-at-a-time text & code generation!',
    analogy: 'Improvising a story out loud: you remember every sentence you already said, but future sentences don’t exist yet!',
    storySteps: [
      'Block upper-right triangle (j > i) with −∞ before softmax.',
      'Compute left-only attention weights summing to 1.0 per row.',
      'Blend past Values forward to predict the next token.',
      'Repeat autoregressively to generate complete answers.',
    ],
    howToReadGraph: 'Look at the top-right triangle of the heatmap — strictly dark 0.00 zeros enforcing cause-and-effect!',
    workedExample: {
      title: 'Token 2 ("SQL") allowed view',
      lines: [
        'Can read: "The" (0), "local" (1), "SQL" (2).',
        'Blocked (0.00): "model", "learns", "fast"!',
      ],
      takeaway: 'Same simple causal rule scales from tiny demos to frontier LLMs.',
    },
    formulaSymbols: [
      { sym: 'j > i → −∞', meaning: 'Mask zeroing future token probabilities inside softmax.' },
    ],
    paramEffects: {
      temp: { low: 'Focused predictable focus.', high: 'Broader spread across past words.' },
    },
    mistakes: [
      'Sampling high temperature without tuning — outputs turn random and incoherent.',
    ],
  },
  dl_vit: {
    needsLabels: 'Yes',
    plainSummary: 'Vision Transformer (ViT) proves you don’t even NEED convolutions for images! Just chop a photo into square patches (P1…P5), prepend a special [CLS] summary token, and feed them into a regular Transformer!',
    analogy: 'Treating a photograph like a comic strip of tiny square panels and letting every panel talk directly to every other panel.',
    storySteps: [
      'Slice the image into equal patch tokens P1…P5.',
      'Add a learnable [CLS] token that summarizes the entire scene.',
      'Run full multi-head self-attention connecting distant patches instantly.',
      'Classify the image straight off the final [CLS] state.',
    ],
    howToReadGraph: 'Heatmap shows how [CLS] and patches P1–P5 weigh distant visual cues across the entire frame at once!',
    workedExample: {
      title: 'Global context vs. CNN',
      lines: [
        'A CNN connects top-left to bottom-right only after many deep layers.',
        'ViT connects patch P1 directly to P5 on Layer 1!',
      ],
      takeaway: 'Unifies vision, text, and audio under ONE clean Transformer architecture.',
    },
    formulaSymbols: [
      { sym: '[CLS]', meaning: 'Special summary token aggregating global scene meaning.' },
    ],
    paramEffects: {
      temp: { low: 'Locks onto single standout patch.', high: 'Aggregates broad scene context.' },
    },
    mistakes: [
      'Training ViT from scratch on tiny datasets (<10k images) — CNNs win without pretraining!',
    ],
  },
  dl_autoencoder: {
    needsLabels: 'Self',
    plainSummary: 'An Autoencoder squeezes a 144-pixel image through a tight 8-number bottleneck (Encoder) and then tries to rebuild the exact same image back out (Decoder) — forcing it to memorize only the essential shape!',
    analogy: 'Explaining a photo to a friend over the phone in just 8 words so they can sketch it back accurately.',
    storySteps: [
      'Compress all 144 pixels down into 8 latent numbers z₁…z₈.',
      'Reconstruct the full 12×12 digit solely from those 8 numbers.',
      'Measure pixel MSE comparing original vs. reconstruction.',
      'Good reconstruction = healthy compression; huge error = anomaly!',
    ],
    howToReadGraph: 'Step 1 shows the 8-dim bottleneck vector bars. Step 2 places your original digit side-by-side with its smoothed reconstruction!',
    workedExample: {
      title: 'Compression ratio',
      lines: [
        'Input: 144 pixels → Bottleneck: 8 numbers → 18:1 compression!',
      ],
      takeaway: 'Great for denoising, compression, and spotting unusual inputs.',
    },
    formulaSymbols: [
      { sym: 'E(x)', meaning: 'Encoder compressing input x down to bottleneck z.' },
      { sym: 'D(z)', meaning: 'Decoder rebuilding x from z.' },
    ],
    paramEffects: {
      noise: { low: 'Tight faithful copy.', high: 'Heavier smoothing regularization.' },
    },
    mistakes: [
      'Making the bottleneck as big as the input — it just copies pixels lazily without learning features!',
    ],
  },
  dl_vae: {
    needsLabels: 'Self',
    plainSummary: 'A Variational Autoencoder (VAE) fixes plain Autoencoders’ messy gaps by encoding every input into a smooth bell curve (mean μ, spread σ) instead of one rigid point — so blending between two points generates smooth valid images!',
    analogy: 'Instead of assigning every song a lonely numbered locker, placing songs smoothly on a continuous musical mood map where spots in between still sound great!',
    storySteps: [
      'Encode image into latent mean μ AND spread σ.',
      'Sample z = μ + σ · ε (reparameterization trick keeps gradients alive!).',
      'Decode z back into the 12×12 image.',
      'Optimize Reconstruction MSE + KL penalty keeping latent space tidy.',
    ],
    howToReadGraph: 'Raise Latent σ to watch subtle probabilistic variation appear in the reconstructed digit while KL tracks regularization.',
    workedExample: {
      title: 'Reparameterization trick',
      lines: [
        'μ = 0.5, σ = 0.2, random ε = +1.0 → z = 0.5 + 0.2(1.0) = 0.7',
      ],
      takeaway: 'Pulling randomness outside into ε lets backpropagation flow cleanly!',
    },
    formulaSymbols: [
      { sym: 'KL', meaning: 'Penalty keeping latent space smooth like a standard bell curve.' },
    ],
    paramEffects: {
      noise: { low: 'Crisp copy (less smooth interpolation).', high: 'Softer varied samples (higher KL).' },
    },
    mistakes: [
      'Expecting ultra-sharp photorealism from a basic VAE — Diffusion models beat VAEs on crispness!',
    ],
  },
  dl_gan: {
    needsLabels: 'Self',
    plainSummary: 'A GAN (Generative Adversarial Network) stages a friendly duel: Generator G paints fake dots trying to mimic the real ring, while Discriminator D plays detective trying to catch fakes — forcing G to get astonishingly realistic!',
    analogy: 'A counterfeit artist and an art detective sharpening each other every round until the fakes look indistinguishable from real paintings.',
    storySteps: [
      'Start with random amber fake dots scattered in a blob.',
      'Discriminator D learns to separate real blue ring dots from fake amber dots.',
      'Generator G pushes fake dots closer toward the real ring to fool D.',
      'At ideal Nash equilibrium, D can only guess 50% (coin flip)!',
    ],
    howToReadGraph: 'Step 1 → 5 to watch the messy amber cloud morph smoothly straight onto the real blue ring while D(acc) falls toward 50%!',
    workedExample: {
      title: 'Why 50% Discriminator accuracy is GOOD',
      lines: [
        'D(acc) = 95% → fakes look awful, easy to spot.',
        'D(acc) = 50% → fakes match real data so cleanly D must flip a coin!',
      ],
      takeaway: 'Adversarial feedback produces sharp vivid samples in one single forward pass.',
    },
    formulaSymbols: [
      { sym: 'G(z)', meaning: 'Generator turning random noise z into fake samples.' },
      { sym: 'D(x)', meaning: 'Detective outputting probability x is real.' },
    ],
    paramEffects: {
      noise: { low: 'Tighter fake spread.', high: 'Wider initial random noise cloud.' },
    },
    mistakes: [
      'Mode collapse — Generator invents just 1 "safe" picture over and over instead of diverse samples.',
    ],
  },
  dl_diffusion: {
    needsLabels: 'Self',
    plainSummary: 'Diffusion Models (DDPM — powering Midjourney/Stable Diffusion/Sora!) learn to create art by watching images dissolve into pure static noise, then training a neural net to subtract a tiny bit of noise step-by-step back into crisp reality!',
    analogy: 'Watching a sculptor reveal a crisp statue from a misty block of marble one gentle brushstroke at a time.',
    storySteps: [
      'Steps 1–3 (Forward): steadily bury the clean digit under Gaussian static noise.',
      'Train score network ε_θ to spot exactly how much noise sits inside the image.',
      'Steps 4–6 (Reverse): subtract predicted noise bit by bit.',
      'Watch the recognizable digit magically emerge cleanly from static!',
    ],
    howToReadGraph: 'Left grid stays your clean original digit; right grid dissolves into snow (steps 1–3) then denoises crystal clear back (steps 4–6)!',
    workedExample: {
      title: 'Why tiny denoising steps beat one giant jump',
      lines: [
        'Jumping 100% static → crisp photo in 1 step produces blurry guesses.',
        'Removing 5% noise 20 times in a row stays razor-sharp!',
      ],
      takeaway: 'More stable and diverse than GANs — dominates modern image & video generation.',
    },
    formulaSymbols: [
      { sym: 'ε_θ', meaning: 'Neural net predicting the exact noise added at step t.' },
      { sym: 'ᾱₜ', meaning: 'Schedule tracking how much clean image remains.' },
    ],
    paramEffects: {
      noise: { low: 'Mild haze & fast recovery.', high: 'Heavy static challenge.' },
    },
    mistakes: [
      'Running 1,000 tiny reverse steps in production — use DDIM or distillation for 10–50× faster generation.',
    ],
  },
  dl_gnn: {
    needsLabels: 'Few',
    plainSummary: 'A Graph Neural Network (GNN) works on networks instead of tables! Every node updates its score by gathering messages from its connected neighbors — passing information smoothly across edges hop by hop!',
    analogy: 'Passing a rumor around a friend group: after 1 hop your best friends know, after 2 hops friends-of-friends hear it too!',
    storySteps: [
      'Seed node A with +1.0 (blue) and node F with −1.0 (champagne); others start at 0.',
      'Hop 1: every node averages its own score with connected neighbors.',
      'Hop 2+: influence travels further into bridge node G!',
      'Inspect updated node colors & pill scores cleanly.',
    ],
    howToReadGraph: 'Blue vs. champagne halos flow across curved edges from seeds A and F toward neutral grey bridge G!',
    workedExample: {
      title: 'One message pass at node B',
      lines: [
        'B starts at 0.0, connected to A (+1.0), C (0.0), G (0.0).',
        'Updated B averages neighbors → swings noticeably positive (+blue)!',
      ],
      takeaway: 'Lets ML reason directly over molecules, social graphs, and SQL foreign-key links.',
    },
    formulaSymbols: [
      { sym: 'h_v^(l+1)', meaning: 'Node v’s updated representation after hop l.' },
      { sym: 'N(v)', meaning: 'All neighbor nodes connected to v by an edge.' },
    ],
    paramEffects: {
      layers: { low: 'Only immediate neighbors talk.', high: 'Wide multi-hop reach (watch oversmoothing!).' },
    },
    mistakes: [
      'Stacking 15 GNN hops — every node averages the entire graph and becomes identical ("oversmoothing")!',
    ],
  },
  dl_gcn: {
    needsLabels: 'Few',
    plainSummary: 'GCN (Graph Convolutional Network) upgrades plain message passing by dividing every neighbor’s message by node degree — stopping mega-popular celebrity hub nodes from drowning out quiet nodes!',
    analogy: 'Giving a quiet friend with 2 followers fair airtime beside a celebrity with 1,000,000 followers by weighting each mention proportionally.',
    storySteps: [
      'Seed opposite classes at A (+1) and F (−1).',
      'Normalize every edge message using degree scaling D⁻¹/² Ã D⁻¹/².',
      'Propagate smoothly across L hops.',
      'Compare balanced bridge scores against raw GNN.',
    ],
    howToReadGraph: 'Watch balanced degree-normalized halos spread cleanly across both communities toward G.',
    workedExample: {
      title: 'Why degree normalization helps',
      lines: [
        'Hub with 100 neighbors summing raw scores explodes 100× bigger.',
        'Dividing by degree keeps every node on a tidy comparable scale!',
      ],
      takeaway: 'Clean foundational layer for citation networks & node classification.',
    },
    formulaSymbols: [
      { sym: 'D̂⁻¹/² Â D̂⁻¹/²', meaning: 'Symmetric degree normalizer balancing hubs vs. quiet nodes.' },
    ],
    paramEffects: {
      layers: { low: 'Local 1-hop neighborhood.', high: 'Broader community smoothing.' },
    },
    mistakes: [
      'Assuming all edges deserve equal trust — use GAT when some connections are noisy cross-class bridges!',
    ],
  },
  dl_gat: {
    needsLabels: 'Few',
    plainSummary: 'GAT (Graph Attention Network) adds self-attention right onto graph edges! Every node dynamically learns WHICH neighbors to trust strongly (thick glowing edge) and WHICH mismatched cross-class edges to dampen (thin faint edge)!',
    analogy: 'Listening intently to friends who share your hobby while politely tuning out random spam accounts in your feed.',
    storySteps: [
      'Seed A (+1 blue) and F (−1 champagne).',
      'Compare neighbor agreement along every edge to compute attention α_ij.',
      'Same-sign edges stay thick & strong (0.92); conflicting bridge edges dampen (0.25)!',
      'Aggregate weighted neighbor messages cleanly across hops.',
    ],
    howToReadGraph: 'Notice the **thickness** of curved edges! Matching blue-blue and amber-amber edges glow thick while cross-community links stay thin!',
    workedExample: {
      title: 'Dynamic attention dampening',
      lines: [
        'Blue node B → Blue node C: α = 0.92 (strong signal!)',
        'Blue node C → Amber node D: α = 0.25 (damped gently!)',
      ],
      takeaway: 'Separates noisy mixed graphs far sharper than blind equal-weight averaging.',
    },
    formulaSymbols: [
      { sym: 'α_ij', meaning: 'Learned edge attention weight deciding how much node i trusts j.' },
    ],
    paramEffects: {
      layers: { low: 'Tight local community focus.', high: 'Propagates multi-hop with crisp edge filtering.' },
    },
    mistakes: [
      'Running dense attention over millions of edges without neighbor sampling — memory scales with |E|.',
    ],
  },
};
