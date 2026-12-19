import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { HandDrawer } from "./ProMobileHand";
import type { HandCardAction } from "./ProHand";

/** #1745: the drawer's footer promises "tap to play" only when a card can be played. */
const renderDrawer = (actionsFor: (i: string) => HandCardAction[]) =>
  render(
    <ChakraProvider>
      <HandDrawer
        hand={["a/one#1", "a/two#1"]}
        resolveCard={() => null}
        labelFor={(i) => i}
        actionsFor={actionsFor}
        onAction={() => {}}
        deckCount={10}
        discardCount={2}
        onClose={() => {}}
      />
    </ChakraProvider>,
  );

describe("HandDrawer footer", () => {
  it("says 'tap to play' when a card in the hand has an action", () => {
    renderDrawer((i) =>
      i === "a/one#1" ? [{ action: { type: "END_TURN" } as never, label: "Play" }] : [],
    );
    expect(screen.getByText("tap to play · long-press to read")).toBeInTheDocument();
  });

  it("drops the tap promise when nothing in the hand can be played", () => {
    renderDrawer(() => []);
    expect(screen.queryByText(/tap to play/)).not.toBeInTheDocument();
    expect(screen.getByText("long-press to read")).toBeInTheDocument();
  });
});
