/**
 * The CSS `zoom` in effect on an element: its own times its ancestors'. 1 where the browser has
 * no `currentCSSZoom`, and in jsdom.
 *
 * Under zoom, `getBoundingClientRect()`, `innerWidth` and `innerHeight` are viewport pixels,
 * while `left`, `top` and sizes set on the element are its own CSS pixels. A measurement that
 * becomes a CSS length is divided by this first; one compared with another measurement is not.
 * `clientHeight`, `scrollTop` and ResizeObserver sizes are CSS pixels already.
 */
export function zoomOf(el: Element): number {
  const zoom = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  return typeof zoom === 'number' && zoom > 0 ? zoom : 1;
}
