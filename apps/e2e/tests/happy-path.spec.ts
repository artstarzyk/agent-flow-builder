import { expect, test } from "@playwright/test";
import {
  buildThreeNodeFlow,
  openChat,
  sendMessageAndAwaitEscalation,
} from "./support/build-flow.js";

test("build a flow, chat with it, and receive a mocked bot reply", async ({
  page,
}) => {
  await page.goto("/");

  await buildThreeNodeFlow(page);

  await openChat(page);
  await sendMessageAndAwaitEscalation(page, "I have a question about my account");

  // The Escalate node's handoff summary comes from MockLlmProvider.summarize —
  // a real (mocked) bot reply, not a canned UI string.
  await expect(page.getByText(/Conversation summary:/)).toBeVisible();
});
