import { describe, expect, it } from "vitest";
import {
  AnthropicLlmProvider,
  MockLlmProvider,
  createLlmProvider,
} from "./provider.js";

describe("createLlmProvider", () => {
  it("falls back to the mock provider when ANTHROPIC_API_KEY is unset", () => {
    expect(createLlmProvider({})).toBeInstanceOf(MockLlmProvider);
  });

  it("treats a blank/whitespace key as unset (still the mock)", () => {
    expect(createLlmProvider({ ANTHROPIC_API_KEY: "   " })).toBeInstanceOf(
      MockLlmProvider,
    );
  });

  it("selects the real Anthropic provider when a key is present", () => {
    expect(
      createLlmProvider({ ANTHROPIC_API_KEY: "sk-ant-test" }),
    ).toBeInstanceOf(AnthropicLlmProvider);
  });
});

describe("MockLlmProvider classify", () => {
  it("returns a matching label and the fallback sentinel otherwise", async () => {
    const mock = new MockLlmProvider();
    expect(
      await mock.classify({ message: "I want a refund", labels: ["refund"] }),
    ).toBe("refund");
    expect(
      await mock.classify({ message: "hello there", labels: ["refund"] }),
    ).toBe("__unmatched");
  });
});
