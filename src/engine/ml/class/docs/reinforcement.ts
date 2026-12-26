/**
 * src/engine/ml/class/docs/reinforcement.ts — Beginner-First Docs for All 13 RL Algorithms
 */

import type { MlAlgoDoc } from './types';

export const RL_DOCS: Record<string, MlAlgoDoc> = {
  rl_q_learning: {
    needsLabels: 'Rewards',
    plainSummary: 'Q-Learning learns a cheat-sheet score Q(state, action) inside a Gridworld maze by trial and error. Because it ALWAYS updates using the BEST possible future move (max Q), it learns the shortest bold path straight to the +10 goal!',
    analogy: 'Exploring a dark video-game dungeon and scribbling arrows on floor tiles remembering "going RIGHT from here eventually led to treasure!"',
    storySteps: [
      'Start at cell S with every arrow score Q initialized to 0.',
      'Pick a random move with chance ε (explore) or best arrow (exploit).',
      'Collect reward (+10 goal, −8 pit, −0.2 step cost).',
      'Backup Q(s,a) toward r + γ × max Q(next cell) and repeat episodes!',
    ],
    howToReadGraph: 'Green cells hold high positive future value leading straight to GOAL +10. Red cells mark PIT −8 traps. Arrows point down the winning policy!',
    workedExample: {
      title: 'One TD backup next to the goal (α=0.5, γ=0.9)',
      lines: [
        'Standing one square left of GOAL +10, Q starts at 0.',
        'Move RIGHT → reward = +10, done = True.',
        'New Q = 0 + 0.5 × (10 − 0) = +5.0! Next pass climbs toward +10.',
      ],
      takeaway: 'Value ripples backward from the goal like waves across a pond!',
    },
    formulaSymbols: [
      { sym: 'Q(s,a)', meaning: 'Expected total reward after taking action a in cell s.' },
      { sym: 'α', meaning: 'Learning rate — how fast new experience overwrites old score.' },
      { sym: 'γ', meaning: 'Discount — how much future rewards matter vs. right now.' },
    ],
    paramEffects: {
      alpha: { low: 'Learns cautiously & smoothly.', high: 'Reacts sharply to every lucky/unlucky step.' },
      gamma: { low: 'Short-sighted — ignores distant +10 goal.', high: 'Plans patiently across the whole maze!' },
      eps: { low: 'Gets stuck repeating first okay path.', high: 'Explores thoroughly but bumps pits more often.' },
    },
    mistakes: [
      'Setting discount γ = 0 — the agent only cares about the immediate −0.2 step and never finds the goal!',
    ],
  },
  rl_sarsa: {
    needsLabels: 'Rewards',
    plainSummary: 'SARSA is Q-Learning’s careful sibling. Instead of assuming it will play perfectly at the next square, it updates using the ACTUAL next action it chooses (including random slips!) — so it prefers safer wide routes away from deadly pits.',
    analogy: 'Walking along a mountain trail in slippery shoes: you stay farther away from the cliff edge because you know you might stumble sideways!',
    storySteps: [
      'Pick starting state s and action a using ε-greedy.',
      'Step to next state s′ and collect reward r.',
      'Pick the ACTUAL next action a′ right now (could be random!).',
      'Backup Q(s,a) using Q(s′,a′) — NOT max Q(s′)!',
    ],
    howToReadGraph: 'Compare SARSA’s arrows beside red PIT −8 cells against Q-Learning — SARSA often prefers safer padded detours!',
    workedExample: {
      title: 'Why SARSA respects cliff risk',
      lines: [
        'Tile right next to pit: Q-Learning assumes you won’t slip in → optimistic value.',
        'SARSA includes occasional random slip into −8 pit → lowers tile value!',
      ],
      takeaway: 'Use on-policy SARSA when accidental exploration mistakes are costly.',
    },
    formulaSymbols: [
      { sym: 'Q(s′, a′)', meaning: 'Value of the actual next action selected under current ε-greedy.' },
    ],
    paramEffects: {
      eps: { low: 'Acts nearly identically to Q-Learning.', high: 'Steers noticeably wider away from pits!' },
      gamma: { low: 'Ignores distant goal.', high: 'Values safe long-horizon paths.' },
    },
    mistakes: [
      'Confusing off-policy Q-Learning (updates with max) and on-policy SARSA (updates with actual a′).',
    ],
  },
  rl_dqn: {
    needsLabels: 'Rewards',
    plainSummary: 'Deep Q-Network (DQN) replaces the giant lookup table Q[s,a] with a neural network! That unlocks Atari games and sensor-rich states where a table would have billions of impossible rows.',
    analogy: 'Instead of memorizing every single chess photo ever taken, learning general visual intuition that handles brand-new screens.',
    storySteps: [
      'Store past (s, a, r, s′) memories inside a Replay Buffer.',
      'Sample random shuffled mini-batches to break sequence correlation.',
      'Compute stable target using a frozen slowly-synced Target Network.',
      'Minimize squared TD error against target Q values.',
    ],
    howToReadGraph: 'Micro-scale Gridworld backup demonstrates the exact target-value wave propagation feeding DQN’s training loss.',
    workedExample: {
      title: 'Why a Q-table breaks on Atari',
      lines: [
        'An 84×84 screen has more possible frames than atoms in the universe.',
        'A neural network estimates Q(frame, action) cleanly from pixels!',
      ],
      takeaway: 'Replay Buffer + Target Network are the two tricks keeping DQN stable.',
    },
    formulaSymbols: [
      { sym: 'Q_target', meaning: 'Frozen older copy preventing chasing a moving target.' },
    ],
    paramEffects: {
      alpha: { low: 'Slow smooth convergence.', high: 'Risk of Q-value oscillation.' },
      gamma: { low: 'Focuses on immediate reward.', high: 'Long-term strategic play.' },
    },
    mistakes: [
      'Training DQN on consecutive live frames without a Replay Buffer — it immediately forgets older situations!',
    ],
  },
  rl_reinforce: {
    needsLabels: 'Rewards',
    plainSummary: 'REINFORCE skips Q-tables completely and directly adjusts the probability of each move: actions that led to high returns become MORE likely next time; bad moves become LESS likely.',
    analogy: 'Coaching basketball free throws: whenever a shot swishes in, reinforce that exact muscle habit; miss, and dial that motion down.',
    storySteps: [
      'Sample actions stochastically using softmax probabilities over scores.',
      'Measure how much better each move performed relative to the average baseline.',
      'Push log probability of good moves UP and weak moves DOWN.',
      'Repeat episodes until the winning path dominates.',
    ],
    howToReadGraph: 'Arrows align smoothly from S toward GOAL +10 as softmax preference sharpens across episodes.',
    workedExample: {
      title: 'Positive vs. negative advantage',
      lines: [
        'Baseline avg = +2.0; Move RIGHT gets +8.0 → advantage = +6.0 (boost strongly!)',
        'Move DOWN gets −4.0 → advantage = −6.0 (push probability down!)',
      ],
      takeaway: 'Pure Policy Gradient handles continuous & stochastic actions naturally.',
    },
    formulaSymbols: [
      { sym: 'log π_θ(a|s)', meaning: 'Log probability of choosing action a in state s.' },
      { sym: 'Gₜ', meaning: 'Total future discounted return from step t onward.' },
    ],
    paramEffects: {
      alpha: { low: 'Gentle low-variance policy drift.', high: 'Noisy bouncy probabilities.' },
      gamma: { low: 'Rewards only quick points.', high: 'Credits early setup moves too.' },
    },
    mistakes: [
      'Skipping a baseline subtraction — without it, learning variance is painfully noisy and slow!',
    ],
  },
  rl_a2c: {
    needsLabels: 'Rewards',
    plainSummary: 'A2C (Advantage Actor-Critic) pairs TWO brains together: the Actor picks moves while the Critic scores how good the current room is — letting the Actor learn from much calmer "Advantage" surprises (better or worse than expected?).',
    analogy: 'A soccer player (Actor) practicing with a coach (Critic) who says "that pass was +3 better than average!" instead of waiting until the whole season ends.',
    storySteps: [
      'Actor picks an action from current policy probabilities.',
      'Critic estimates baseline value V(s).',
      'Compute Advantage A = r + γV(s′) − V(s).',
      'Actor nudges moves with A > 0 up; Critic improves its baseline guess.',
    ],
    howToReadGraph: 'Watch Reward climb faster and smoother than raw noisy rollouts as advantage updates stabilize the maze path.',
    workedExample: {
      title: 'Advantage calculation',
      lines: [
        'Critic expected V(s) = +3.0 from this square.',
        'Move earned r + γV(s′) = +5.5 → Advantage = +2.5 (pleasant surprise!)',
      ],
      takeaway: 'Lower variance means faster learning per episode.',
    },
    formulaSymbols: [
      { sym: 'A(s,a)', meaning: 'How much better action a turned out than Critic expected.' },
      { sym: 'V(s)', meaning: 'Critic’s average expected score sitting in room s.' },
    ],
    paramEffects: {
      alpha: { low: 'Steady synced updates.', high: 'Can destabilize Critic & Actor together.' },
    },
    mistakes: [
      'Letting the Actor update way faster than the Critic — bad advice ruins the policy!',
    ],
  },
  rl_a3c: {
    needsLabels: 'Rewards',
    plainSummary: 'A3C (Asynchronous Advantage Actor-Critic) runs MANY parallel Actor-Critic workers exploring different mazes on separate CPU threads at the same time — sending fresh decorrelated lessons back to one shared master brain!',
    analogy: 'Sending 8 scouts down 8 different hallways simultaneously and pooling all their map notes into one master notebook.',
    storySteps: [
      'Spawn parallel worker copies exploring different random seeds.',
      'Each worker computes its own local advantage update.',
      'Push gradients asynchronously to the shared global network.',
      'Sync updated master weights back to every worker.',
    ],
    howToReadGraph: 'Balanced arrow convergence reflects decorrelated exploration across diverse trajectories.',
    workedExample: {
      title: 'Why parallelism replaces replay buffers',
      lines: [
        'Worker 1 is near Start, Worker 2 near Pit, Worker 3 near Goal.',
        'Combined batch is naturally diverse with ZERO replay memory!',
      ],
      takeaway: 'Historic breakthrough for fast CPU reinforcement learning.',
    },
    formulaSymbols: [
      { sym: 'θ', meaning: 'Shared global master weights updated by all workers.' },
    ],
    paramEffects: {
      alpha: { low: 'Calm merged thread updates.', high: 'Conflicting thread overwrites.' },
    },
    mistakes: [
      'Using A3C on modern GPUs — synchronous batched PPO/A2C utilizes GPU cores far better.',
    ],
  },
  rl_ppo: {
    needsLabels: 'Rewards',
    plainSummary: 'PPO (Proximal Policy Optimization) is the #1 workhorse of modern RL & ChatGPT RLHF! It simply puts a safety guardrail [1−ε, 1+ε] on how much a policy probability can change in one update so one lucky batch never breaks everything.',
    analogy: 'Turning a steering wheel gently inside safe bumpers instead of yanking it 180° at highway speed.',
    storySteps: [
      'Compute probability ratio r = new_policy / old_policy.',
      'Clip r tightly inside [1 − ε, 1 + ε] (default 0.8 to 1.2).',
      'Take the minimum of unclipped and clipped objective.',
      'Stop any step pushing past the safe trust region!',
    ],
    howToReadGraph: 'Solid line is the clipped PPO objective; dashed amber line is unclipped. Watch the flat plateau stop runaway updates beyond 1±ε!',
    workedExample: {
      title: 'Clipping with ε = 0.20 and A = +1.0',
      lines: [
        'ratio = 1.10 → inside [0.8, 1.2] → keeps full gain 1.10.',
        'ratio = 1.60 → clipped flat at 1.20! Zero runaway incentive.',
      ],
      takeaway: 'Simple 3-line clip gives rock-solid stability across robotics, games, and LLMs.',
    },
    formulaSymbols: [
      { sym: 'r', meaning: 'Probability ratio comparing new policy vs. old policy.' },
      { sym: 'ε', meaning: 'Safe clip band (usually 0.1–0.2).' },
      { sym: 'A', meaning: 'Advantage (+1 good surprise, −1 worse than expected).' },
    ],
    paramEffects: {
      clipEps: { low: 'Tiny ultra-cautious updates (slow).', high: 'Loose guardrails risking sudden collapse!' },
    },
    mistakes: [
      'Setting clip ε too large (0.5+) — defeats the entire safety purpose of PPO.',
    ],
  },
  rl_ddpg: {
    needsLabels: 'Rewards',
    plainSummary: 'DDPG brings Q-learning to smooth CONTINUOUS controls (like steering angles −1.0 to +1.0 instead of left/right buttons) by pairing a deterministic Actor steering curve with an off-policy Q-Critic!',
    analogy: 'A smooth car gas pedal (0% to 100%) guided by a driving instructor estimating how safe every pedal pressure feels.',
    storySteps: [
      'Observe continuous state position.',
      'Actor emits a smooth real-valued action u ∈ [−0.35, +0.35].',
      'Advance physics velocity & position toward the target goal.',
      'Critic evaluates remaining error −|goal − pos| to refine steering.',
    ],
    howToReadGraph: 'Blue wave tracks the agent gliding smoothly upward to kiss the green dashed goal line!',
    workedExample: {
      title: 'Continuous vs. Discrete',
      lines: [
        'DQN can only pick discrete buttons: [LEFT, IDLE, RIGHT].',
        'DDPG outputs exact smooth throttle: u = +0.237!',
      ],
      takeaway: 'First big bridge from game buttons to real continuous robotics.',
    },
    formulaSymbols: [
      { sym: 'μ(s)', meaning: 'Deterministic continuous action output for state s.' },
    ],
    paramEffects: {
      lr: { low: 'Gentle slow glide toward goal.', high: 'Snappy approach risking overshoot.' },
    },
    mistakes: [
      'Using DDPG un-tuned on sensitive physics — Critic overestimation makes it brittle (prefer TD3 or SAC!).',
    ],
  },
  rl_td3: {
    needsLabels: 'Rewards',
    plainSummary: 'TD3 fixes DDPG’s biggest bug (overly optimistic Critic scores) with three clever shields: TWO twin Critics (always trusting the more cautious minimum!), target smoothing, and delayed Actor updates.',
    analogy: 'Checking two independent weather apps before a hike and always packing a jacket for whichever forecast looks gloomier.',
    storySteps: [
      'Predict next continuous steering action with tiny smoothing noise.',
      'Score it with Twin Critics Q₁ and Q₂.',
      'Take the cautious minimum min(Q₁, Q₂) as backup target.',
      'Update Actor less frequently so Critic stabilizes first.',
    ],
    howToReadGraph: 'Notice the calmer, lower-jitter approach curve settling cleanly onto the target line!',
    workedExample: {
      title: 'Twin Critic pessimism',
      lines: [
        'Q₁ estimates +9.5 (over-optimistic), Q₂ estimates +6.8.',
        'TD3 picks min(9.5, 6.8) = +6.8 → stops runaway score spikes!',
      ],
      takeaway: 'Dramatically more reliable than plain DDPG on continuous physics.',
    },
    formulaSymbols: [
      { sym: 'min(Q₁′, Q₂′)', meaning: 'Cautious smaller estimate from two rival target Critics.' },
    ],
    paramEffects: {
      lr: { low: 'Calm precise glide.', high: 'Brisk response with mild overshoot.' },
    },
    mistakes: [
      'Using TD3 on simple discrete menus — simpler PPO/DQN wins cleanly there.',
    ],
  },
  rl_sac: {
    needsLabels: 'Rewards',
    plainSummary: 'SAC (Soft Actor-Critic) chases high reward AND maximum randomness (entropy) at the same time — encouraging the agent to keep trying creative alternate strategies until it truly locks in the best solution!',
    analogy: 'An athlete who scores points while staying loose and adaptable instead of locking into one rigid robotic move too early.',
    storySteps: [
      'Balance expected score + α × policy entropy H(π).',
      'Sample smooth continuous actions with exploration jitter.',
      'Take cautious twin-critic target value minus entropy bonus.',
      'Settle reliably onto robust optimal control.',
    ],
    howToReadGraph: 'Agent smoothly reaches the green target line while staying flexible around noisy perturbations.',
    workedExample: {
      title: 'Entropy bonus reward',
      lines: [
        'Two paths both score +10: narrow brittle path vs. wide flexible path.',
        'SAC picks the wide flexible path because it has higher entropy!',
      ],
      takeaway: 'Top modern choice for real-world sample-efficient robotics.',
    },
    formulaSymbols: [
      { sym: 'H(π)', meaning: 'Policy entropy — measures how diverse/explorative choices remain.' },
      { sym: 'α', meaning: 'Temperature weighing creativity vs. strict reward.' },
    ],
    paramEffects: {
      lr: { low: 'Slow smooth glide.', high: 'Faster responsive control.' },
    },
    mistakes: [
      'Cranking entropy temperature α way too high so the robot just wiggles forever ignoring the goal.',
    ],
  },
  rl_dyna_q: {
    needsLabels: 'Rewards',
    plainSummary: 'Dyna-Q combines REAL trial-and-error with IMAGINED daydreaming! After every single real step in the maze, it remembers what happened and replays 4 extra random imagined steps in its head — learning 5× faster!',
    analogy: 'Playing one real tennis match, then mentally replaying 4 key rallies before bed to sharpen your reflexes without stepping back on court.',
    storySteps: [
      'Take one real action in the maze and update Q normally.',
      'Save (s, a) → (next state, reward) inside an internal world model.',
      'Run 4 quick "imagined planning" Q-updates picking past memories randomly.',
      'Reach a solved maze in dramatically fewer real episodes!',
    ],
    howToReadGraph: 'Compare Dyna-Q against plain Q-Learning at the same episode count — arrows lock cleanly toward GOAL +10 way sooner!',
    workedExample: {
      title: 'Sample efficiency boost',
      lines: [
        '10 real steps + 4 imagined replays each = 50 total learning updates!',
      ],
      takeaway: 'Model-based planning shines whenever real-world trials are expensive.',
    },
    formulaSymbols: [
      { sym: 'model[(s,a)]', meaning: 'Learned memory predicting next state & reward.' },
    ],
    paramEffects: {
      alpha: { low: 'Smooth updates.', high: 'Rapid greedy shifts.' },
      episodes: { low: 'Already starts pointing right early!', high: 'Crisp fully converged maze.' },
    },
    mistakes: [
      'Daydreaming on a broken outdated world model when the real environment suddenly changes rules!',
    ],
  },
  rl_alphazero: {
    needsLabels: 'Rewards',
    plainSummary: 'AlphaZero mastered Chess, Go, and Shogi by combining neural intuition (policy + value net) with lookahead planning (Monte Carlo Tree Search / PUCT) — playing millions of self-play games starting from pure random rules!',
    analogy: 'A grandmaster whose gut instinct instantly highlights the 3 smartest moves, then mentally calculates 100 quick futures before sliding a piece.',
    storySteps: [
      'Start at current board root node.',
      'Select child branch maximizing PUCT (high win rate Q + unexplored bonus).',
      'Expand promising child moves and backpropagate outcomes up to the root.',
      'Pick the move visited most often across simulations!',
    ],
    howToReadGraph: 'Curved MCTS search tree shows simulation count N and estimated win score Q concentrating sharply on Center (1,1)!',
    workedExample: {
      title: 'Visit counts become the final policy',
      lines: [
        'Center (1,1): 58/100 sims (Q=+0.74) → STRONGEST MOVE!',
        'Edge (0,1):   14/100 sims (Q=−0.12) → avoided.',
      ],
      takeaway: 'Combining intuition + search crushes intuition alone AND brute search alone.',
    },
    formulaSymbols: [
      { sym: 'PUCT', meaning: 'Score balancing exploiting high Q vs. exploring high-prior options.' },
      { sym: 'N(s,a)', meaning: 'How many simulated games tested that move.' },
    ],
    mistakes: [
      'Expecting AlphaZero to run without a perfect rule simulator — use MuZero when rules aren’t handed to you!',
    ],
  },
  rl_muzero: {
    needsLabels: 'Rewards',
    plainSummary: 'MuZero matches AlphaZero’s genius planning WITHOUT even being told the rules of the game! It learns its own compressed "dream dynamics" model predicting future rewards, latent states, and winning chances.',
    analogy: 'Mastering a brand-new arcade cabinet without reading the manual — by noticing what buttons lead to higher scores and imagining future combos.',
    storySteps: [
      'Encode raw observation into a compact hidden latent state s₀.',
      'Roll forward imagined moves inside latent space using dynamics net g(s,a).',
      'Run MCTS planning scoring predicted reward & value.',
      'Update representation, dynamics, and prediction nets from real play.',
    ],
    howToReadGraph: 'Curved latent MCTS tree shows visit counts focusing on the winning center path without explicit board rules.',
    workedExample: {
      title: 'Three tiny learned networks',
      lines: [
        'h(obs) → latent state',
        'g(state, action) → predicted reward & next latent state',
        'f(state) → predicted best move & win chance',
      ],
      takeaway: 'You don’t need to hand-code game physics to plan smartly.',
    },
    formulaSymbols: [
      { sym: 'h, g, f', meaning: 'Representation, latent dynamics, and policy/value nets.' },
    ],
    mistakes: [
      'Picking MuZero when you already have a fast exact rules engine — AlphaZero learns simpler and cleaner then!',
    ],
  },
};
