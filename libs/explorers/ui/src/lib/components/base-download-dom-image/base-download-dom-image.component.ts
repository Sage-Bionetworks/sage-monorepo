import { DOCUMENT } from '@angular/common';
import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  Renderer2,
  signal,
  ViewChild,
  viewChild,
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

export const PREPARING_DOWNLOAD_LABEL = 'Preparing download...';
export const DOWNLOAD_FAILED_TEXT = 'Oops, something went wrong!';
export const PREPARE_DOWNLOAD_ERROR_MESSAGE = 'Error preparing download';
export const DOWNLOAD_CONTROL_NOT_ON_PAGE_MESSAGE =
  'The download dialog or button was not on the page, so the page was not blocked during the download';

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
  buttonIconPosition = input<'left' | 'right'>('left');
  /** When set, the button downloads this file type right away instead of opening the dialog. */
  directDownloadFileType = input<string>();
  note = input<DownloadNote>();
  filename = input.required();
  performDownload = input.required<(fileType: string) => Promise<void>>();
  hasCsvDownload = input<boolean>(false);
  hasImageDownload = input<boolean>(true);
  disabled = input<boolean>(false);

  readonly actionButtonVariant = computed(
    () => this.buttonVariant() ?? (this.buttonLabel() ? 'text' : undefined),
  );

  protected readonly isDirectDownload = computed(() => this.directDownloadFileType() !== undefined);
  protected readonly isActionButtonPreparing = computed(
    () => this.isDirectDownload() && this.isLoading(),
  );
  protected readonly actionButtonLabel = computed(() =>
    this.isActionButtonPreparing() ? PREPARING_DOWNLOAD_LABEL : this.buttonLabel(),
  );
  // A disabled button loses focus, so a button busy with a download stays focusable and tells only
  // assistive technology that it's unavailable. download() ignores clicks while one is in progress.
  protected readonly actionButtonPassThrough = computed(() =>
    ariaDisabledWhen(this.isActionButtonPreparing()),
  );
  protected readonly dialogButtonPassThrough = computed(() => ariaDisabledWhen(this.isLoading()));

  downloadIcon = faDownload;
  spinnerIcon = faSpinner;
  protected readonly preparingDownloadLabel = PREPARING_DOWNLOAD_LABEL;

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
  private readonly downloadFileType = computed(
    () => this.directDownloadFileType() ?? this.selectedType(),
  );

  constructor() {
    effect(() => {
      const types = this.types();
      if (types.length > 0) {
        this.selectedType.set(types[0].value);
      }
    });
    inject(DestroyRef).onDestroy(() => this.unblockPage());
  }

  private readonly logger = inject(LoggerService).forSource('BaseDownloadDomImageComponent');
  private readonly toastNotificationService = inject(ToastNotificationService);
  private readonly document = inject(DOCUMENT);
  private readonly renderer = inject(Renderer2);

  error = signal('');
  isLoading = signal(false);
  resizeTimer: ReturnType<typeof setTimeout> | number = 0;
  private undoPageBlock: () => void = () => undefined;

  @ViewChild('op', { static: true }) popover: Popover = {} as Popover;
  private readonly actionButton = viewChild.required('actionButton', { read: ElementRef });

  onActionButtonClick(event: Event) {
    if (this.isDirectDownload()) {
      void this.download();
    } else {
      this.popover.toggle(event);
    }
  }

  async download() {
    if (this.isLoading() || this.disabled()) return;

    const fileType = this.downloadFileType();
    this.error.set('');
    this.isLoading.set(true);
    let downloaded = false;

    try {
      this.undoPageBlock = this.blockPageExcept(
        this.isDirectDownload()
          ? this.actionButton().nativeElement
          : (this.popover.container ?? null),
      );
      // Yield so the loading spinner paints before expensive DOM serialization starts
      await this.waitForNextPaint();
      await this.performDownload()(fileType);
      downloaded = true;
    } catch (err) {
      // the popover stays open with its own message; the toast makes the failure hard to miss
      this.error.set(DOWNLOAD_FAILED_TEXT);
      this.toastNotificationService.showError(
        'Something went wrong while preparing the download. Please try again.',
      );
      this.logger.error(PREPARE_DOWNLOAD_ERROR_MESSAGE, {
        error: err,
        data: { fileType },
      });
    } finally {
      this.unblockPage();
      this.isLoading.set(false);
    }

    if (downloaded) this.closeDialogAfterDownload();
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

  // The captured elements are live, so a click or key press elsewhere on the page could change them
  // mid-capture. Making every element inert except the one the user acts on (the dialog, which
  // PrimeNG appends to the body, or the button that downloads right away) blocks the rest of the
  // page and leaves focus where it is. Inert elements can't be the target of pointer events, so the
  // pointer shows the body's cursor over them.
  private blockPageExcept(keptElement: Element | null): () => void {
    const body = this.document.body;
    if (!keptElement || !body.contains(keptElement)) {
      this.logger.warn(DOWNLOAD_CONTROL_NOT_ON_PAGE_MESSAGE);
      return () => undefined;
    }

    const blockedElements = this.elementsAround(keptElement).filter(
      (element) => !element.hasAttribute('inert'),
    );
    blockedElements.forEach((element) => this.renderer.setAttribute(element, 'inert', ''));
    this.renderer.setStyle(body, 'cursor', 'progress');
    return () => {
      blockedElements.forEach((element) => this.renderer.removeAttribute(element, 'inert'));
      this.renderer.removeStyle(body, 'cursor');
    };
  }

  // Runs when the download settles, or sooner if the component is destroyed while it's in progress
  private unblockPage() {
    this.undoPageBlock();
    this.undoPageBlock = () => undefined;
  }

  // The siblings of the kept element and of each of its ancestors, up to the body's children
  private elementsAround(keptElement: Element): Element[] {
    const body = this.document.body;
    const elements: Element[] = [];
    for (let node = keptElement; node.parentElement && node !== body; node = node.parentElement) {
      elements.push(...Array.from(node.parentElement.children).filter((child) => child !== node));
    }
    return elements;
  }

  // PrimeNG doesn't move focus when a popover closes, so focus on the dialog's Download button would
  // drop to the page body. It goes back to the button that opened the dialog instead.
  private closeDialogAfterDownload() {
    const dialogHadFocus = this.popover.container?.contains(this.document.activeElement) ?? false;
    this.hide();
    if (dialogHadFocus) this.actionButton().nativeElement.querySelector('button')?.focus();
  }

  private waitForNextPaint(): Promise<void> {
    return new Promise((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }
}

function ariaDisabledWhen(isUnavailable: boolean) {
  return { root: { 'aria-disabled': isUnavailable ? 'true' : null } };
}
