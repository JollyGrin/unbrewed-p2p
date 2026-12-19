import { describe, expect, test } from "@jest/globals";
import { MIN_TOUCH_PX, focusTransform, nearestNeighbourPx, rebaseBox, shouldAutoFocus, touchHitPercent, touchHitSize } from "./touchTargets";

describe("touchHitSize", () => {
  test("keeps the layout diameter when it already renders above the minimum", () => {
    // 60px layout diameter at scale 1 renders at 60px on screen.
    expect(touchHitSize(60, 1)).toBe(60);
  });

  test("grows a small space so it renders at the minimum on screen", () => {
    // 40px layout at scale 0.4 renders at 16px; the hit area must be 44 / 0.4 = 110 layout px.
    expect(touchHitSize(40, 0.4)).toBeCloseTo(MIN_TOUCH_PX / 0.4);
  });

  test("shrinks back to the layout diameter when zoomed in far enough", () => {
    expect(touchHitSize(40, 3)).toBe(40);
  });

  test("treats a non-positive scale as identity instead of dividing by zero", () => {
    expect(touchHitSize(10, 0)).toBe(MIN_TOUCH_PX);
  });
});

describe("shouldAutoFocus", () => {
  test("focuses when the picks render below the touch minimum", () => {
    // Phone portrait: a ~1024px map fits at ~0.35, so a 50px space is ~18px.
    expect(shouldAutoFocus(18)).toBe(true);
  });

  test("focuses on picks just under the minimum", () => {
    expect(shouldAutoFocus(MIN_TOUCH_PX - 1)).toBe(true);
  });

  test("does not focus when the picks already render at the touch minimum, however few they are (#835)", () => {
    // iPad landscape: the spaces are a comfortable ~50px, and an ordinary
    // maneuver is 2-4 of them beside the fighter — they only ever span a corner
    // of the free area, which must NOT be a reason to zoom.
    expect(shouldAutoFocus(MIN_TOUCH_PX)).toBe(false);
    expect(shouldAutoFocus(50)).toBe(false);
  });
});

describe("rebaseBox", () => {
  const box = { left: 100, top: 100, right: 140, bottom: 140 };

  test("returns the box unchanged when the frame is where the transform says it is", () => {
    const frame = { left: 0, top: 50, width: 1000, height: 800 };

    expect(rebaseBox(box, frame, frame)).toEqual({ box, factor: 1 });
  });

  test("moves and scales a box measured mid-transition onto the destination frame", () => {
    // Measured while the frame sat at (0,0) scale 1; it is easing to (−100,−50) scale 2.
    const measured = { left: 0, top: 0, width: 1000, height: 800 };
    const target = { left: -100, top: -50, width: 2000, height: 1600 };

    expect(rebaseBox(box, measured, target)).toEqual({
      box: { left: 100, top: 150, right: 180, bottom: 230 },
      factor: 2,
    });
  });

  test("leaves an unmeasured (0-size) frame alone instead of dividing by zero", () => {
    const measured = { left: 0, top: 0, width: 0, height: 0 };
    const target = { left: 10, top: 10, width: 500, height: 400 };

    expect(rebaseBox(box, measured, target)).toEqual({ box, factor: 1 });
  });
});

