import { Component, ElementRef, ViewChild } from '@angular/core';
import { DownloadNote } from '@sagebionetworks/explorers/models';
import { applicationConfig, Meta, StoryObj } from '@storybook/angular';
import { MessageService } from 'primeng/api';
import { Button } from 'primeng/button';
import { FILE_TYPE_PNG } from '../base-download-dom-image/file-types';
import { DownloadDomImageComponent } from './download-dom-image.component';

@Component({
  selector: 'explorers-download-dom-image-wrapper',
  template: `
    <div>
      <explorers-download-dom-image
        [target]="plot"
        [filename]="filename"
        [heading]="heading"
        [buttonLabel]="buttonLabel"
        [buttonTooltip]="buttonTooltip"
        [note]="note"
        [hasCsvDownload]="hasCsvDownload"
        [data]="data"
        [buttonVariant]="buttonVariant"
        [buttonFluid]="buttonFluid"
        [buttonIconPosition]="buttonIconPosition"
        [directDownloadFileType]="directDownloadFileType"
      />
      <div
        #plot
        style="width:300px;height:200px;background:#e0e0e0;display:flex;align-items:center;justify-content:center;"
      >
        <span>Plot Area</span>
      </div>
    </div>
  `,
  standalone: true,
  imports: [DownloadDomImageComponent],
})
class StorybookDownloadDomImageWrapper {
  @ViewChild('plot', { static: true }) plotRef!: ElementRef<HTMLElement>;
  filename = 'my-plot';
  heading = 'Download this plot as:';
  buttonLabel = '';
  buttonTooltip = '';
  note?: DownloadNote;
  hasCsvDownload = false;
  data: string[][] = [
    ['Column 1', 'Column 2'],
    ['Data 1', 'Data 2'],
  ];
  buttonVariant: Button['variant'] = undefined;
  buttonFluid = false;
  buttonIconPosition: 'left' | 'right' = 'left';
  directDownloadFileType?: string;

  getTarget = () => this.plotRef.nativeElement;
}

const meta: Meta<StorybookDownloadDomImageWrapper> = {
  title: 'UI/DownloadDomImageComponent',
  component: StorybookDownloadDomImageWrapper,
  decorators: [applicationConfig({ providers: [MessageService] })],
  args: {
    filename: 'plot',
    heading: 'Download this plot as:',
  },
  argTypes: {
    data: { control: false },
  },
};
export default meta;
type Story = StoryObj<StorybookDownloadDomImageWrapper>;

export const IconActionButton: Story = {
  args: {
    buttonLabel: '',
  },
};

export const TextActionButton: Story = {
  args: {
    buttonLabel: 'Download',
  },
};

export const CsvData: Story = {
  args: {
    buttonLabel: 'Download',
    hasCsvDownload: true,
    data: [
      ['X', 'Y'],
      ['1', '2'],
      ['3', '4'],
    ],
  },
};

export const WithTooltipAndNote: Story = {
  args: {
    buttonLabel: 'Download Pins',
    buttonTooltip: 'Download pinned results',
    heading: 'Download pinned results as:',
    hasCsvDownload: true,
    note: {
      textBefore: 'See the ',
      linkText: 'Model AD Explorer documentation',
      linkUrl: 'https://help.adknowledgeportal.org/',
      textAfter:
        ' for links to the study-specific data files, metadata files, and methods documentation.',
    },
  },
};

export const DirectDownloadWithoutDialog: Story = {
  args: {
    filename: 'rs2120461_RERE_Astro',
    buttonLabel: 'Download Selected Variant',
    buttonVariant: 'outlined',
    buttonFluid: true,
    buttonIconPosition: 'right',
    directDownloadFileType: FILE_TYPE_PNG,
  },
};
