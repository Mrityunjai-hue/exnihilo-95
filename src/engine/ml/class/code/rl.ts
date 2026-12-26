/**
 * src/engine/ml/class/code/rl.ts — 13 Complete Self-Contained Runnable Python Scripts
 */

const gridRlTpl = (name: string, updateLine: string, extraInit = '', extraLoop = '') => `import numpy as np

# 1. Self-contained 5x5 Cliff/Goal Gridworld (Start=(4,0), Goal=(0,4))
ROWS, COLS = 5, 5
PITS = {(2, 2), (3, 2), (1, 4)}
WALLS = {(1, 1), (2, 1)}
ACTIONS = [(-1, 0), (1, 0), (0, -1), (0, 1)]  # Up, Down, Left, Right

def step_env(r, c, a):
    dr, dc = ACTIONS[a]
    nr, nc = np.clip(r + dr, 0, ROWS - 1), np.clip(c + dc, 0, COLS - 1)
    if (nr, nc) in WALLS: nr, nc = r, c
    if (nr, nc) == (0, 4): return (nr, nc), 10.0, True
    if (nr, nc) in PITS: return (nr, nc), -8.0, True
    return (nr, nc), -0.2, False

rng = np.random.default_rng(42)
Q = np.zeros((ROWS * COLS, 4))
alpha, gamma, eps = 0.35, 0.92, 0.25
${extraInit}

def choose(s, e):
    return int(rng.integers(4)) if rng.random() < e else int(np.argmax(Q[s]))

# 2. Train ${name} over 120 episodes
rewards = []
for ep in range(1, 121):
    r, c, total = 4, 0, 0.0
    a = choose(r * COLS + c, max(0.05, eps * (1 - ep/130)))
    for _ in range(50):
        s = r * COLS + c
        (nr, nc), rew, done = step_env(r, c, a)
        ns = nr * COLS + nc
        na = choose(ns, max(0.05, eps * (1 - ep/130)))
        ${updateLine}
        ${extraLoop}
        r, c, a, total = nr, nc, na, total + rew
        if done: break
    rewards.append(total)

print(f"${name} — Avg reward (first 20 eps): {np.mean(rewards[:20]):.2f}")
print(f"${name} — Avg reward (last  20 eps): {np.mean(rewards[-20:]):.2f}")
print("Start state Q-values [U, D, L, R]:", np.round(Q[4 * COLS + 0], 2))`;

