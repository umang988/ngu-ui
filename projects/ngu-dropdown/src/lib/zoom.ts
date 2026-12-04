/** The edges and size of a box from `getBoundingClientRect()`. */
export interface ViewportRect {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The CSS `zoom` in effect on an element: its own times its ancestors'. 1 where the browser has
 * no `currentCSSZoom`, and in jsdom.
 *
 * Under zoom, `getBoundingClientRect()`, `innerWidth` and `innerHeight` are viewport pixels,
 * while `left`, `top` and sizes set on the element are its own CSS pixels. A measurement that
 * becomes a CSS length is divided by this first; one compared with another measurement is not.
 */
export function zoomOf(el: Element): number {
  const zoom = (el as Element & { currentCSSZoom?: number }).currentCSSZoom;
  return typeof zoom === 'number' && zoom > 0 ? zoom : 1;
}

/** A box measured in viewport pixels, in the CSS pixels of an element under `zoom`. */
export function unzoomRect(rect: ViewportRect, zoom: number): ViewportRect {
  return {
    top: rect.top / zoom,
    bottom: rect.bottom / zoom,
    left: rect.left / zoom,
    right: rect.right / zoom,
    width: rect.width / zoom,
    height: rect.height / zoom,
  };
}
