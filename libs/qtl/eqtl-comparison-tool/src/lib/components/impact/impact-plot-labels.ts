export function impactPlotLoadingLabel(plotTitle: string): string {
  return `Loading ${plotTitle}`;
}

export function impactPlotInfoLabel(plotTitle: string): string {
  return `More information about ${plotTitle}`;
}

export interface CaptionTextSplit {
  beforeLastWord: string;
  lastWord: string;
}

// A caption template keeps the last word on one line with the info button after it.
export function splitBeforeLastWord(text: string): CaptionTextSplit {
  const lastWordStart = text.lastIndexOf(' ') + 1;
  return { beforeLastWord: text.slice(0, lastWordStart), lastWord: text.slice(lastWordStart) };
}
