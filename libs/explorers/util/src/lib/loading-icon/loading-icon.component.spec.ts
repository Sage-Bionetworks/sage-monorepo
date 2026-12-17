import { provideLoadingIconColors } from '@sagebionetworks/explorers/testing';
import { render, screen } from '@testing-library/angular';
import { DEFAULT_LOADING_ICON_LABEL, LoadingIconComponent } from './loading-icon.component';

async function setup(inputs: { label?: string } = {}) {
  return render(LoadingIconComponent, {
    inputs,
    providers: [provideLoadingIconColors()],
  });
}

describe('LoadingIconComponent', () => {
  it('shows a loading status named and announced with the default label', async () => {
    await setup();
    expect(screen.getByRole('status', { name: DEFAULT_LOADING_ICON_LABEL })).toHaveTextContent(
      DEFAULT_LOADING_ICON_LABEL,
    );
  });

  it('shows a loading status named and announced with the given label', async () => {
    const geneDetailsLoadingLabel = 'Loading gene details';
    await setup({ label: geneDetailsLoadingLabel });
    expect(screen.getByRole('status', { name: geneDetailsLoadingLabel })).toHaveTextContent(
      geneDetailsLoadingLabel,
    );
  });
});
