const CUSTOM_PROPERTY_COLOR = /^var\(\s*(--[\w-]+)\s*\)$/;

/**
 * Resolves CSS custom property colors, so chart props and options can name the app's color tokens
 * (`'var(--color-tooltip)'`) the way a stylesheet does. ECharts draws on a canvas, which can't
 * resolve custom properties. So each chart class passes its props through `resolveAll` when
 * `setOptions` starts, which covers the colors a custom series' `renderItem` draws from props,
 * and passes its option through `resolveAll` before `setOption`, which covers the chart's own
 * token colors. A token color that a `renderItem` draws from a chart constant goes through
 * `resolve`.
 *
 * A property with no value on the page leaves its color unset, so the chart, or ECharts, falls
 * back to its default color.
 * Outside a browser, as in server-side rendering, every token color is left unset and none is
 * reported.
 */
export class ChartColorResolver {
  private readonly unresolvedProperties = new Set<string>();
  private readonly reportedProperties = new Set<string>();

  /** Returns a custom property color's value on the page. Any other color is returned as it is. */
  resolve(color: string): string | undefined {
    return this.resolveWith(color, getRootStyle());
  }

  /** Copies `value`, resolving every custom property color in it. */
  resolveAll<T>(value: T): T {
    const rootStyle = getRootStyle();
    const resolveNode = (node: unknown): unknown => {
      if (typeof node === 'string') return this.resolveWith(node, rootStyle);
      if (Array.isArray(node)) return node.map(resolveNode);
      if (isPlainObject(node)) {
        return Object.fromEntries(
          Object.entries(node).map(([key, child]) => [key, resolveNode(child)]),
        );
      }
      return node;
    };
    return resolveNode(value) as T;
  }

  /** Custom properties that had no value on the page and haven't been returned before. */
  takeUnresolvedProperties(): string[] {
    const properties = [...this.unresolvedProperties];
    this.unresolvedProperties.clear();
    properties.forEach((property) => this.reportedProperties.add(property));
    return properties;
  }

  private resolveWith(
    color: string,
    rootStyle: CSSStyleDeclaration | undefined,
  ): string | undefined {
    const property = CUSTOM_PROPERTY_COLOR.exec(color)?.[1];
    if (!property) return color;
    if (!rootStyle) return undefined;
    const value = rootStyle.getPropertyValue(property).trim();
    if (value) return value;
    if (!this.reportedProperties.has(property)) this.unresolvedProperties.add(property);
    return undefined;
  }
}

function getRootStyle(): CSSStyleDeclaration | undefined {
  if (typeof document === 'undefined') return undefined;
  return getComputedStyle(document.documentElement);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
