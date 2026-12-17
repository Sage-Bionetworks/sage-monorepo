import { Component, input } from '@angular/core';
import { DownloadNote } from '@sagebionetworks/explorers/models';
import { saveAs } from 'file-saver';
import { Button } from 'primeng/button';
import { BaseDownloadDomImageComponent } from '../base-download-dom-image/base-download-dom-image.component';
import {
  captureDomToBlob,
  csvDataToBlob,
  CSV_MIME_TYPE,
  DomCaptureOptions,
} from '@sagebionetworks/explorers/util';
import {
  FILE_TYPE_CSV,
  IMAGE_FILE_TYPE_MIME_TYPES,
  ImageFileType,
  isImageFileType,
} from '../base-download-dom-image/file-types';

@Component({
  selector: 'explorers-download-dom-image',
  imports: [BaseDownloadDomImageComponent],
  templateUrl: './download-dom-image.component.html',
  styleUrls: ['./download-dom-image.component.scss'],
})
export class DownloadDomImageComponent {
  target = input.required<HTMLElement>();
  heading = input('Download this plot as:');
  filename = input.required();
  buttonLabel = input('');
  buttonTooltip = input('');
  note = input<DownloadNote>();
  hasCsvDownload = input<boolean>(false);
  hasImageDownload = input<boolean>(true);
  data = input<string[][]>([]);
  downloadImagePaddingPx = input<number>();
  imageCaptureOptions = input<Omit<DomCaptureOptions, 'paddingPx'>>({});
  disabled = input<boolean>(false);
  buttonVariant = input<Button['variant']>();
  buttonFluid = input(false);
  buttonIconPosition = input<'left' | 'right'>('left');
  /** When set, the button downloads this file type right away instead of opening the dialog. */
  directDownloadFileType = input<string>();

  performDownload = async (fileType: string): Promise<void> => {
    if (isImageFileType(fileType)) {
      await this.downloadImage(fileType);
    }
    if (fileType === FILE_TYPE_CSV) {
      await this.downloadCsvData(fileType);
    }
  };

  downloadImage = async (fileType: ImageFileType): Promise<void> => {
    const target = this.target();
    const filename = this.filename();
    const blob = await captureDomToBlob(target, IMAGE_FILE_TYPE_MIME_TYPES[fileType], {
      ...this.imageCaptureOptions(),
      paddingPx: this.downloadImagePaddingPx() ?? 0,
    });
    if (!blob) {
      // throwing keeps the popover open and surfaces the base component's error message
      throw new Error(`Failed to capture the plot image for download: ${filename}`);
    }
    saveAs(blob, filename + fileType);
  };

  downloadCsvData = async (fileType: string): Promise<void> => {
    const data = this.data();

    if (!data || data.length === 0) {
      const emptyBlob = new Blob([], { type: CSV_MIME_TYPE });
      saveAs(emptyBlob, this.filename() + fileType);
      return;
    }

    saveAs(csvDataToBlob(data), this.filename() + fileType);
  };
}
