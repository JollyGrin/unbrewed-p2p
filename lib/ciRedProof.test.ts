// TEMPORARY (issue #1741): proves CI goes red. Reverted in the next commit.
// Lint error: restricted import. Jest failure: the assertion below.
import { GiSwordman } from "react-icons/gi";

test("CI red-run proof", () => {
  expect(typeof GiSwordman).toBe("deliberately failing");
});
