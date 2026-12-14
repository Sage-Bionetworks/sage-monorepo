import { provideHttpClient } from '@angular/common/http';
import { coloredCellClassEffectSizesMock } from '@sagebionetworks/qtl/testing';
import type { Meta, StoryObj } from '@storybook/angular';
import { applicationConfig } from '@storybook/angular';
import { ImpactForestPlotComponent } from './impact-forest-plot.component';

const meta: Meta<ImpactForestPlotComponent> = {
  component: ImpactForestPlotComponent,
  title: 'eQTL Comparison Tool/ImpactForestPlotComponent',
  decorators: [applicationConfig({ providers: [provideHttpClient()] })],
};
export default meta;
type Story = StoryObj<ImpactForestPlotComponent>;

export const Demo: Story = {
  args: {
    selectedCellClassId: 'class_astro',
    effectSizes: coloredCellClassEffectSizesMock,
  },
};

export const ImmuneCellSelected: Story = {
  args: {
    selectedCellClassId: 'class_immune',
    effectSizes: coloredCellClassEffectSizesMock,
  },
};

export const Loading: Story = {
  args: {
    selectedCellClassId: 'class_astro',
    effectSizes: [],
    isLoading: true,
  },
};

export const NoData: Story = {
  args: {
    selectedCellClassId: 'class_astro',
    effectSizes: [],
  },
};
