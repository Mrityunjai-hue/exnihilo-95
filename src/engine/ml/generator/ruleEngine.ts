/**
 * src/engine/ml/generator/ruleEngine.ts — Safe Zero-eval() Causal Rule Interpreter
 *
 * Security Gate #14: Strictly evaluates declarative JSON AST rules ({ column, op, value, effect }).
 * Never uses eval() or new Function().
 */

import type { CausalRule } from '../../../types/ml';

export type RowMap = Record<string, string | number | boolean | null>;

export function matchesCausalRule(rule: CausalRule, row: RowMap): boolean {
  const actual = row[rule.column];
  if (actual === null || actual === undefined) return false;
  const target = rule.value;

  switch (rule.op) {
    case '==':
      return String(actual).toLowerCase() === String(target).toLowerCase();
    case '!=':
      return String(actual).toLowerCase() !== String(target).toLowerCase();
    case '<':
      return Number(actual) < Number(target);
    case '<=':
      return Number(actual) <= Number(target);
    case '>':
      return Number(actual) > Number(target);
    case '>=':
      return Number(actual) >= Number(target);
    default:
      return false;
  }
}

export function computeRuleScore(rules: CausalRule[], row: RowMap, intercept = 0): number {
  let score = Number.isFinite(intercept) ? intercept : 0;
  for (let i = 0; i < Math.min(rules.length, 64); i++) {
    const r = rules[i];
    if (!Number.isFinite(r.effect)) continue;
    if (matchesCausalRule(r, row)) {
      score += r.effect;
    }
  }
  return score;
}

export function sigmoid(x: number): number {
  if (x > 30) return 1;
  if (x < -30) return 0;
  return 1 / (1 + Math.exp(-x));
}
