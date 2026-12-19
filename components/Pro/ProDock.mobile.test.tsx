/**
 * Mobile step 1, portrait: a forced decision whose answer is ON the board shows a
 * slim bar instead of the tall sheet, so the board keeps the screen.
 */
import "@testing-library/jest-dom";
import { createRef, useState } from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ProDock, ProDockProps, TAP_LATCH_MS } from "./ProDock";
import { Action, CardMeta, PlayerView } from "@/lib/pro/protocol";
import { describeAction } from "@/lib/pro/actionDock";

const view = { you: "p1", activePlayer: "p1", phase: "PLAY", turnNumber: 3, actionsRemaining: 2, winner: null,
  combat: null, canUndo: false, catalog: {}, players: [{ id: "p1" }, { id: "p2" }], fighters: [], self: {},
} as unknown as PlayerView;

const MANEUVER = { type: "MANEUVER" } as unknown as Action;

const props = (over: Partial<ProDockProps> = {}): ProDockProps => ({
  view,
  myTurn: true,
  activeTurnLabel: "YOUR TURN",
  disconnectedLabel: null,
  stepping: null,
  moveChoiceNames: null,
  selectedFighterName: null,
  stepwiseMoves: false,
  highlightedCount: 0,
  attackTargetCount: 0,
  boostHint: null,
  combatPanel: null,
  promptPanel: <div>PROMPT PANEL</div>,
  hasPrompt: false,
  rows: [
    { action: MANEUVER, hotkey: null, dividerBefore: false },
    { action: { type: "SCHEME" } as unknown as Action, hotkey: null, dividerBefore: false },
  ],
  soleAction: null,
  describe: (a) => (a as { type: string }).type,
  isExtendedReach: () => false,
  onAction: () => {},
  legalActionCount: 2,
  iAmSpectating: false,
  iForfeited: false,
  multiplayerView: false,
  replayHref: null,
  undoPending: false,
  onUndo: () => {},
  canForfeit: true,
  onForfeit: () => {},
  mobile: "portrait",
  ...over,
});

