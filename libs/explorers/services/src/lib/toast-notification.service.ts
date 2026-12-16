import { inject, Injectable } from '@angular/core';
import { MessageService } from 'primeng/api';
import { getToastDurationMs } from '@sagebionetworks/explorers/constants';

type TimedToastSeverity = 'info' | 'success' | 'warn';

@Injectable({ providedIn: 'root' })
export class ToastNotificationService {
  private readonly messageService = inject(MessageService);

  showError(message: string) {
    this.messageService.add({
      severity: 'error',
      sticky: true,
      summary: 'Error',
      detail: message,
    });
  }

  showWarning(message: string) {
    this.showTimed('warn', 'Warning', message);
  }

  showSuccess(message: string) {
    this.showTimed('success', 'Success', message);
  }

  showInfo(message: string) {
    this.showTimed('info', 'Info', message);
  }

  private showTimed(severity: TimedToastSeverity, summary: string, message: string) {
    this.messageService.add({
      severity,
      summary,
      detail: message,
      life: getToastDurationMs(message),
    });
  }
}
