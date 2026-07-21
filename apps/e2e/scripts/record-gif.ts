import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, type Page } from "@playwright/test";
import { PNG } from "pngjs";
import { connectHandles, dragNodeAway } from "../tests/support/build-flow.js";
import type * as Gifenc from "gifenc";

// gifenc's CJS build isn't statically analyzable for named ESM imports, so
// `import { GIFEncoder } from "gifenc"` resolves to undefined at runtime —
// go through `require` instead, typed against the ambient module above.
const { GIFEncoder, quantize, applyPalette }: typeof Gifenc =
  createRequire(import.meta.url)("gifenc");

/**
 * Records the README demo GIF: the same Message → Classify → Escalate flow
 * the Playwright happy-path test builds, driven slowly and screenshotted at
 * each step so the recording reads as a walkthrough. Requires the app's dev
 * servers already running (`pnpm dev` from the repo root) — kept separate
 * from `playwright.config.ts`'s webServer so a normal `pnpm run test:e2e`
 * doesn't pay for GIF-only dependencies (gifenc, pngjs).
 */

const WEB_URL = "http://localhost:5173";
const OUT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../docs/demo.gif",
);
const FRAME_DELAY_MS = 650;

/** Encodes and appends the current page state as one GIF frame. */
function makeCapture(page: Page, gif: ReturnType<typeof GIFEncoder>) {
  return async (holdMs = FRAME_DELAY_MS) => {
    const buffer = await page.screenshot({ type: "png" });
    const { width, height, data } = PNG.sync.read(buffer);
    const palette = quantize(data, 256);
    const index = applyPalette(data, palette);
    gif.writeFrame(index, width, height, { palette, delay: holdMs });
  };
}

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } });
  const gif = GIFEncoder();
  const capture = makeCapture(page, gif);

  try {
    await page.goto(WEB_URL, { timeout: 5_000 });
  } catch {
    await browser.close();
    throw new Error(
      `Could not reach ${WEB_URL}. Run "pnpm dev" from the repo root first, ` +
        "then re-run this script.",
    );
  }
  await page
    .locator('.react-flow__node[data-id="welcome"]')
    .getByText("Hi there! Welcome to the support bot.")
    .waitFor();
  await capture(900);

  await page.locator('.react-flow__node[data-id="goodbye"]').click();
  await page.getByRole("button", { name: "Delete" }).click();
  await capture();

  const classifyNode = page.locator('[data-node-type="classify"]');
  const escalateNode = page.locator('[data-node-type="escalate"]');

  await page.getByRole("button", { name: "+ Classify" }).click();
  await dragNodeAway(page, classifyNode, 350, 0);
  await capture();

  await page.getByRole("button", { name: "+ Escalate" }).click();
  await dragNodeAway(page, escalateNode, 0, 350);
  await page.locator(".react-flow__controls-fitview").click();
  await capture();

  await connectHandles(
    page,
    page.locator('.react-flow__node[data-id="welcome"] .react-flow__handle-bottom'),
    classifyNode.locator(".react-flow__handle-top"),
  );
  await capture();

  await connectHandles(
    page,
    classifyNode.locator('.react-flow__handle[data-handleid="fallback"]'),
    escalateNode.locator(".react-flow__handle-top"),
  );
  await capture(900);

  await page.getByRole("button", { name: "Save flow" }).click();
  await page.getByText("Saved.").waitFor();
  await capture(900);

  await page.getByRole("button", { name: "Open chat" }).click();
  await page.getByText("Hi there! Welcome to the support bot.").waitFor();
  await capture(900);

  const input = page.getByPlaceholder("Type a message…");
  await input.fill("I have a question about my account");
  await capture(900);

  await input.press("Enter");
  const escalatedBanner = page.getByText(
    "This conversation has been escalated to a human agent.",
  );
  // Capture a few frames while the mocked summary streams in, then hold on
  // the final escalated state.
  for (let i = 0; i < 6; i++) {
    if (await escalatedBanner.isVisible()) break;
    await page.waitForTimeout(300);
    await capture(300);
  }
  await escalatedBanner.waitFor();
  await capture(1800);

  gif.finish();
  await mkdir(path.dirname(OUT_PATH), { recursive: true });
  await writeFile(OUT_PATH, gif.bytes());

  await browser.close();
  console.log(`Wrote ${OUT_PATH}`);
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
