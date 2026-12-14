import {
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  ViewChild,
  ViewEncapsulation,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FontAwesomeModule } from '@fortawesome/angular-fontawesome';
import { faDownload, faSpinner } from '@fortawesome/free-solid-svg-icons';
import { DownloadNote } from '@sagebionetworks/explorers/models';
import { LoggerService, ToastNotificationService } from '@sagebionetworks/explorers/services';
import { Button, ButtonModule } from 'primeng/button';
import { Popover, PopoverModule } from 'primeng/popover';
import { RadioButtonModule } from 'primeng/radiobutton';
import { TooltipModule } from 'primeng/tooltip';
import { FILE_TYPE_CSV, FILE_TYPE_JPEG, FILE_TYPE_PNG } from './file-types';

interface Type {
  value: string;
  label: string;
}

@Component({
  selector: 'explorers-base-download-dom-image',
  imports: [
    FormsModule,
    PopoverModule,
    RadioButtonModule,
    ButtonModule,
    FontAwesomeModule,
    TooltipModule,
  ],
  templateUrl: './base-download-dom-image.component.html',
  styleUrls: ['./base-download-dom-image.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class BaseDownloadDomImageComponent {
  heading = input('Download this plot as:');
  modalButtonLabel = input('Download');
  buttonLabel = input('Download');
  buttonTooltip = input('');
  buttonVariant = input<Button['variant']>();
  buttonFluid = input(false);
  showButtonIcon = input(true);
  note = input<DownloadNote>();
  filename = input.required();
  performDownload = input.required<(fileType: string) => Promise<void>>();
  hasCsvDownload = input<boolean>(false);
  hasImageDownload = input<boolean>(true);
  disabled = input<boolean>(false);

  readonly actionButtonVariant = computed(
    () => this.buttonVariant() ?? (this.buttonLabel() ? 'text' : undefined),
  );

  downloadIcon = faDownload;
  spinnerIcon = faSpinner;

  types = computed(() => {
    const hasCsv = this.hasCsvDownload();
    const hasImage = this.hasImageDownload();

    const imageTypes: Type[] = [
      { value: FILE_TYPE_PNG, label: hasCsv ? 'PNG image' : 'PNG' },
      { value: FILE_TYPE_JPEG, label: hasCsv ? 'JPEG image' : 'JPEG' },
    ];

    const csvType: Type = { value: FILE_TYPE_CSV, label: 'CSV data' };

    if (hasImage && hasCsv) return [...imageTypes, csvType];
    if (hasImage) return imageTypes;
    if (hasCsv) return [csvType];
    return [];
  });

  selectedType = signal('');

  constructor() {
    effect(() => {
      const types = this.types();
      if (types.length > 0) {
        this.selectedType.set(types[0].value);
      }
    });
  }

  private readonly logger = inject(LoggerService).forSource('BaseDownloadDomImageComponent');
  private readonly toastNotificationService = inject(ToastNotificationService);

  error = signal('');
  isLoading = signal(false);
  resizeTimer: ReturnType<typeof setTimeout> | number = 0;

  @ViewChild('op', { static: true }) popover: Popover = {} as Popover;

  async download() {
    if (this.isLoading() || this.disabled()) return;

    this.error.set('');
    this.isLoading.set(true);

    try {
      // Yield so the loading spinner paints before expensive DOM serialization starts
      await this.waitForNextPaint();
      await this.performDownload()(this.selectedType());
      this.hide();
    } catch (err) {
      // the popover stays open with its own message; the toast makes the failure hard to miss
      this.error.set('Oops, something went wrong!');
      this.toastNotificationService.showError(
        'Something went wrong while preparing the download. Please try again.',
      );
      this.logger.error('Error preparing download', {
        error: err,
        data: { fileType: this.selectedType() },
      });
    } finally {
      this.isLoading.set(false);
    }
  }

  hide() {
    this.error.set('');
    this.popover.hide();
  }

  onRotate() {
    this.hide();
  }

  onResize() {
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      this.hide();
    }, 0);
  }

  private waitForNextPaint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }
}
