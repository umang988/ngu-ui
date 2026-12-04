import { placePanel, type PanelLimits } from './placement';
import { unzoomRect, zoomOf, type ViewportRect } from './zoom';

const LIMITS: PanelLimits = { minWidth: 0, maxWidth: 0, maxHeight: 320, rtl: false };

/** A field measured by `getBoundingClientRect()`, in viewport pixels. */
function field(left: number, top: number, width = 270, height = 36): ViewportRect {
  return { left, top, right: left + width, bottom: top + height, width, height };
}

// A 1800 × 900 viewport. Under `zoom: 0.9` that is 2000 × 1000 of the panel's CSS pixels.
const VIEW_WIDTH = 1800;
const VIEW_HEIGHT = 900;

describe('placePanel', () => {
  describe.each([1, 0.9])('at zoom %s', (zoom) => {
    it('drops below a field near the top-left, flush with it', () => {
      const rect = field(45, 90);
      const box = placePanel(rect, VIEW_WIDTH, VIEW_HEIGHT, LIMITS, zoom);

      expect(box.above).toBe(false);
      expect(box.top).toBe(Math.round(rect.bottom / zoom + 4));
      expect(box.bottom).toBeNull();
      expect(box.left).toBe(Math.round(rect.left / zoom));
      expect(box.width).toBe(Math.round(rect.width / zoom));
      expect(box.maxHeight).toBe(320);
    });

    it('flips above a field near the bottom-right, flush with it', () => {
      const rect = field(1512, 810);
      const box = placePanel(rect, VIEW_WIDTH, VIEW_HEIGHT, LIMITS, zoom);

      expect(box.above).toBe(true);
      expect(box.top).toBeNull();
      expect(box.bottom).toBe(Math.round(VIEW_HEIGHT / zoom - rect.top / zoom + 4));
      expect(box.left).toBe(Math.round(rect.left / zoom));
      expect(box.width).toBe(Math.round(rect.width / zoom));
    });

    it('keeps the panel inside the right edge of the viewport', () => {
      const rect = field(1700, 90, 90);
      const box = placePanel(rect, VIEW_WIDTH, VIEW_HEIGHT, { ...LIMITS, minWidth: 300 }, zoom);

      expect(box.width).toBe(300);
      expect(box.left).toBe(Math.round(VIEW_WIDTH / zoom - 8 - 300));
    });
  });

  it('gives the panel’s own CSS pixels under zoom 0.9', () => {
    // 45, 90, 270 wide in viewport pixels are 50, 100, 300 wide in CSS pixels.
    expect(placePanel(field(45, 90), VIEW_WIDTH, VIEW_HEIGHT, LIMITS, 0.9)).toEqual({
      left: 50,
      top: 144,
      bottom: null,
      width: 300,
      maxHeight: 320,
      above: false,
    });
    // 1512, 810 are 1680, 900; the bottom edge is 1000 - 900 + 4 above the viewport's.
    expect(placePanel(field(1512, 810), VIEW_WIDTH, VIEW_HEIGHT, LIMITS, 0.9)).toEqual({
      left: 1680,
      top: null,
      bottom: 104,
      width: 300,
      maxHeight: 320,
      above: true,
    });
  });
});

describe('zoomOf', () => {
  it('is 1 where the browser has no currentCSSZoom', () => {
    expect(zoomOf(document.createElement('div'))).toBe(1);
  });

  it('reads currentCSSZoom, and ignores a value that is not a positive number', () => {
    const el = document.createElement('div');
    Object.defineProperty(el, 'currentCSSZoom', { value: 0.9, configurable: true });
    expect(zoomOf(el)).toBe(0.9);

    Object.defineProperty(el, 'currentCSSZoom', { value: 0, configurable: true });
    expect(zoomOf(el)).toBe(1);
  });

  it('divides every edge and size of a box', () => {
    expect(unzoomRect(field(45, 90), 0.9)).toEqual({
      left: 50,
      top: 100,
      right: 350,
      bottom: 140,
      width: 300,
      height: 40,
    });
  });
});
