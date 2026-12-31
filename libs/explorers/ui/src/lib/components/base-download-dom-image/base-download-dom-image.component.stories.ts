import { applicationConfig, Meta, StoryObj } from '@storybook/angular';
import { MessageService } from 'primeng/api';
import { screen, userEvent, within } from 'storybook/test';
import { BaseDownloadDomImageComponent } from './base-download-dom-image.component';
import { FILE_TYPE_PNG } from './file-types';

const directDownloadLabel = 'Download Selected Variant';
const dialogTriggerLabel = 'Download Pins';
const dialogHeading = 'Download pinned results as:';
const dialogButtonLabel = 'Download';

// Never finishes, so each story stays in the state its play function starts
const downloadThatNeverFinishes = () => new Promise<void>(() => undefined);

const meta: Meta<BaseDownloadDomImageComponent> = {
  title: 'UI/BaseDownloadDomImageComponent',
  component: BaseDownloadDomImageComponent,
  decorators: [applicationConfig({ providers: [MessageService] })],
  args: {
    filename: 'rs2120461_RERE_Astro',
    performDownload: downloadThatNeverFinishes,
  },
  argTypes: {
    performDownload: { control: false },
  },
};
export default meta;
type Story = StoryObj<BaseDownloadDomImageComponent>;

export const PreparingDirectDownload: Story = {
  args: {
    buttonLabel: directDownloadLabel,
    buttonVariant: 'outlined',
    buttonFluid: true,
    buttonIconPosition: 'right',
    directDownloadFileType: FILE_TYPE_PNG,
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: directDownloadLabel }));
  },
};

export const PreparingDownloadInDialog: Story = {
  args: {
    buttonLabel: dialogTriggerLabel,
    heading: dialogHeading,
    modalButtonLabel: dialogButtonLabel,
    hasCsvDownload: true,
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: dialogTriggerLabel }));
    const dialog = await screen.findByRole('dialog', { name: dialogHeading });
    await userEvent.click(within(dialog).getByRole('button', { name: dialogButtonLabel }));
  },
};
