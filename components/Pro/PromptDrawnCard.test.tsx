import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import { ChakraProvider } from "@chakra-ui/react";
import { PromptDrawnCard } from "./PromptDrawnCard";
import { kineticRingsPlacement } from "@/lib/pro/kineticRings";
import type { CardMeta } from "@/lib/pro/protocol";

/** Issue #1752: the Kinetic Rings placement prompt shows the drawn card and its BOOST. */
const catalog: Record<string, CardMeta> = {
  "harry-dresden/fuego": { title: "Fuego", type: "attack", value: 4, boost: 3 },
};

const wrap = (ui: React.ReactElement) => render(<ChakraProvider>{ui}</ChakraProvider>);

describe("PromptDrawnCard", () => {
  it("shows the face, the title and the BOOST of the card the prompt names", () => {
    const placed = kineticRingsPlacement(
      {
        kind: "YES_NO",
        player: "p1",
        options: [
          { id: "yes", label: "Place Fuego on Kinetic Rings" },
          { id: "no", label: "Keep Fuego in hand" },
        ],
      },
      "p1",
      ["harry-dresden/fuego#1"],
      catalog
    )!;
    wrap(<PromptDrawnCard face={<div data-testid="face">{placed.instance}</div>} title={placed.title} boost={placed.boost} />);
    expect(screen.getByTestId("face")).toHaveTextContent("harry-dresden/fuego#1");
    expect(screen.getByTestId("pro-prompt-drawn-title")).toHaveTextContent("Fuego");
    expect(screen.getByTestId("pro-prompt-drawn-boost")).toHaveTextContent("BOOST 3");
  });

  it("says so when the card has no BOOST", () => {
    wrap(<PromptDrawnCard face={<div />} title="Aparturum" boost={null} compact />);
    expect(screen.getByTestId("pro-prompt-drawn-boost")).toHaveTextContent("No BOOST");
  });
});
