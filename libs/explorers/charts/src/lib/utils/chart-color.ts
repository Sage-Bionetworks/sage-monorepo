// A color that is one custom property reference and nothing else, such as `var(--color-tooltip)`.
// A fallback value (`var(--color-tooltip, #63676c)`) or a reference inside another color
// (`rgb(var(--color-rgb))`) doesn't match, and is reported as unresolved.
const CUSTOM_PROPERTY_COLOR = /^var\(\s*(--[\w-]+)\s*\)$/;
const CUSTOM_PROPERTY_REFERENCE = 'var(';

/**
 * Resolves CSS custom property colors, so chart props and options can name the app's color tokens
 * (`'var(--color-tooltip)'`) the way a stylesheet does. ECharts draws on a canvas, which can't
 * resolve custom properties. So each chart class passes its props through `resolveAll` when
 * `setOptions` starts, which covers the colors a custom series' `renderItem` draws from props,
 * and passes its option through `resolveAll` before `setOption`, which covers the chart's own
 * token colors. A token color that a `renderItem` draws from a chart constant goes through
 * `resolve`.
 *
 * A token with no value on the page leaves its color unset (`undefined`). ECharts then uses its own
 * default for that color, and a shape a custom series draws gets no stroke or fill from it. Outside
 * a browser, as in server-side rendering, every token color is left unset and none is reported.
 *
 * The shared chart defaults in this library may only name tokens that have the same value in
 * every explorers app. A color that an app overrides belongs in that app's chart props.
 */
export class ChartColorResolver {
  private readonly unresolvedProperties = new Set<string>();
  private readonly reportedProperties = new Set<string>();

  /** Returns a custom property color's value on the page. Any other color is returned as it is. */
  resolve(color: string): string | undefined {
    return this.resolveWith(color, getRootStyle());
  }

  /**
   * Copies `value`, resolving every custom property color in it. Functions are kept as they are,
   * so a formatter or `renderItem` that reads a color from the original props, rather than from
   * this copy, still gets the `var()` string.
   */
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

  /**
   * Custom properties that had no value on the page, and `var()` colors this resolver can't read,
   * that haven't been returned before.
   */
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
    if (!color.includes(CUSTOM_PROPERTY_REFERENCE)) return color;
    if (!rootStyle) return undefined;
    const property = CUSTOM_PROPERTY_COLOR.exec(color)?.[1];
    const value = property && rootStyle.getPropertyValue(property).trim();
    if (value) return value;
    this.addUnresolved(property || color);
    return undefined;
  }

  private addUnresolved(property: string): void {
    if (!this.reportedProperties.has(property)) this.unresolvedProperties.add(property);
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
