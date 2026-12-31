import { provideHttpClient } from '@angular/common/http';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { SvgIconService, SynapseApiService } from '@sagebionetworks/explorers/services';
import {
  mockSvgTestId,
  provideLoadingIconColors,
  SvgIconServiceStub,
  synapseWikiMock,
} from '@sagebionetworks/explorers/testing';
import { render, screen, waitFor } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { ButtonModule } from 'primeng/button';
import { PopoverModule } from 'primeng/popover';
import { of } from 'rxjs';
import { POPOVER_LINK_ICON_ALT_TEXT, PopoverLinkComponent } from './popover-link.component';

const defaultWikiParams = { ownerId: 'syn618276', wikiId: '618276' };
const mockRenderedHtml = 'Some wiki content';
const mockSynapseApiService = { getWikiMarkdown: jest.fn(), renderHtml: jest.fn() };
mockSynapseApiService.getWikiMarkdown.mockReturnValue(of(synapseWikiMock));
mockSynapseApiService.renderHtml.mockReturnValue(mockRenderedHtml);

async function setup(wikiParams = defaultWikiParams, ariaLabel?: string) {
  const user = userEvent.setup();
  const component = await render(PopoverLinkComponent, {
    providers: [
      provideHttpClient(),
      { provide: SvgIconService, useClass: SvgIconServiceStub },
      provideNoopAnimations(),
      ...provideLoadingIconColors(),
    ],
    componentInputs: {
      wikiParams: wikiParams,
      ariaLabel,
    },
    imports: [ButtonModule, PopoverLinkComponent, PopoverModule],
    componentProviders: [{ provide: SynapseApiService, useValue: mockSynapseApiService }],
  });
  return { user, component };
}

describe('Component: Popover Link', () => {
  it('should create', async () => {
    await setup();
    const icon = screen.getByTestId(mockSvgTestId);
    expect(icon).toBeVisible();
  });

  it('names its button after the icon when no accessible name is given', async () => {
    await setup();
    expect(screen.getByRole('button', { name: POPOVER_LINK_ICON_ALT_TEXT })).toBeVisible();
  });

  it('names its button with the given accessible name', async () => {
    const accessibleName = 'More information about Gene Comparison';
    await setup(defaultWikiParams, accessibleName);
    expect(screen.getByRole('button', { name: accessibleName })).toBeVisible();
  });

  it('should open and close popover on click', async () => {
    const { user } = await setup();

    const button = screen.getByRole('button');
    await user.click(button);

    await waitFor(() => {
      expect(mockSynapseApiService.getWikiMarkdown).toHaveBeenCalledTimes(1);
      expect(mockSynapseApiService.renderHtml).toHaveBeenCalledTimes(1);
    });

    const dialogContent = await screen.findByText(mockRenderedHtml);
    expect(dialogContent).toBeInTheDocument();

    await user.click(button);
    await waitFor(() => {
      expect(dialogContent).not.toBeInTheDocument();
    });
  });
});
