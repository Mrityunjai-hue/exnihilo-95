import { describe, expect, it } from 'vitest';
import {
  exportNlpPythonScript,
  getNlpPresetClasses,
  groupTextDuplicates,
  predictAndExplainText,
  trainNlpClassifier,
  type NlpAlgoId,
  type NlpClassBucket,
} from '../../engine/ml/nlp/textClassifierEngine';

describe('Phase 3 NLP Studio — Text Deduplication & 6-Way Classifier', () => {
  it('groups near-duplicate texts cleanly via token Jaccard >= 0.90', () => {
    const texts = [
      'Fast local SQL engine and effortless workflow',
      'fast local sql engine and effortless workflow!',
      'Crashes when importing messy CSV files',
    ];
    const dup = groupTextDuplicates(texts, 0.9);
    expect(dup.uniqueCount).toBe(2);
    expect(dup.duplicateCount).toBe(1);
    expect(dup.groupIds[0]).toBe(dup.groupIds[1]);
    expect(dup.groupIds[2]).not.toBe(dup.groupIds[0]);
  });

  it('trains all 6 real algorithms on Sentiment, Spam, Intent, and Language presets', () => {
    const algos: NlpAlgoId[] = ['logistic', 'cnb', 'mnb', 'svm', 'centroid', 'char_ngram'];
    for (const algo of algos) {
      const b = trainNlpClassifier(getNlpPresetClasses('sentiment'), 'sentiment', { algo });
      expect(b.algo).toBe(algo);
      expect(b.race.length).toBe(7); // 6 algos + Majority Baseline
      expect(b.vocab.length).toBeGreaterThan(10);
      expect(Number.isFinite(b.testAcc)).toBe(true);
    }

    const spam = trainNlpClassifier(getNlpPresetClasses('spam'), 'spam', { algo: 'auto' });
    expect(spam.algo).toBe('cnb');
    const spamPred = predictAndExplainText(spam, 'URGENT!! Claim FREE $500 prize NOW https://win.example', 0.6);
    expect(spamPred.label).toBe('Spam');
    expect(spamPred.unseenVocab).toBe(false);

    const lang = trainNlpClassifier(getNlpPresetClasses('language'), 'language', { algo: 'auto' });
    expect(lang.algo).toBe('char_ngram');
    const frPred = predictAndExplainText(lang, 'Bonjour mon ami merci beaucoup pour votre reponse', 0.5);
    expect(frPred.label).toBe('French');
  });

  it('Red-Team: flags Unseen Vocabulary and abstains on "xyzzy blorp" instead of predicting 99%', () => {
    const b = trainNlpClassifier(getNlpPresetClasses('sentiment'), 'sentiment', { algo: 'logistic' });
    expect(b.history.length).toBeGreaterThanOrEqual(8);
    expect(b.history[b.history.length - 1].trainLoss).toBeLessThan(b.history[0].trainLoss);

    const oov = predictAndExplainText(b, 'xyzzy blorp qwertz', 0.6);
    expect(oov.unseenVocab).toBe(true);
    expect(oov.isUncertain).toBe(true);
    expect(oov.label).toBe('Unknown');
    expect(oov.knownTokenCount).toBe(0);
  });

  it('Red-Team: duplicate bursts emit DUPLICATE_BURST and refuse fake 100% test accuracy', () => {
    const dupClasses: NlpClassBucket[] = [
      { id: 'a', name: 'Positive', enabled: true, texts: Array.from({ length: 15 }, () => 'Great app super fast') },
      { id: 'b', name: 'Negative', enabled: true, texts: Array.from({ length: 15 }, () => 'Terrible slow crash') },
    ];
    const b = trainNlpClassifier(dupClasses, 'sentiment', { algo: 'auto' });
    expect(b.insufficientTestData).toBe(true);
    expect(b.warnings.some((w) => w.code === 'DUPLICATE_BURST')).toBe(true);
    expect(b.warnings.some((w) => w.code === 'SMALL_TEST_SET')).toBe(true);
  });

  it('exports self-contained zero-pickle Python inference module matching trained labels', () => {
    const b = trainNlpClassifier(getNlpPresetClasses('intent'), 'intent', { algo: 'logistic' });
    const py = exportNlpPythonScript(b);
    expect(py).toContain('def predict(text: str):');
    expect(py).toContain('"Billing"');
    expect(py).toContain('"Bug Report"');
    expect(py).toContain('"Feature Request"');
    expect(py).not.toContain('pickle');
  });
});
