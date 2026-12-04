/**
 * The CSS `zoom` in effect on an element: its own times its ancestors'. 1 where the browser has
 * no `currentCSSZoom`, and in jsdom.
 *
 * Under zoom, `innerHeight` and pointer coordinates are viewport pixels, while sizes set on the
 * element are its own CSS pixels, so a measurement used as one is divided by this first.
 *
 * The same helper as `ngu-form`'s own: an entry point cannot import another's private files,
 * and exporting it would make it public API.
 */
export function zoomOf(el: Element): number {
  const zoom = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  return typeof zoom === 'number' && zoom > 0 ? zoom : 1;
}
