import { unzoomRect, type ViewportRect } from './zoom';

/**
 * Where the panel goes, in its own CSS pixels. Exactly one of `top`/`bottom` is set. Above the
 * field the panel is anchored by its bottom edge, so a short list sits on the field instead of
 * hanging a `maxHeight` above it.
 */
export interface PanelBox {
  left: number;
  top: number | null;
  bottom: number | null;
  width: number;
  maxHeight: number;
  /** Placed above the field, so its entrance comes from below. */
  above: boolean;
}

/** The panel's size limits from the inputs, and the page's direction. */
export interface PanelLimits {
  /** Width floor in px; `0` matches the field. */
  readonly minWidth: number;
  /** Width ceiling in px; `0` lets it grow with the field. */
  readonly maxWidth: number;
  /** Height ceiling in px. */
  readonly maxHeight: number;
  /** A right-to-left page aligns the right edges. */
  readonly rtl: boolean;
}

/** Gap between field and panel, and the margin the panel keeps from the viewport edge. */
export const PANEL_GAP = 4;
export const VIEWPORT_MARGIN = 8;

/** Below this the panel would show two rows, so it flips above the field instead. */
export const MIN_PANEL_HEIGHT = 160;

/**
 * Places the panel against the field. `field`, `viewWidth` and `viewHeight` are measured in
 * viewport pixels; `zoom` is the CSS zoom on the panel (see `zoomOf`). They are turned into the
 * panel's own CSS pixels first, so under `zoom: 0.9` the panel still lands flush on the field.
 */
export function placePanel(
  field: ViewportRect,
  viewWidth: number,
  viewHeight: number,
  limits: PanelLimits,
  zoom: number,
): PanelBox {
  const rect = unzoomRect(field, zoom);
  const innerWidth = viewWidth / zoom;
  const innerHeight = viewHeight / zoom;

  const below = innerHeight - rect.bottom - PANEL_GAP - VIEWPORT_MARGIN;
  const above = rect.top - PANEL_GAP - VIEWPORT_MARGIN;

  // As wide as the field unless asked for more, never wider than the viewport, and slid
  // back inside it near an edge. Right-to-left pages align the right edges.
  const width = Math.min(
    Math.max(rect.width, limits.minWidth),
    limits.maxWidth || Number.POSITIVE_INFINITY,
    innerWidth - VIEWPORT_MARGIN * 2,
  );
  const left = Math.max(
    VIEWPORT_MARGIN,
    Math.min(limits.rtl ? rect.right - width : rect.left, innerWidth - VIEWPORT_MARGIN - width),
  );

  // Flip only when below is too short, above is taller, and above is worth having: a
  // panel that changes sides while the page scrolls is worse than a short one.
  const wanted = Math.min(limits.maxHeight, MIN_PANEL_HEIGHT);
  const flip = below < wanted && above > below && above >= wanted;

  // Below, the panel may overrun the viewport by its floor rather than show two rows;
  // above, the room is a hard ceiling.
  const maxHeight = flip
    ? Math.min(limits.maxHeight, above)
    : Math.max(MIN_PANEL_HEIGHT, Math.min(limits.maxHeight, below));

  return {
    left: Math.round(left),
    top: flip ? null : Math.round(rect.bottom + PANEL_GAP),
    bottom: flip ? Math.round(innerHeight - rect.top + PANEL_GAP) : null,
    width: Math.round(width),
    maxHeight: Math.round(maxHeight),
    above: flip,
  };
}
