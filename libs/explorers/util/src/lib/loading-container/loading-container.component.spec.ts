import { provideLoadingIconColors } from '@sagebionetworks/explorers/testing';
import { render, screen } from '@testing-library/angular';
import { LoadingContainerComponent, loadingResultsLabel } from './loading-container.component';

async function setup(inputs: { count?: string } = {}) {
  return render(LoadingContainerComponent, {
    inputs,
    providers: [provideLoadingIconColors()],
  });
}

describe('LoadingContainerComponent', () => {
  it('names and announces the loading status with the loading text when the result count is unknown', async () => {
    await setup();
    expect(screen.getByRole('status', { name: loadingResultsLabel() })).toHaveTextContent(
      loadingResultsLabel(),
    );
  });

  it('names and announces the loading status with the loading text including the result count', async () => {
    const resultCount = 'over 200000';
    await setup({ count: resultCount });
    expect(
      screen.getByRole('status', { name: loadingResultsLabel(resultCount) }),
    ).toHaveTextContent(loadingResultsLabel(resultCount));
  });

  it('shows the loading text on screen without exposing it a second time to screen readers', async () => {
    await setup();
    expect(screen.getByText(loadingResultsLabel(), { selector: 'p' })).toHaveAttribute(
      'aria-hidden',
      'true',
    );
  });
});
