/**
 * A short guard on "Undo last action" (#1745): answering a prompt removes its panel,
 * the dock reflows and Undo slides under the finger that just tapped an option — a
 * fast second tap then asks the opponent to rewind the game. The rule: a control that
 * was not there (or not there where it is now) when the tap started does not take the
 * tap. So an Undo press is ignored for a moment after a prompt closes, and after the
 * button first appears.
 */
import { useCallback, useEffect, useRef } from "react";

/** Long enough for a double tap (~300–400 ms apart), short enough to never feel dead. */
export const UNDO_TAP_GUARD_MS = 600;

export function useUndoTapGuard(
  /** whether a prompt is open right now */
  promptOpen: boolean,
  /** whether the Undo control is on screen */
  undoShown: boolean,
  onUndo: () => void,
  now: () => number = Date.now
): () => void {
  const guardUntil = useRef(0);
  const wasOpen = useRef(promptOpen);
  const wasShown = useRef(undoShown);

  // Layout effect timing is not needed: the guard only has to be set before the NEXT tap,
  // which arrives a render later.
  useEffect(() => {
    if (wasOpen.current && !promptOpen) guardUntil.current = now() + UNDO_TAP_GUARD_MS;
    if (!wasShown.current && undoShown) guardUntil.current = now() + UNDO_TAP_GUARD_MS;
    wasOpen.current = promptOpen;
    wasShown.current = undoShown;
  }, [promptOpen, undoShown, now]);

  return useCallback(() => {
    if (now() < guardUntil.current) return;
    onUndo();
  }, [onUndo, now]);
}