describe("focusTransform", () => {
  const avail = { left: 0, top: 100, width: 400, height: 400 };

  test("centres the box in the free area and scales it to fill", () => {
    // Board at scale 1, untranslated; the box is 100x100 around (150,250).
    const result = focusTransform({
      current: { scale: 1, tx: 0, ty: 0 },
      box: { left: 100, top: 200, right: 200, bottom: 300 },
      avail,
      padding: 0,
      minScale: 0.1,
      maxScale: 10,
    });

    expect(result.scale).toBeCloseTo(4);
    // The box centre (150,250) must land on the free-area centre (200,300).
    expect(result.tx + 150 * result.scale).toBeCloseTo(200);
    expect(result.ty + 250 * result.scale).toBeCloseTo(300);
  });

  describe("with the board's size (#1738)", () => {
    // A 300x600 board at scale 1 sitting at (0, 100), picks near its top edge:
    // centring them alone would leave bare table between the HUD and the board.
    const content = { width: 300, height: 600 };
    const box = { left: 100, top: 110, right: 200, bottom: 210 };
    const at = (k: number) => ({
      current: { scale: 1, tx: 0, ty: 100 },
      box,
      avail,
      padding: 0,
      minScale: 0.1,
      maxScale: k,
    });

    test("slides a board larger than the free area so its edges meet the area's edges", () => {
      const r = focusTransform({ ...at(2), content });
      expect(r.scale).toBeCloseTo(2);
      // 600x1200 on screen: both edges at or past the area's on each axis.
      expect(r.tx).toBeLessThanOrEqual(avail.left);
      expect(r.tx + 600).toBeGreaterThanOrEqual(avail.left + avail.width);
      expect(r.ty).toBeCloseTo(avail.top); // the board's top edge was below the area's
      expect(r.ty + 1200).toBeGreaterThanOrEqual(avail.top + avail.height);
    });

    test("keeps the picks inside the free area after the slide", () => {
      const r = focusTransform({ ...at(2), content });
      const left = r.tx + (box.left - 0) * 2;
      const right = r.tx + (box.right - 0) * 2;
      const top = r.ty + (box.top - 100) * 2;
      const bottom = r.ty + (box.bottom - 100) * 2;
      expect(left).toBeGreaterThanOrEqual(avail.left);
      expect(right).toBeLessThanOrEqual(avail.left + avail.width);
      expect(top).toBeGreaterThanOrEqual(avail.top);
      expect(bottom).toBeLessThanOrEqual(avail.top + avail.height);
    });

    test("keeps a board smaller than the free area wholly inside it", () => {
      const small = { width: 100, height: 120 };
      const r = focusTransform({
        current: { scale: 1, tx: 0, ty: 100 },
        box: { left: 0, top: 100, right: 10, bottom: 110 },
        avail,
        padding: 0,
        minScale: 0.1,
        maxScale: 2,
        content: small,
      });
      expect(r.tx).toBeGreaterThanOrEqual(avail.left);
      expect(r.tx + 100 * r.scale).toBeLessThanOrEqual(avail.left + avail.width);
      expect(r.ty).toBeGreaterThanOrEqual(avail.top);
      expect(r.ty + 120 * r.scale).toBeLessThanOrEqual(avail.top + avail.height);
    });

    test("is a no-op without a measured size", () => {
      expect(focusTransform({ ...at(2), content: { width: 0, height: 0 } })).toEqual(focusTransform(at(2)));
    });
  });

  test("respects padding around the box", () => {
    const result = focusTransform({
      current: { scale: 1, tx: 0, ty: 0 },
      box: { left: 100, top: 200, right: 200, bottom: 300 },
      avail,
      padding: 50,
      minScale: 0.1,
      maxScale: 10,
    });

    expect(result.scale).toBeCloseTo(2);
  });

  test("never zooms beyond the maximum or below the minimum scale", () => {
    const base = { current: { scale: 1, tx: 0, ty: 0 }, avail, padding: 0 };

    const tiny = focusTransform({ ...base, box: { left: 0, top: 0, right: 1, bottom: 1 }, minScale: 0.5, maxScale: 3 });
    const huge = focusTransform({ ...base, box: { left: 0, top: 0, right: 4000, bottom: 4000 }, minScale: 0.5, maxScale: 3 });

    expect(tiny.scale).toBe(3);
    expect(huge.scale).toBe(0.5);
  });

  test("composes with an existing zoom and pan", () => {
    // Current view: scale 0.5, shifted by (20, 40). A screen-space box is given.
    const current = { scale: 0.5, tx: 20, ty: 40 };
    const box = { left: 120, top: 240, right: 170, bottom: 290 };
    const result = focusTransform({ current, box, avail, padding: 0, minScale: 0.1, maxScale: 10 });

    // A frame point that was at the box centre on screen: (145-20)/0.5 = 250, (265-40)/0.5 = 450.
    expect(result.tx + 250 * result.scale).toBeCloseTo(200);
    expect(result.ty + 450 * result.scale).toBeCloseTo(300);
    expect(result.scale).toBeCloseTo(0.5 * 8);
  });
});

describe("touchHitPercent", () => {
  test("enlarges a small rendered circle to the touch minimum, as a % of itself", () => {
    // An 18px circle needs a 44px hit area: 44 / 18 = 244%.
    expect(touchHitPercent(18)).toBeCloseTo((MIN_TOUCH_PX / 18) * 100);
  });

  test("returns null when the circle already renders at the minimum", () => {
    expect(touchHitPercent(60)).toBeNull();
  });

  test("returns null when the size is unmeasured, rather than guessing", () => {
    expect(touchHitPercent(0)).toBeNull();
  });
});

describe("touchHitPercent with a neighbour limit", () => {
  test("never grows past the distance to the nearest other pick, so hit areas do not overlap", () => {
    // 18px circles 30px apart: each hit area stops at 30px, meeting at the midpoint.
    expect(touchHitPercent(18, 30)).toBeCloseTo((30 / 18) * 100);
  });

  test("returns null when the neighbour is so close there is no room to grow", () => {
    expect(touchHitPercent(18, 12)).toBeNull();
  });
});

describe("nearestNeighbourPx", () => {
  test("measures the closest other point", () => {
    const points = [{ x: 0, y: 0 }, { x: 30, y: 40 }, { x: 100, y: 0 }];

    expect(nearestNeighbourPx(points, 0)).toBe(50);
    expect(nearestNeighbourPx(points, 2)).toBeCloseTo(Math.hypot(70, 40));
  });

  test("ignores points at the same spot (a token on its own gold space)", () => {
    expect(nearestNeighbourPx([{ x: 5, y: 5 }, { x: 5, y: 5 }], 0)).toBe(Infinity);
  });
});
