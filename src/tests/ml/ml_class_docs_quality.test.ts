import { describe, expect, it } from 'vitest';
import { ALL_ML_CLASS_ALGOS } from '../../engine/ml/class/catalog';
import { ALL_ALGO_DOCS } from '../../engine/ml/class/docs';

describe('ExNihilo ML Class — Student Documentation Quality Gate (All 102 Algorithms)', () => {
  it('provides unique, custom, beginner-friendly docs with ZERO boilerplate for every algorithm', () => {
    const analogies = new Set<string>();
    const banned = ['reliable tool in the', 'TODO', 'placeholder', 'lorem ipsum'];

    for (const spec of ALL_ML_CLASS_ALGOS) {
      const doc = ALL_ALGO_DOCS[spec.id];
      expect(doc, `Missing doc for ${spec.id}`).toBeDefined();
      expect(doc.plainSummary.length, `${spec.id} plainSummary too short`).toBeGreaterThan(60);
      expect(doc.analogy.length, `${spec.id} analogy too short`).toBeGreaterThan(35);
      expect(doc.storySteps.length, `${spec.id} needs >=3 storySteps`).toBeGreaterThanOrEqual(3);
      expect(doc.howToReadGraph.length, `${spec.id} howToReadGraph too short`).toBeGreaterThan(30);
      expect(doc.workedExample.lines.length, `${spec.id} missing workedExample lines`).toBeGreaterThanOrEqual(1);
      expect(doc.workedExample.takeaway.length, `${spec.id} missing workedExample takeaway`).toBeGreaterThan(15);
      expect(doc.formulaSymbols.length, `${spec.id} missing formulaSymbols`).toBeGreaterThanOrEqual(1);
      expect(doc.mistakes.length, `${spec.id} missing beginner mistakes`).toBeGreaterThanOrEqual(1);

      const allText = `${doc.plainSummary} ${doc.analogy} ${doc.howToReadGraph}`.toLowerCase();
      for (const phrase of banned) {
        expect(allText.includes(phrase), `${spec.id} contains banned boilerplate: ${phrase}`).toBe(false);
      }

      expect(analogies.has(doc.analogy), `${spec.id} duplicates an analogy`).toBe(false);
      analogies.add(doc.analogy);
    }
  });
});
