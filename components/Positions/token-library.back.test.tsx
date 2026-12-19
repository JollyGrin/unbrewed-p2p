import { ChakraProvider } from "@chakra-ui/react";
import { fireEvent, render, screen } from "@testing-library/react";
import { BoardToken } from "./position.type";
import { TokenLibraryModal } from "./token-library.modal";

// p2p #1749: an image token can be given a back image, in the add form and on
// its row in the library.

jest.mock("../../lib/icons/gameIcons", () => ({
  iconLabel: (n: string) => n,
  searchIcons: () => [],
  useGameIconsLoad: () => ({ icons: null, failed: false }),
}));
jest.mock("react-hot-toast", () => ({ toast: { success: jest.fn() } }));
// jsdom cannot parse the tabbable selector focus-lock uses.
jest.mock("@chakra-ui/focus-lock", () => ({
  FocusLock: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock("react-color", () => ({ CirclePicker: () => null }));

const FRONT = "https://example.test/front.png";
const BACK = "https://example.test/back.png";

const renderModal = (tokens: BoardToken[] = []) => {
  const onAdd = jest.fn();
  const onPatch = jest.fn();
  render(
    <ChakraProvider>
      <TokenLibraryModal
        isOpen
        onClose={() => {}}
        color="#fff"
        onColorChange={() => {}}
        tokens={tokens}
        linkedHp={{}}
        onAdd={onAdd}
        onPatch={onPatch}
        onDelete={() => {}}
      />
    </ChakraProvider>,
  );
  return { onAdd, onPatch };
};

const type = (field: HTMLElement, value: string) =>
  fireEvent.change(field, { target: { value } });
const addButton = () => screen.getByRole("button", { name: "Add" });
const frontField = () => screen.getByPlaceholderText("https://…/minimap.png");
const piece = (extra: Partial<BoardToken> = {}): BoardToken => ({
  id: "me#1",
  x: 0,
  y: 0,
  imageUrl: FRONT,
  ...extra,
});

describe("TokenLibraryModal back image — adding", () => {
  it("adds an image token with both faces", () => {
    const { onAdd } = renderModal();
    type(frontField(), FRONT);
    type(screen.getByRole("textbox", { name: "Back image URL" }), ` ${BACK} `);
    expect(screen.getByAltText("back preview").getAttribute("src")).toContain(
      "back.png",
    );
    fireEvent.click(addButton());
    expect(onAdd).toHaveBeenCalledWith({
      imageUrl: FRONT,
      altImageUrl: BACK,
      size: 72,
      h: 72,
    });
  });

  it("adds no field when the back is left empty", () => {
    const { onAdd } = renderModal();
    type(frontField(), FRONT);
    fireEvent.click(addButton());
    expect(onAdd.mock.calls[0][0]).not.toHaveProperty("altImageUrl");
  });

  it("offers no back for a table overlay", () => {
    renderModal();
    fireEvent.click(screen.getByRole("checkbox", { name: /table overlay/i }));
    expect(
      screen.queryByRole("textbox", { name: "Back image URL" }),
    ).toBeNull();
  });
});

describe("TokenLibraryModal back image — an existing token", () => {
  const rowField = () =>
    screen.queryByRole("textbox", { name: /back image url for/i });

  it("gains a back image", () => {
    const { onPatch } = renderModal([piece()]);
    type(rowField()!, BACK);
    expect(onPatch).toHaveBeenCalledWith("me#1", { altImageUrl: BACK });
  });

  it("removing it also turns the piece back to its front", () => {
    const { onPatch } = renderModal([
      piece({ altImageUrl: BACK, flipped: true }),
    ]);
    type(rowField()!, "");
    expect(onPatch).toHaveBeenCalledWith("me#1", {
      altImageUrl: undefined,
      flipped: undefined,
    });
  });

  it("is not offered to a sheet piece that already has a second face", () => {
    renderModal([
      piece({ sheet: { cols: 2, rows: 1, index: 0 }, altIndex: 1 }),
    ]);
    expect(rowField()).toBeNull();
  });

  it("is not offered to overlays or discs", () => {
    renderModal([piece({ overlay: true }), { id: "me#2", x: 0, y: 0 }]);
    expect(rowField()).toBeNull();
  });
});
