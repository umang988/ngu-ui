/**
 * The CSS `zoom` in effect on an element: its own times its ancestors'. 1 where the browser has
 * no `currentCSSZoom`, and in jsdom.
 *
 * Under zoom, `getBoundingClientRect()`, `innerWidth` and `innerHeight` are viewport pixels,
 * while lengths set on the element, and the breakpoints they are compared with, are its own
 * CSS pixels. A measurement used as one is divided by this first; one compared with another
 * measurement is not. `clientWidth`, `scrollTop` and ResizeObserver sizes are CSS pixels already.
 */
export function zoomOf(el: Element): number {
  const zoom = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  return typeof zoom === 'number' && zoom > 0 ? zoom : 1;
}
