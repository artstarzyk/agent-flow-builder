import { describe, expect, it } from "vitest";
import { SHARED_PACKAGE_NAME } from "./index.js";

describe("shared package scaffold", () => {
  it("exposes a package name constant", () => {
    expect(SHARED_PACKAGE_NAME).toBe("@agent-flow-builder/shared");
  });
});
