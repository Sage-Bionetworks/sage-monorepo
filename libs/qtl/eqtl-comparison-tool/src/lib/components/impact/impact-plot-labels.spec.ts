import { splitBeforeLastWord } from './impact-plot-labels';

describe('splitBeforeLastWord', () => {
  it('splits a wrapping cell subclass label before its last word', () => {
    const longCellSubclassLabel = '(Layer 3-5 Intratelencephalic Excitatory Neuron 1)';
    expect(splitBeforeLastWord(longCellSubclassLabel)).toEqual({
      beforeLastWord: '(Layer 3-5 Intratelencephalic Excitatory Neuron ',
      lastWord: '1)',
    });
  });

  it('keeps a one-word label whole as its last word', () => {
    const oneWordCellSubclassLabel = '(Astrocyte)';
    expect(splitBeforeLastWord(oneWordCellSubclassLabel)).toEqual({
      beforeLastWord: '',
      lastWord: oneWordCellSubclassLabel,
    });
  });
});
