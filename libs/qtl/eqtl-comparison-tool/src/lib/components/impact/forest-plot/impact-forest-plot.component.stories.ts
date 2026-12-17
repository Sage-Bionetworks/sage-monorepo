import { coloredCellClassEffectSizesMock } from '@sagebionetworks/qtl/testing';
import type { Meta, StoryObj } from '@storybook/angular';
import { ImpactForestPlotComponent } from './impact-forest-plot.component';

const meta: Meta<ImpactForestPlotComponent> = {
  component: ImpactForestPlotComponent,
  title: 'eQTL Comparison Tool/ImpactForestPlotComponent',
};
export default meta;
type Story = StoryObj<ImpactForestPlotComponent>;

export const Demo: Story = {
  args: {
    effectSizes: coloredCellClassEffectSizesMock,
  },
};

export const Loading: Story = {
  args: {
    effectSizes: [],
    isLoading: true,
  },
};

export const NoData: Story = {
  args: {
    effectSizes: [],
  },
};
