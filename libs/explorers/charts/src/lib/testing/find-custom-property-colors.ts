const CUSTOM_PROPERTY_REFERENCE = 'var(';

const STUB_PLOT_AREA = { x: 0, y: 0, width: 100, height: 100 };
const STUB_RENDER_ITEM_PARAMS = { coordSys: STUB_PLOT_AREA, dataIndex: 0, dataIndexInside: 0 };
const STUB_RENDER_ITEM_API = {
  value: () => 0,
  coord: () => [0, 0],
  visual: () => undefined,
};

/**
 * For specs. Lists each place in an ECharts option that still holds a CSS custom property color,
 * such as `var(--color-tooltip)`, which a canvas can't draw. Each custom series' `renderItem` is
 * called on a stub plot area, and the shapes it returns are checked too.
 */
export function findCustomPropertyColors(option: unknown): string[] {
  const found: string[] = [];
  const visit = (value: unknown, path: string): void => {
    if (typeof value === 'string') {
      if (value.includes(CUSTOM_PROPERTY_REFERENCE)) found.push(`${path}: ${value}`);
    } else if (Array.isArray(value)) {
      value.forEach((child, index) => visit(child, `${path}[${index}]`));
    } else if (typeof value === 'object' && value !== null) {
      Object.entries(value).forEach(([key, child]) => {
        if (key === 'renderItem' && typeof child === 'function') {
          visit(child(STUB_RENDER_ITEM_PARAMS, STUB_RENDER_ITEM_API), `${path}.renderItem()`);
        } else {
          visit(child, `${path}.${key}`);
        }
      });
    }
  };
  visit(option, 'option');
  return found;
}
