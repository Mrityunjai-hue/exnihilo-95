/**
 * src/components/Studio/ml/class/labs/NaiveBayesTextLab.tsx — Live Type-Your-Own-Message Spam Tester
 */

'use client';

import React, { useEffect, useMemo, useState } from 'react';

const SPAM_DOCS = [
  'free prize win cash urgent offer click now',
  'congratulations free bonus money winner claim',
  'urgent discount limited offer free gift',
  'win free crypto cash deal click link',
];
const HAM_DOCS = [
  'meeting notes project schedule tomorrow morning',
  'please review sql report before lunch',
  'team lunch update deadline next friday',
  'thanks for sending the clean code patch',
];

export interface NaiveBayesTextLabProps {
  algoId: string;
  alpha?: number;
  onMetricsChange?: (m: Record<string, string | number>) => void;
}

export const NaiveBayesTextLab: React.FC<NaiveBayesTextLabProps> = ({ algoId, alpha = 1, onMetricsChange }) => {
  const [msg, setMsg] = useState('urgent free meeting offer');
  const isBernoulli = algoId === 'cls_nb_bernoulli';

  const result = useMemo(() => {
    const tok = (s: string) => s.toLowerCase().match(/[a-z]+/g) ?? [];
    const spamCounts = new Map<string, number>();
    const hamCounts = new Map<string, number>();
    const vocab = new Set<string>();
    let totalS = 0, totalH = 0;

    for (const d of SPAM_DOCS) {
      const ws = isBernoulli ? [...new Set(tok(d))] : tok(d);
      for (const w of ws) { spamCounts.set(w, (spamCounts.get(w) ?? 0) + 1); vocab.add(w); totalS++; }
    }
    for (const d of HAM_DOCS) {
      const ws = isBernoulli ? [...new Set(tok(d))] : tok(d);
      for (const w of ws) { hamCounts.set(w, (hamCounts.get(w) ?? 0) + 1); vocab.add(w); totalH++; }
    }

    const inputWords = isBernoulli ? [...new Set(tok(msg))] : tok(msg);
    let score = 0;
    const rows = inputWords.map((w) => {
      const ps = ((spamCounts.get(w) ?? 0) + alpha) / ((isBernoulli ? SPAM_DOCS.length : totalS) + alpha * (isBernoulli ? 2 : vocab.size));
      const ph = ((hamCounts.get(w) ?? 0) + alpha) / ((isBernoulli ? HAM_DOCS.length : totalH) + alpha * (isBernoulli ? 2 : vocab.size));
      const lr = Math.log(ps / ph);
      score += lr;
      return { word: w, logOdds: lr };
    });

    const pSpam = 1 / (1 + Math.exp(-Math.max(-15, Math.min(15, score))));
    return { rows, pSpam, score, count: inputWords.length };
  }, [alpha, isBernoulli, msg]);

  useEffect(() => {
    const spamWords = result.rows.filter((r) => r.logOdds >= 0).length;
    onMetricsChange?.({
      'P(Spam)': `${Math.round(result.pSpam * 100)}%`,
      'P(Ham)': `${Math.round((1 - result.pSpam) * 100)}%`,
      Verdict: result.pSpam >= 0.5 ? 'SPAM' : 'HAM',
      'Log-Odds': result.score >= 0 ? `+${result.score.toFixed(2)}` : result.score.toFixed(2),
      Tokens: result.count,
      'Spam Hints': spamWords,
    });
  }, [onMetricsChange, result]);

  return (
    <div className="rl-arena" data-testid="nb-text-lab">
      <div className="rl-toolbar">
        <input
          type="text"
          className="mlc-search attn-input"
          value={msg}
          onChange={(e) => setMsg(e.target.value)}
          placeholder="Type any message to score Spam vs Ham…"
          aria-label="Test message for Naive Bayes"
        />
        <span className={`rl-score-pill ${result.pSpam >= 0.5 ? 'is-spam' : 'is-ham'}`}>
          {result.pSpam >= 0.5 ? `SPAM (${Math.round(result.pSpam * 100)}%)` : `HAM (${Math.round((1 - result.pSpam) * 100)}%)`}
        </span>
      </div>
      <div className="rl-stage" style={{ flexDirection: 'column', gap: 10 }}>
        <div className="nb-bars">
          {result.rows.map((r, i) => {
            const pct = Math.min(100, Math.abs(r.logOdds) * 38);
            const isSpam = r.logOdds >= 0;
            return (
              <div key={`${r.word}-${i}`} className="nb-row">
                <span className="nb-word">{r.word}</span>
                <div className="nb-track">
                  <div
                    className={`nb-fill ${isSpam ? 'is-spam' : 'is-ham'}`}
                    style={{ width: `${Math.max(8, pct)}%` }}
                  />
                </div>
                <b style={{ color: isSpam ? '#f87171' : '#34d399' }}>
                  {r.logOdds >= 0 ? `+${r.logOdds.toFixed(2)}` : r.logOdds.toFixed(2)}
                </b>
              </div>
            );
          })}
        </div>
        <p className="rl-tip" style={{ margin: 0 }}>
          {isBernoulli ? 'Bernoulli NB counts word presence (yes/no) once per message.' : 'Multinomial NB adds log P(word | spam) / P(word | ham) for every word token you type.'}
        </p>
      </div>
    </div>
  );
};
