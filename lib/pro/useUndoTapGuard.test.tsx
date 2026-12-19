import { renderHook } from "@testing-library/react";
import { UNDO_TAP_GUARD_MS, useUndoTapGuard } from "./useUndoTapGuard";

describe("useUndoTapGuard (#1745)", () => {
  let t = 1000;
  const now = () => t;
  const setup = (promptOpen: boolean, undoShown = true) => {
    const onUndo = jest.fn();
    const hook = renderHook((p: { open: boolean; shown: boolean }) => useUndoTapGuard(p.open, p.shown, onUndo, now), {
      initialProps: { open: promptOpen, shown: undoShown },
    });
    return { onUndo, hook };
  };

  beforeEach(() => {
    t = 1000;
  });

  it("passes the tap through when nothing just changed", () => {
    const { onUndo, hook } = setup(false);
    hook.result.current();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("ignores a tap right after a prompt closes, then takes one after the guard", () => {
    const { onUndo, hook } = setup(true);
    hook.rerender({ open: false, shown: true });
    t += 150; // the second tap of a double tap
    hook.result.current();
    expect(onUndo).not.toHaveBeenCalled();
    t += UNDO_TAP_GUARD_MS;
    hook.result.current();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });

  it("ignores a tap right after the button first appears", () => {
    const { onUndo, hook } = setup(false, false);
    hook.rerender({ open: false, shown: true });
    t += 100;
    hook.result.current();
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("an open prompt that stays open never arms the guard", () => {
    const { onUndo, hook } = setup(true);
    hook.rerender({ open: true, shown: true });
    hook.result.current();
    expect(onUndo).toHaveBeenCalledTimes(1);
  });
});
