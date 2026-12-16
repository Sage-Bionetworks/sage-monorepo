import { MAX_PIN_LIMIT } from './comparison-tool';
import {
  getPinLimitWarning,
  getToastDurationMs,
  TOAST_DURATION_PER_WORD_MS,
  TOAST_MIN_DURATION_MS,
} from './toasts';

const PROTEIN_NOUNS = {
  viewNoun: { singular: 'Protein', plural: 'Proteins' },
  parentNoun: { singular: 'Gene', plural: 'Genes' },
};

describe('getToastDurationMs', () => {
  it('gives a short message the minimum duration', () => {
    const shortMessage = getPinLimitWarning(MAX_PIN_LIMIT, MAX_PIN_LIMIT);

    expect(getToastDurationMs(shortMessage)).toBe(TOAST_MIN_DURATION_MS);
  });

  it('gives a long message enough time to read each of its words', () => {
    const longMessage = getPinLimitWarning(9, MAX_PIN_LIMIT, PROTEIN_NOUNS);
    const longMessageWordCount = 30;

    expect(getToastDurationMs(longMessage)).toBe(longMessageWordCount * TOAST_DURATION_PER_WORD_MS);
  });
});