describe("ProDock portrait board-pick bar (mobile step 1)", () => {
  it("shows a slim bar with the board instruction for a forced board-pick prompt", () => {
    render(
      <ProDock
        {...props({ hasPrompt: true, highlightedCount: 3, boardPickHint: "click a gold space on the board (3 options)" })}
      />
    );

    expect(screen.getByTestId("pro-mobile-pickbar")).toHaveTextContent("click a gold space on the board (3 options)");
    expect(screen.queryByTestId("pro-mobile-sheet")).toBeNull();
    expect(screen.queryByText("PROMPT PANEL")).toBeNull();
  });

  it("expands to the full sheet via Options", () => {
    render(<ProDock {...props({ hasPrompt: true, highlightedCount: 3 })} />);

    fireEvent.click(screen.getByRole("button", { name: /options/i }));

    expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
    expect(screen.getByText("PROMPT PANEL")).toBeInTheDocument();
  });

  it("attaches the page's sheet ref to the bar, so the board fits above it", () => {
    const ref = createRef<HTMLDivElement>();
    const onShown = jest.fn();
    render(
      <ProDock {...props({ hasPrompt: true, attackTargetCount: 1, mobileSheetRef: ref, onMobileSheetShown: onShown })} />
    );

    expect(ref.current).toBe(screen.getByTestId("pro-mobile-pickbar"));
    expect(onShown).toHaveBeenLastCalledWith(true);
  });

  it("keeps the full sheet for a prompt with nothing to pick on the board", () => {
    render(<ProDock {...props({ hasPrompt: true })} />);

    expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
    expect(screen.queryByTestId("pro-mobile-pickbar")).toBeNull();
  });

  it("keeps the full sheet during combat even when targets are lit", () => {
    render(<ProDock {...props({ hasPrompt: true, highlightedCount: 2, combatPanel: <div>COMBAT</div> })} />);

    expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
  });

  it("closes a sheet the player opened once the board starts offering picks", () => {
    const { rerender } = render(<ProDock {...props()} />);
    fireEvent.click(screen.getByTestId("pro-mobile-more"));
    expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();

    rerender(<ProDock {...props({ highlightedCount: 4 })} />);

    expect(screen.queryByTestId("pro-mobile-sheet")).toBeNull();
    expect(screen.getByTestId("pro-mobile-pills")).toBeInTheDocument();
  });

  it("brings the slim bar back for the next board-pick prompt after Options was used", () => {
    const withPrompt = (promptId: string) =>
      props({ hasPrompt: true, highlightedCount: 2, view: { ...view, prompt: { promptId } } as unknown as PlayerView });
    const { rerender } = render(<ProDock {...withPrompt("a")} />);
    fireEvent.click(screen.getByRole("button", { name: /options/i }));
    expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();

    rerender(<ProDock {...withPrompt("b")} />);

    expect(screen.getByTestId("pro-mobile-pickbar")).toBeInTheDocument();
  });

  it("labels setup as SETUP instead of a turn-0 opponent turn", () => {
    const setup = { ...view, phase: "SETUP", turnNumber: 0, activePlayer: "p2" } as unknown as PlayerView;
    render(<ProDock {...props({ view: setup, myTurn: false, activeTurnLabel: "OPPONENT'S TURN", hasPrompt: true })} />);

    const sheet = screen.getByTestId("pro-mobile-sheet");
    expect(sheet).toHaveTextContent("SETUP");
    expect(sheet).not.toHaveTextContent(/turn 0|OPPONENT'S TURN/);
  });

  describe("action tiles in the optional sheet (mobile step 2)", () => {
    const ATTACK_A = { type: "DECLARE_ATTACK", attacker: "f1", target: "f2" } as unknown as Action;
    const ATTACK_B = { type: "DECLARE_ATTACK", attacker: "f1", target: "f3" } as unknown as Action;
    const rowsOf = (...actions: Action[]) => actions.map((action) => ({ action, hotkey: null, dividerBefore: false }));
    const openSheet = () => fireEvent.click(screen.getByTestId("pro-mobile-more"));

    it("leads with Maneuver / Scheme / Attack tiles, a missing one disabled", () => {
      const onAction = jest.fn();
      render(<ProDock {...props({ onAction })} />);
      openSheet();

      expect(screen.getByRole("button", { name: /attack.*not available/i })).toBeDisabled();
      fireEvent.click(screen.getByRole("button", { name: /^maneuver/i }));
      expect(onAction).toHaveBeenCalledWith(MANEUVER);
    });

    it("does not list a tile's action a second time underneath", () => {
      render(<ProDock {...props({ describe: (a) => `row ${(a as { type: string }).type}` })} />);
      openSheet();

      expect(screen.queryByRole("button", { name: "row MANEUVER" })).toBeNull();
    });

    it("opens a tile with several choices into just those rows", () => {
      const onAction = jest.fn();
      render(
        <ProDock
          {...props({
            onAction,
            rows: rowsOf(MANEUVER, ATTACK_A, ATTACK_B),
            describe: (a) => ((a as { target?: string }).target ? `hit ${(a as { target: string }).target}` : "move"),
          })}
        />
      );
      openSheet();

      fireEvent.click(screen.getByRole("button", { name: /attack.*2 targets/i }));
      fireEvent.click(screen.getByRole("button", { name: "hit f3" }));

      expect(onAction).toHaveBeenCalledWith(ATTACK_B);
      expect(screen.getByRole("button", { name: /all actions/i })).toBeInTheDocument();
    });

    it("shows no tiles on a forced decision", () => {
      render(<ProDock {...props({ hasPrompt: true })} />);

      expect(screen.queryByTestId("pro-action-tiles")).toBeNull();
    });
  });

  describe("card choices as card faces (mobile step 2)", () => {
    const BOOST_1 = { type: "BOOST_MOVE", card: "c1" } as unknown as Action;
    const BOOST_2 = { type: "BOOST_MOVE", card: "c2" } as unknown as Action;
    const END = { type: "END_MANEUVER" } as unknown as Action;
    const COMMIT_DOWN = { type: "COMMIT_ATTACK_CARD", card: "c7" } as unknown as Action;
    const COMMIT_UP = { type: "COMMIT_ATTACK_CARD", card: "c7", faceUp: true } as unknown as Action;
    const rowsOf = (...actions: Action[]) => actions.map((action) => ({ action, hotkey: null, dividerBefore: false }));
    const label = (a: Action) => {
      const x = a as { type: string; card?: string; faceUp?: boolean };
      return x.card ? `${x.type} ${x.card}${x.faceUp ? " up" : ""}` : x.type;
    };
    const renderCard = (card: string) => <span data-testid={`face-${card}`}>{card}</span>;

    it("shows the cards to pick instead of text rows, and plays the picked one", () => {
      const onAction = jest.fn();
      render(<ProDock {...props({ onAction, rows: rowsOf(END, BOOST_1, BOOST_2), describe: label, renderCard })} />);
      fireEvent.click(screen.getByTestId("pro-mobile-more"));

      expect(screen.getByText("Boost your move")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "BOOST_MOVE c2" })).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Pick: BOOST_MOVE c2" }));
      fireEvent.click(screen.getByRole("button", { name: "BOOST_MOVE c2" }));

      expect(onAction).toHaveBeenCalledWith(BOOST_2);
    });

    it("offers each variant of the picked card as its own confirm button", () => {
      const onAction = jest.fn();
      render(<ProDock {...props({ onAction, hasPrompt: false, combatPanel: <div>COMBAT</div>, rows: rowsOf(COMMIT_DOWN, COMMIT_UP), describe: label, renderCard })} />);

      fireEvent.click(screen.getByRole("button", { name: "Pick: COMMIT_ATTACK_CARD c7" }));
      fireEvent.click(screen.getByRole("button", { name: "COMMIT_ATTACK_CARD c7 up" }));

      expect(onAction).toHaveBeenCalledWith(COMMIT_UP);
      expect(screen.getByRole("button", { name: "COMMIT_ATTACK_CARD c7" })).toBeInTheDocument();
    });

    it("tells a plain defense apart from its item-attach twin, and only the second spends the item (#841)", () => {
      // Real describeAction, as the page wires it: the picker is the only way to
      // answer a defense on phones, so the two confirm buttons must read differently.
      const catalog: Record<string, CardMeta> = { "k/clobber": { title: "Clobber", type: "versatile", value: 3, boost: 1 } };
      const PLAIN = { type: "COMMIT_DEFENSE_CARD", player: "p1", card: "k/clobber#1" } as unknown as Action;
      const WITH_ITEM = { type: "COMMIT_DEFENSE_CARD", player: "p1", card: "k/clobber#1", attachItem: true } as unknown as Action;
      const onAction = jest.fn();
      const describe = (a: Action) =>
        describeAction(catalog, a, { nameOf: (id) => id, attachItem: { label: "Shield", value: 1 } });
      render(<ProDock {...props({ onAction, hasPrompt: false, combatPanel: <div>COMBAT</div>, rows: rowsOf(PLAIN, WITH_ITEM), describe, renderCard })} />);

      fireEvent.click(screen.getByRole("button", { name: "Pick: Defend with Clobber (3/1)" }));
      const picker = within(screen.getByTestId("pro-card-picker"));
      const plainButton = picker.getByRole("button", { name: "Defend with Clobber (3/1)" });
      const itemButton = picker.getByRole("button", { name: "Defend with Clobber (3/1) + Shield (+1)" });
      expect(plainButton).not.toBe(itemButton);

      jest.useFakeTimers();
      try {
        fireEvent.click(plainButton);
        expect(onAction).toHaveBeenLastCalledWith(PLAIN);
        // Past the double-tap latch (#840): in real play a STATE lands between
        // the two taps and resets it; here nothing does.
        jest.advanceTimersByTime(TAP_LATCH_MS + 1);
        fireEvent.click(itemButton);
        expect(onAction).toHaveBeenLastCalledWith(WITH_ITEM);
      } finally {
        jest.useRealTimers();
      }
    });

    it("keeps the plain text rows when no card renderer is given", () => {
      render(<ProDock {...props({ rows: rowsOf(END, BOOST_1), describe: label })} />);
      fireEvent.click(screen.getByTestId("pro-mobile-more"));

      expect(screen.getByRole("button", { name: "BOOST_MOVE c1" })).toBeInTheDocument();
    });
  });

  it("forgets a picked card when the optional sheet is closed", () => {
    const BOOST = { type: "BOOST_MOVE", card: "c1" } as unknown as Action;
    const renderCard = (card: string) => <span>{card}</span>;
    const rows = [MANEUVER, BOOST].map((action) => ({ action, hotkey: null, dividerBefore: false }));
    render(<ProDock {...props({ rows, renderCard, describe: (a) => (a as { type: string }).type })} />);
    fireEvent.click(screen.getByTestId("pro-mobile-more"));
    fireEvent.click(screen.getByRole("button", { name: "Pick: BOOST_MOVE" }));
    expect(screen.getByRole("button", { name: "BOOST_MOVE" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /close actions/i }));
    fireEvent.click(screen.getByTestId("pro-mobile-more"));

    expect(screen.queryByRole("button", { name: "BOOST_MOVE" })).toBeNull();
  });

  it("keeps Don't defend next to the defense cards instead of down in the list", () => {
    const COMMIT = { type: "COMMIT_DEFENSE_CARD", card: "c3" } as unknown as Action;
    const DECLINE = { type: "DECLINE_DEFENSE" } as unknown as Action;
    const onAction = jest.fn();
    const rows = [COMMIT, DECLINE].map((action) => ({ action, hotkey: null, dividerBefore: false }));
    render(
      <ProDock
        {...props({
          rows,
          onAction,
          combatPanel: <div>COMBAT</div>,
          renderCard: (card: string) => <span>{card}</span>,
          describe: (a) => ((a as { type: string }).type === "DECLINE_DEFENSE" ? "Don't defend" : "Defend with c3"),
        })}
      />
    );

    const picker = screen.getByTestId("pro-card-picker");
    expect(screen.getAllByRole("button", { name: "Don't defend" })).toHaveLength(1);
    fireEvent.click(within(picker).getByRole("button", { name: "Don't defend" }));
    expect(onAction).toHaveBeenCalledWith(DECLINE);
  });

  describe("double-tap latch (p2p #840)", () => {
    const COMMIT = { type: "COMMIT_DEFENSE_CARD", card: "c3" } as unknown as Action;
    const DECLINE = { type: "DECLINE_DEFENSE" } as unknown as Action;
    const defenseProps = (onAction: jest.Mock, over: Partial<ProDockProps> = {}) =>
      props({
        rows: [COMMIT, DECLINE].map((action) => ({ action, hotkey: null, dividerBefore: false })),
        onAction,
        combatPanel: <div>COMBAT</div>,
        renderCard: (card: string) => <span>{card}</span>,
        describe: (a) => ((a as { type: string }).type === "DECLINE_DEFENSE" ? "Don't defend" : "Defend with c3"),
        ...over,
      });
    const doubleTap = (el: HTMLElement) => {
      fireEvent.click(el);
      fireEvent.click(el);
    };

    it("sends a one-tap tile's action once when it is double-tapped before the next STATE", () => {
      const onAction = jest.fn();
      const { rerender } = render(<ProDock {...props({ onAction })} />);
      fireEvent.click(screen.getByTestId("pro-mobile-more"));

      doubleTap(screen.getByRole("button", { name: /^maneuver/i }));
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(onAction).toHaveBeenCalledWith(MANEUVER);

      // The answering STATE hands the dock a new view: the next tap is a new decision.
      rerender(<ProDock {...props({ onAction, view: { ...view, actionsRemaining: 1 } as unknown as PlayerView })} />);
      fireEvent.click(screen.getByRole("button", { name: /^maneuver/i }));
      expect(onAction).toHaveBeenCalledTimes(2);
    });

    it("sends Don't defend once when it is double-tapped", () => {
      const onAction = jest.fn();
      render(<ProDock {...defenseProps(onAction)} />);

      const picker = screen.getByTestId("pro-card-picker");
      doubleTap(within(picker).getByRole("button", { name: "Don't defend" }));
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(onAction).toHaveBeenCalledWith(DECLINE);
    });

    it("sends a card-picker confirm once when it is double-tapped", () => {
      const onAction = jest.fn();
      render(<ProDock {...defenseProps(onAction)} />);

      const picker = screen.getByTestId("pro-card-picker");
      fireEvent.click(within(picker).getByRole("button", { name: /^Pick: Defend with c3/ }));
      doubleTap(within(picker).getByRole("button", { name: "Defend with c3" }));
      expect(onAction).toHaveBeenCalledTimes(1);
      expect(onAction).toHaveBeenCalledWith(COMMIT);
    });

    it("lets a deliberate retry through once the latch grace has passed (no STATE after a rejection)", () => {
      jest.useFakeTimers();
      try {
        const onAction = jest.fn();
        render(<ProDock {...defenseProps(onAction)} />);
        const picker = screen.getByTestId("pro-card-picker");
        const decline = within(picker).getByRole("button", { name: "Don't defend" });

        fireEvent.click(decline);
        jest.advanceTimersByTime(TAP_LATCH_MS - 1);
        fireEvent.click(decline);
        expect(onAction).toHaveBeenCalledTimes(1);

        jest.advanceTimersByTime(2);
        fireEvent.click(decline);
        expect(onAction).toHaveBeenCalledTimes(2);
      } finally {
        jest.useRealTimers();
      }
    });
  });

  describe("after the combat is decided (mobile polish)", () => {
    it("gives the board back while the other side resolves after-combat effects", () => {
      render(<ProDock {...props({ combatPanel: <div>COMBAT</div>, combatSummary: "Attacker wins · 1 dmg", rows: [] })} />);

      expect(screen.queryByTestId("pro-mobile-sheet")).toBeNull();
      expect(screen.getByTestId("pro-mobile-pills")).toHaveTextContent("Attacker wins · 1 dmg");
    });

    it("keeps the sheet while the combat is still undecided", () => {
      render(<ProDock {...props({ combatPanel: <div>COMBAT</div>, combatSummary: null })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
    });

    it("shrinks the decided combat to its result line above an after-combat question", () => {
      render(<ProDock {...props({ combatPanel: <div>COMBAT</div>, combatSummary: "Attacker wins · 2 dmg", hasPrompt: true })} />);

      expect(screen.queryByText("COMBAT")).toBeNull();
      expect(screen.getByTestId("pro-combat-summary")).toHaveTextContent("Attacker wins · 2 dmg");
      expect(screen.getByText("PROMPT PANEL")).toBeInTheDocument();
    });

    it("uses the slim bar for an after-combat move picked on the board", () => {
      render(<ProDock {...props({ combatPanel: <div>COMBAT</div>, combatSummary: "Defender wins · 0 dmg", hasPrompt: true, highlightedCount: 3 })} />);

      expect(screen.getByTestId("pro-mobile-pickbar")).toBeInTheDocument();
    });
  });

  describe("minimizing a forced sheet (player feedback)", () => {
    it("puts an after-combat question on the slim bar and opens it again", () => {
      render(<ProDock {...props({ hasPrompt: true, promptPanel: <div>KING KONG&apos;S ABILITY</div> })} />);

      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));

      expect(screen.queryByText("KING KONG'S ABILITY")).toBeNull();
      const bar = screen.getByTestId("pro-mobile-pickbar");
      expect(bar).toHaveTextContent("A decision is waiting");

      fireEvent.click(within(bar).getByRole("button", { name: /open/i }));

      expect(screen.getByText("KING KONG'S ABILITY")).toBeInTheDocument();
    });

    it("keeps the combat panel reachable after minimizing it", () => {
      render(<ProDock {...props({ combatPanel: <div>COMBAT</div> })} />);

      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.queryByText("COMBAT")).toBeNull();

      fireEvent.click(within(screen.getByTestId("pro-mobile-pickbar")).getByRole("button", { name: /open/i }));
      expect(screen.getByText("COMBAT")).toBeInTheDocument();
    });

    it("brings the sheet back for the next decision", () => {
      const view1 = { ...view, prompt: { promptId: "p1" } } as unknown as PlayerView;
      const view2 = { ...view, prompt: { promptId: "p2" } } as unknown as PlayerView;
      const { rerender } = render(<ProDock {...props({ view: view1, hasPrompt: true })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.getByTestId("pro-mobile-pickbar")).toBeInTheDocument();

      rerender(<ProDock {...props({ view: view2, hasPrompt: true })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
    });

    // #1717: the setup sidekick choice and the same seat's mulligan that follows it
    // both arrive as promptId "p0", so a minimise keyed on the bare id carried over.
    it("brings the sheet back when the next prompt reuses the id (sidekick choice → mulligan)", () => {
      const sidekick = { promptId: "p0", player: "p1", kind: "CHOOSE_OPTION", description: "Choose your sidekick", options: [] };
      const mulligan = { promptId: "p0", player: "p1", kind: "MULLIGAN", options: [] };
      const setup = (prompt: object) => ({ ...view, phase: "SETUP", prompt }) as unknown as PlayerView;
      const { rerender } = render(<ProDock {...props({ view: setup(sidekick), hasPrompt: true })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.getByTestId("pro-mobile-pickbar")).toBeInTheDocument();

      rerender(<ProDock {...props({ view: setup(mulligan), hasPrompt: true })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
      expect(screen.queryByTestId("pro-mobile-pickbar")).toBeNull();
    });

    it("brings the sheet back when the same id moves to the next seat's sidekick choice", () => {
      const forSeat = (player: string) =>
        ({ ...view, phase: "SETUP", prompt: { promptId: "p0", player, kind: "CHOOSE_OPTION", description: "Choose your sidekick", options: [] } }) as unknown as PlayerView;
      const { rerender } = render(<ProDock {...props({ view: forSeat("p1"), hasPrompt: true })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));

      rerender(<ProDock {...props({ view: forSeat("p2"), hasPrompt: true })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
    });

    // #874: a prompt-less combat / walk has a constant key ("combat",
    // "stepping"), so one minimise used to collapse every later one.
    it("opens the next combat in full after the last one was minimized", () => {
      const { rerender } = render(<ProDock {...props({ combatPanel: <div>COMBAT 1</div> })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.queryByText("COMBAT 1")).toBeNull();

      rerender(<ProDock {...props({ combatPanel: null })} />);
      rerender(<ProDock {...props({ combatPanel: <div>COMBAT 2</div> })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
      expect(screen.getByText("COMBAT 2")).toBeInTheDocument();
    });

    it("opens the next walk's End/Cancel sheet in full after the last one was minimized", () => {
      const walk = (fighterName: string) => ({
        fighterName, movesLeft: 3, canEnd: true, onEnd: () => {}, onCancel: () => {},
      });
      const { rerender } = render(<ProDock {...props({ stepping: walk("King Kong") })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.queryByRole("button", { name: /end move here/i })).toBeNull();

      rerender(<ProDock {...props({ stepping: null })} />);
      rerender(<ProDock {...props({ stepping: walk("King Kong") })} />);

      expect(screen.getByTestId("pro-mobile-sheet")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /end move here/i })).toBeInTheDocument();
    });

    // A chained attack (a second combat straight after the first, the frozen
    // combat-1 panel held over combat 2's commit) never has an un-forced frame
    // in between, so the reset alone can't catch it: the key itself must change.
    it("opens a chained combat in full with no un-forced frame between the two", () => {
      const combat = (attacker: string, stage: string, card: string | null) =>
        ({ ...view, combat: { attackerPlayer: "p1", defenderPlayer: "p2", attacker, target: "p2/hero", stage,
          attackerCard: card ? { instance: card } : null, defenderCard: null } }) as unknown as PlayerView;
      const { rerender } = render(
        <ProDock {...props({ view: combat("p1/hero", "COMMIT_DEFENSE", null), combatPanel: <div>COMBAT 1</div> })} />,
      );
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      rerender(<ProDock {...props({ view: combat("p1/hero", "AFTER", "c1#1"), combatPanel: <div>COMBAT 1</div> })} />);
      expect(screen.queryByText("COMBAT 1")).toBeNull();

      // Same attacker, same target, same turn — only the restarted stage says it's a new combat.
      rerender(<ProDock {...props({ view: combat("p1/hero", "COMMIT_DEFENSE", null), combatPanel: <div>COMBAT 2</div> })} />);

      expect(screen.getByText("COMBAT 2")).toBeInTheDocument();
    });

    it("keeps one combat minimized through its own reveal", () => {
      const combat = (stage: string, card: string | null) =>
        ({ ...view, combat: { attackerPlayer: "p1", defenderPlayer: "p2", attacker: "p1/hero", target: "p2/hero", stage,
          attackerCard: card ? { instance: card } : null, defenderCard: null } }) as unknown as PlayerView;
      const { rerender } = render(<ProDock {...props({ view: combat("COMMIT_DEFENSE", null), combatPanel: <div>COMBAT</div> })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));

      rerender(<ProDock {...props({ view: combat("DURING", "c1#1"), combatPanel: <div>COMBAT</div> })} />);
      rerender(<ProDock {...props({ view: combat("DAMAGE", "c1#1"), combatPanel: <div>COMBAT</div> })} />);

      expect(screen.queryByText("COMBAT")).toBeNull();
      expect(screen.getByTestId("pro-mobile-pickbar")).toHaveTextContent("A decision is waiting");
    });

    it("opens the next walk in full when a new walk replaces the minimized one directly", () => {
      const walk = (instanceKey: string) => ({
        fighterName: "Kenshiro", movesLeft: 2, canEnd: true, onEnd: () => {}, onCancel: () => {}, instanceKey,
      });
      const { rerender } = render(<ProDock {...props({ stepping: walk("p1/hero@s1") })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));

      rerender(<ProDock {...props({ stepping: walk("p1/hero@s4") })} />);

      expect(screen.getByRole("button", { name: /end move here/i })).toBeInTheDocument();
    });

    it("opens the next combat in full in the landscape HUD too", () => {
      const { rerender } = render(<ProDock {...props({ mobile: "hud", combatPanel: <div>COMBAT 1</div> })} />);
      fireEvent.click(screen.getByRole("button", { name: /minimize/i }));
      expect(screen.queryByText("COMBAT 1")).toBeNull();

      rerender(<ProDock {...props({ mobile: "hud", combatPanel: null })} />);
      rerender(<ProDock {...props({ mobile: "hud", combatPanel: <div>COMBAT 2</div> })} />);

      expect(screen.getByText("COMBAT 2")).toBeInTheDocument();
    });
  });

  describe("landscape rail (mobile polish)", () => {
    const BOOST = { type: "BOOST_MOVE", card: "c1" } as unknown as Action;
    const ATTACK_A = { type: "DECLARE_ATTACK", attacker: "f1", target: "f2" } as unknown as Action;
    const ATTACK_B = { type: "DECLARE_ATTACK", attacker: "f1", target: "f3" } as unknown as Action;
    const rowsOf = (...actions: Action[]) => actions.map((action) => ({ action, hotkey: null, dividerBefore: false }));

    it("leads the open rail with the action tiles", () => {
      const onAction = jest.fn();
      render(<ProDock {...props({ mobile: "rail", onAction })} />);

      expect(screen.getByTestId("pro-action-tiles")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /^maneuver/i }));
      expect(onAction).toHaveBeenCalledWith(MANEUVER);
    });

    it("shows card choices as card faces in the rail", () => {
      const onAction = jest.fn();
      const describe = (a: Action) => (a as { type: string }).type;
      render(<ProDock {...props({ mobile: "rail", onAction, rows: rowsOf(BOOST), describe, renderCard: (c: string) => <span>{c}</span> })} />);

      fireEvent.click(screen.getByRole("button", { name: "Pick: BOOST_MOVE" }));
      fireEvent.click(screen.getByRole("button", { name: "BOOST_MOVE" }));

      expect(onAction).toHaveBeenCalledWith(BOOST);
    });

    it("drops an opened tile's narrowed list once the legal actions change", () => {
      const rows = rowsOf(MANEUVER, ATTACK_A, ATTACK_B);
      const { rerender } = render(<ProDock {...props({ mobile: "rail", rows })} />);
      fireEvent.click(screen.getByRole("button", { name: /attack.*2 targets/i }));
      expect(screen.getByRole("button", { name: /all actions/i })).toBeInTheDocument();

      rerender(<ProDock {...props({ mobile: "rail", rows: rowsOf(MANEUVER, ATTACK_A) })} />);

      expect(screen.getByTestId("pro-action-tiles")).toBeInTheDocument();
    });

    it("keeps the tiles out of a forced decision", () => {
      render(<ProDock {...props({ mobile: "rail", hasPrompt: true })} />);

      expect(screen.queryByTestId("pro-action-tiles")).toBeNull();
    });
  });

  it("writes one action left in the singular", () => {
    render(<ProDock {...props({ view: { ...view, actionsRemaining: 1 } as unknown as PlayerView, hasPrompt: true })} />);

    expect(screen.getByTestId("pro-mobile-sheet")).toHaveTextContent("1 action left");
  });
});

// Phone-first (issue #TBD): the endgame sheet is force-open the moment
// view.winner is set (see sheetForced above), so on a phone the Rematch
// button is never behind a "tap to expand" step — it's on screen the instant
// the game ends, same as VICTORY!/DEFEAT itself.
describe("ProDock portrait — one-tap rematch", () => {
  it("surfaces the Rematch button inside the force-open endgame sheet", () => {
    render(
      <ProDock
        {...props({
          view: { ...view, winner: "p1", phase: "GAME_OVER" } as unknown as PlayerView,
          rematchHref: "/pro/game?rematch=1&hero=GINGERBREAD",
        })}
      />,
    );

    const sheet = screen.getByTestId("pro-mobile-sheet");
    const link = within(sheet).getByRole("link", { name: /rematch/i });
    expect(link).toHaveAttribute("href", "/pro/game?rematch=1&hero=GINGERBREAD");
  });
});

// Issue #1738: during a combat, the decision this seat owes leads the phone
// sheet and the combat panel follows, so the options are in view when the sheet
// opens with no scroll at all.
describe("ProDock phones — the decision leads a combat (#1738)", () => {
  const COMMIT = { type: "COMMIT_DEFENSE_CARD", card: "c3" } as unknown as Action;
  const DECLINE = { type: "DECLINE_DEFENSE" } as unknown as Action;
  const combatView = (prompt: { promptId: string; player: string } | null) =>
    ({ ...view, prompt, combat: {} } as unknown as PlayerView);
  /** true when `a` comes before `b` in document order */
  const before = (a: HTMLElement, b: HTMLElement) =>
    !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

  it.each(["portrait", "rail", "hud"] as const)("puts this seat's prompt above the combat panel (%s)", (mobile) => {
    render(
      <ProDock
        {...props({
          mobile,
          hasPrompt: true,
          view: combatView({ promptId: "p9", player: "p1" }),
          combatPanel: <div>COMBAT</div>,
        })}
      />
    );

    expect(before(screen.getByText("PROMPT PANEL"), screen.getByText("COMBAT"))).toBe(true);
  });

  it("puts the defense cards and Don't defend above the combat panel, unpinned", () => {
    render(
      <ProDock
        {...props({
          rows: [COMMIT, DECLINE].map((action) => ({ action, hotkey: null, dividerBefore: false })),
          view: combatView(null),
          combatPanel: <div>COMBAT</div>,
          renderCard: (card: string) => <span>{card}</span>,
          describe: (a) => ((a as { type: string }).type === "DECLINE_DEFENSE" ? "Don't defend" : "Defend with c3"),
        })}
      />
    );

    const picker = screen.getByTestId("pro-card-picker");
    expect(before(picker, screen.getByText("COMBAT"))).toBe(true);
    // Nothing above the picker scrolls past it, so its confirm row is not sticky:
    // a sticky row there would paint over the combat panel under it.
    const decline = within(picker).getByRole("button", { name: "Don't defend" });
    expect(getComputedStyle(decline.parentElement as HTMLElement).position).not.toBe("sticky");
  });

  it("keeps the combat panel first while the OPPONENT is the one deciding", () => {
    render(
      <ProDock
        {...props({
          hasPrompt: true,
          view: combatView({ promptId: "p9", player: "p2" }),
          combatPanel: <div>COMBAT</div>,
        })}
      />
    );

    expect(before(screen.getByText("COMBAT"), screen.getByText("PROMPT PANEL"))).toBe(true);
  });

  it("keeps the result line first once the combat is decided", () => {
    render(
      <ProDock
        {...props({
          hasPrompt: true,
          view: combatView({ promptId: "p9", player: "p1" }),
          combatPanel: <div>COMBAT</div>,
          combatSummary: "Attacker wins · 2 dmg",
        })}
      />
    );

    expect(before(screen.getByTestId("pro-combat-summary"), screen.getByText("PROMPT PANEL"))).toBe(true);
  });

  it("moves the panels rather than remounting them when the order flips", () => {
    // A prompt with state of its own (a half-made multi-pick) must survive the
    // combat shrinking to its result line, which flips the order back.
    const Stateful = () => {
      const [n, setN] = useState(0);
      return <button onClick={() => setN(n + 1)}>picked {n}</button>;
    };
    const at = (summary: string | null) =>
      props({
        hasPrompt: true,
        view: combatView({ promptId: "p9", player: "p1" }),
        combatPanel: <div>COMBAT</div>,
        combatSummary: summary,
        promptPanel: <Stateful />,
      });
    const { rerender } = render(<ProDock {...at(null)} />);
    fireEvent.click(screen.getByRole("button", { name: "picked 0" }));

    rerender(<ProDock {...at("Attacker wins · 2 dmg")} />);

    expect(screen.getByRole("button", { name: "picked 1" })).toBeInTheDocument();
  });

  it("leaves the desktop dock's order alone", () => {
    render(
      <ProDock
        {...props({
          mobile: false,
          hasPrompt: true,
          view: combatView({ promptId: "p9", player: "p1" }),
          combatPanel: <div>COMBAT</div>,
        })}
      />
    );

    expect(before(screen.getByText("COMBAT"), screen.getByText("PROMPT PANEL"))).toBe(true);
  });
});
