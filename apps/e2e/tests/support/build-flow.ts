import type { Locator, Page } from "@playwright/test";

/**
 * Drags the mouse from `from` to `to` with a few intermediate moves, so
 * consumers (a connection drag, a whole-node drag) clear React Flow's drag
 * threshold. Exported so the GIF-recording script can reuse the same motion.
 */
export async function dragBetween(
  page: Page,
  from: { x: number; y: number },
  to: { x: number; y: number },
) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  const steps = 12;
  for (let i = 1; i <= steps; i++) {
    await page.mouse.move(
      from.x + ((to.x - from.x) * i) / steps,
      from.y + ((to.y - from.y) * i) / steps,
    );
  }
  await page.mouse.up();
}

/**
 * Drags a connection from the center of `source` to the center of `target`.
 * React Flow wires connections off pointer events on the handle elements, so a
 * plain click-and-drag (with a few intermediate moves to clear its drag
 * threshold) is enough — no native HTML5 drag-and-drop involved.
 */
export async function connectHandles(page: Page, source: Locator, target: Locator) {
  const from = await source.boundingBox();
  const to = await target.boundingBox();
  if (!from || !to) throw new Error("Handle not visible to connect");

  await dragBetween(
    page,
    { x: from.x + from.width / 2, y: from.y + from.height / 2 },
    { x: to.x + to.width / 2, y: to.y + to.height / 2 },
  );
}

/**
 * Drags a whole node by a fixed screen-space offset. Newly added nodes are
 * auto-positioned a few pixels apart from each other (so freshly added nodes
 * visually overlap) — moving each one clear before the next is added keeps
 * every node's handles unobstructed for `connectHandles` to hit.
 */
export async function dragNodeAway(page: Page, node: Locator, dx: number, dy: number) {
  const box = await node.boundingBox();
  if (!box) throw new Error("Node not visible to drag");
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await dragBetween(page, from, { x: from.x + dx, y: from.y + dy });
}

/**
 * Builds a Message → Classify → Escalate flow starting from the app's default
 * seed flow (a "welcome" message linked to a "goodbye" message): the goodbye
 * node is removed, a Classify node and an Escalate node are added, wired
 * (welcome → classify, classify's fallback → escalate — the classify node's
 * default labels are left unwired, so the mock classifier's result never
 * matches a branch and the fallback edge always fires), and the flow is saved.
 */
export async function buildThreeNodeFlow(page: Page): Promise<void> {
  await page
    .locator('.react-flow__node[data-id="welcome"]')
    .getByText("Hi there! Welcome to the support bot.")
    .waitFor();

  // Remove the seed flow's second node; its edge is removed with it.
  await page.locator('.react-flow__node[data-id="goodbye"]').click();
  await page.getByRole("button", { name: "Delete" }).click();

  const classifyNode = page.locator('[data-node-type="classify"]');
  const escalateNode = page.locator('[data-node-type="escalate"]');

  // Add and reposition one node at a time: each new node spawns a few pixels
  // from the last, so moving Classify clear before Escalate is added keeps
  // them from landing on top of each other (which would block the drags below).
  await page.getByRole("button", { name: "+ Classify" }).click();
  await dragNodeAway(page, classifyNode, 350, 0);

  await page.getByRole("button", { name: "+ Escalate" }).click();
  await dragNodeAway(page, escalateNode, 0, 350);

  // Re-fit so every node is on screen before computing handle coordinates for
  // the drag-connections below.
  await page.locator(".react-flow__controls-fitview").click();

  await connectHandles(
    page,
    page.locator('.react-flow__node[data-id="welcome"] .react-flow__handle-bottom'),
    classifyNode.locator(".react-flow__handle-top"),
  );
  await connectHandles(
    page,
    classifyNode.locator('.react-flow__handle[data-handleid="fallback"]'),
    escalateNode.locator(".react-flow__handle-top"),
  );

  await page.getByRole("button", { name: "Save flow" }).click();
  await page.getByText("Saved.").waitFor();
}

/** Opens the chat drawer and waits for the seed Message node's greeting. */
export async function openChat(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByText("Hi there! Welcome to the support bot.").waitFor();
}

/**
 * Sends a user message and waits for the conversation to reach the Escalate
 * node's handoff — the mocked LLM-generated summary and the "escalated" banner.
 */
export async function sendMessageAndAwaitEscalation(
  page: Page,
  text: string,
): Promise<void> {
  const input = page.getByPlaceholder("Type a message…");
  await input.fill(text);
  await input.press("Enter");

  await page
    .getByText("This conversation has been escalated to a human agent.")
    .waitFor();
}
