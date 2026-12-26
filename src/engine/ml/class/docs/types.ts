/**
 * src/engine/ml/class/docs/types.ts — Strict Schema for Beginner-First Student Docs (102 Algos)
 *
 * Every algorithm gets its own genuinely written simple-English guide — zero boilerplate filler.
 */

export interface MlParamEffect {
  low: string;
  high: string;
}

export interface MlAlgoDoc {
  plainSummary: string;
  analogy: string;
  storySteps: string[];
  howToReadGraph: string;
  workedExample: {
    title: string;
    lines: string[];
    takeaway: string;
  };
  formulaSymbols: Array<{ sym: string; meaning: string }>;
  paramEffects?: Record<string, MlParamEffect>;
  mistakes: string[];
  needsLabels: 'Yes' | 'No' | 'Few' | 'Self' | 'Rewards';
}
