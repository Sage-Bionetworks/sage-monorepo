import { CommonModule } from '@angular/common';
import { Component, computed, input, ViewEncapsulation } from '@angular/core';
import { LoadingIconComponent } from '../loading-icon/loading-icon.component';

export function loadingResultsLabel(count?: string): string {
  return count ? `Loading ${count} results for you` : 'Loading results for you';
}

@Component({
  selector: 'explorers-loading-container',
  imports: [CommonModule, LoadingIconComponent],
  templateUrl: './loading-container.component.html',
  styleUrls: ['./loading-container.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class LoadingContainerComponent {
  count = input<string | undefined>();

  protected readonly label = computed(() => loadingResultsLabel(this.count()));
}
