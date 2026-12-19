/**
 * useElementHeight follows the element it is given (issue #1738).
 *
 * The phone's bottom controls mount after the page first renders, and the
 * decision sheet swaps nodes with the slim pick bar. A measurement that read a
 * ref once kept the 76px fallback for the controls (the board fit under the pill
 * row) and the old sheet's height after the bar replaced it (the board stayed
 * shrunk with empty table under it).
 */
import { useState } from "react";
import { act, render, screen } from "@testing-library/react";
import { useElementHeight } from "./useProLayout";

class StubResizeObserver {
  constructor(private cb: () => void) {}
  observe() {
    this.cb();
  }
  disconnect() {}
}
(global as unknown as { ResizeObserver: unknown }).ResizeObserver = StubResizeObserver;

/** An element whose getBoundingClientRect reports `h` px tall. */
const sized = (h: number) => (el: HTMLDivElement | null) => {
  if (el) el.getBoundingClientRect = () => ({ height: h } as DOMRect);
};

let swap: (which: "none" | "sheet" | "bar") => void = () => {};

const Harness = ({ enabled = true }: { enabled?: boolean }) => {
  const [which, setWhich] = useState<"none" | "sheet" | "bar">("none");
  swap = setWhich;
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const h = useElementHeight(el, enabled);
  // Stable callback refs, as a page holds them (a fresh one each render would
  // detach and re-attach on every commit).
  const [sheetRef] = useState(() => (node: HTMLDivElement | null) => {
    sized(520)(node);
    setEl(node);
  });
  const [barRef] = useState(() => (node: HTMLDivElement | null) => {
    sized(180)(node);
    setEl(node);
  });
  return (
    <>
      <span data-testid="h">{h}</span>
      {which === "sheet" && <div key="sheet" ref={sheetRef} />}
      {which === "bar" && <div key="bar" ref={barRef} />}
    </>
  );
};

const height = () => Number(screen.getByTestId("h").textContent);

describe("useElementHeight", () => {
  it("measures an element that mounts after the hook first ran", () => {
    render(<Harness />);
    expect(height()).toBe(0);

    act(() => swap("sheet"));

    expect(height()).toBe(520);
  });

  it("follows a swap to a different element", () => {
    render(<Harness />);
    act(() => swap("sheet"));

    act(() => swap("bar"));

    expect(height()).toBe(180);
  });

  it("reads 0 once the element is gone, or while disabled", () => {
    const { rerender } = render(<Harness />);
    act(() => swap("sheet"));
    act(() => swap("none"));
    expect(height()).toBe(0);

    act(() => swap("bar"));
    rerender(<Harness enabled={false} />);
    expect(height()).toBe(0);
  });
});