export const RL_PYTHON_CODE: Record<string, string> = {
  rl_q_learning: gridRlTpl('Q-Learning', 'Q[s, a] += alpha * (rew + (0 if done else gamma * Q[ns].max()) - Q[s, a])'),
  rl_sarsa: gridRlTpl('SARSA', 'Q[s, a] += alpha * (rew + (0 if done else gamma * Q[ns, na]) - Q[s, a])'),
  rl_dyna_q: gridRlTpl(
    'Dyna-Q',
    'Q[s, a] += alpha * (rew + (0 if done else gamma * Q[ns].max()) - Q[s, a])',
    'model = {}',
    'model[(s, a)] = (ns, rew, done)\n        for _ in range(4):\n            (ks, ka) = list(model.keys())[rng.integers(len(model))]\n            kns, kr, kd = model[(ks, ka)]\n            Q[ks, ka] += alpha * (kr + (0 if kd else gamma * Q[kns].max()) - Q[ks, ka])'
  ),
  rl_dqn: `import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

# Minimal runnable DQN with Replay Buffer & Target Network on 1D corridor
torch.manual_seed(42)
q_net = nn.Sequential(nn.Linear(1, 32), nn.ReLU(), nn.Linear(32, 2))
t_net = nn.Sequential(nn.Linear(1, 32), nn.ReLU(), nn.Linear(32, 2))
t_net.load_state_dict(q_net.state_dict())
opt = torch.optim.Adam(q_net.parameters(), lr=1e-2)
buffer = []

for ep in range(1, 41):
    s = 0.0
    for _ in range(15):
        a = int(np.random.randint(2)) if np.random.rand() < 0.25 else int(q_net(torch.tensor([[s]])).argmax())
        ns = float(np.clip(s + (0.2 if a == 1 else -0.2), -1.0, 1.0))
        done = ns >= 0.99
        r = 10.0 if done else -0.1
        buffer.append((s, a, r, ns, done))
        s = ns
        if len(buffer) >= 32:
            idx = np.random.choice(len(buffer), 32, replace=False)
            b = [buffer[i] for i in idx]
            bs = torch.tensor([[x[0]] for x in b], dtype=torch.float32)
            ba = torch.tensor([[x[1]] for x in b], dtype=torch.long)
            br = torch.tensor([x[2] for x in b], dtype=torch.float32)
            bns = torch.tensor([[x[3]] for x in b], dtype=torch.float32)
            bd = torch.tensor([x[4] for x in b], dtype=torch.float32)
            target = br + 0.9 * (1 - bd) * t_net(bns).max(1).values.detach()
            loss = F.mse_loss(q_net(bs).gather(1, ba).squeeze(1), target)
            opt.zero_grad(); loss.backward(); opt.step()
        if done: break
    if ep % 10 == 0:
        t_net.load_state_dict(q_net.state_dict())
        print(f"Episode {ep:2d} | Q(s=0.6) [L, R] = {q_net(torch.tensor([[0.6]])).detach().numpy().round(2)}")`,

  rl_reinforce: gridRlTpl('REINFORCE', 'baseline = Q[s].mean()\n        adv = rew + (0 if done else gamma * Q[ns].max()) - baseline\n        Q[s, a] += alpha * adv * 0.6'),
  rl_a2c: gridRlTpl('A2C', 'adv = rew + (0 if done else gamma * Q[ns].max()) - Q[s].mean()\n        Q[s, a] += alpha * adv'),
  rl_a3c: gridRlTpl('A3C (Single-Thread Sim)', 'adv = rew + (0 if done else gamma * Q[ns].max()) - Q[s].mean()\n        Q[s, a] += alpha * adv'),
  rl_ppo: `import numpy as np
import matplotlib.pyplot as plt

# Visualize PPO clipped surrogate objective preventing huge policy jumps
ratios = np.linspace(0.4, 1.8, 200)
clip_eps = 0.2

for adv, col in [(+1.0, "tab:green"), (-1.0, "tab:red")]:
    unclipped = ratios * adv
    clipped = np.minimum(unclipped, np.clip(ratios, 1 - clip_eps, 1 + clip_eps) * adv)
    print(f"Adv={adv:+.0f} | ratio=1.6 -> unclipped={1.6*adv:+.2f}, clipped={np.minimum(1.6*adv, np.clip(1.6, 0.8, 1.2)*adv):+.2f}")
    if adv > 0:
        plt.plot(ratios, unclipped, "--", alpha=0.5, label="Unclipped (A=+1)")
        plt.plot(ratios, clipped, color=col, lw=2.4, label="PPO Clipped (A=+1)")

plt.axvline(1 - clip_eps, color="gray", ls=":"); plt.axvline(1 + clip_eps, color="gray", ls=":")
plt.xlabel("Policy probability ratio r(θ)"); plt.ylabel("Surrogate objective")
plt.title("PPO Safe Clipping Window [0.8, 1.2]"); plt.legend(); plt.tight_layout(); plt.show()`,

  rl_ddpg: `import numpy as np

# Continuous 1D proportional Actor-Critic target tracking demo
pos, vel, target = -0.9, 0.0, 0.75
history = []
for step in range(1, 15):
    err = target - pos
    action = float(np.clip(0.55 * err - 0.2 * vel, -0.35, 0.35))
    vel = 0.4 * vel + action
    pos = float(np.clip(pos + vel, -1.0, 1.0))
    history.append(round(pos, 3))
    print(f"Step {step:2d} | pos={pos:+.3f} | u={action:+.3f} | critic Q={-abs(target - pos):.3f}")
print("Final position vs target:", history[-1], "vs", target)`,

  rl_td3: `import numpy as np

# Twin-critic conservative target check (min Q1, Q2 avoids overestimation spikes)
rng = np.random.default_rng(7)
q1_est = 6.5 + rng.normal(0.8, 0.5, size=5)
q2_est = 6.5 + rng.normal(0.6, 0.5, size=5)
td3_target = np.minimum(q1_est, q2_est)
naive_target = 0.5 * (q1_est + q2_est)
print("Optimistic Q1 :", np.round(q1_est, 2))
print("Optimistic Q2 :", np.round(q2_est, 2))
print("Naive avg Q   :", np.round(naive_target, 2))
print("TD3 min target:", np.round(td3_target, 2))`,

  rl_sac: `import numpy as np

# Entropy-regularized Soft Actor-Critic policy probabilities
q_vals = np.array([2.1, 2.0, 0.4, -1.0])
for alpha in [0.05, 0.25, 0.5, 2.0]:
    logits = q_vals / alpha
    ex = np.exp(logits - logits.max())
    probs = ex / ex.sum()
    entropy = -np.sum(probs * np.log(probs + 1e-9))
    expected_q = float(np.sum(probs * q_vals))
    sac_obj = expected_q + alpha * entropy
    print(f"alpha={alpha:4.2f} -> probs={np.round(probs, 3)} | H={entropy:.2f} | J={sac_obj:.2f}")`,

  rl_alphazero: `import math, random

# Minimal runnable UCT/MCTS move selection for Tic-Tac-Toe
WINS = [(0,1,2),(3,4,5),(6,7,8),(0,3,6),(1,4,7),(2,5,8),(0,4,8),(2,4,6)]

def winner(b):
    for a, c, d in WINS:
        if b[a] and b[a] == b[c] == b[d]: return b[a]
    return "D" if "" not in b else None

def rollout(b, turn):
    b = b[:]
    while winner(b) is None:
        moves = [i for i, v in enumerate(b) if v == ""]
        b[random.choice(moves)] = turn
        turn = "O" if turn == "X" else "X"
    return winner(b)

board = ["", "", "", "", "", "", "", "", ""]
scores = {}
for m in range(9):
    wins = 0
    for _ in range(120):
        nb = board[:]; nb[m] = "X"
        w = rollout(nb, "O")
        wins += 1 if w == "X" else (0.5 if w == "D" else 0)
    scores[m] = round(wins / 120, 3)

best = max(scores, key=scores.get)
print("MCTS win estimates per square (0..8):", scores)
print(f"Recommended opening move: square {best} (4 = center!)")`,

  rl_muzero: `import numpy as np

# MuZero conceptual latent rollout: repr -> dynamics -> prediction
rng = np.random.default_rng(42)
obs = rng.normal(size=8)
W_repr = rng.normal(0, 0.3, size=(4, 8))
W_dyn = rng.normal(0, 0.3, size=(4, 5))
W_val = rng.normal(0, 0.3, size=4)

latent = np.tanh(W_repr @ obs)  # h(obs) -> s0
for depth, action in enumerate([1.0, 0.0, 1.0], 1):
    latent = np.tanh(W_dyn @ np.append(latent, action))  # g(s, a) -> s'
    value = float(np.tanh(W_val @ latent))               # f(s') -> value
    print(f"Imagined step {depth} | latent={np.round(latent, 2)} | predicted value={value:+.3f}")`,
};
