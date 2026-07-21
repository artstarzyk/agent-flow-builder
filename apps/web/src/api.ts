import {
  FaqDocumentSchema,
  FlowDocumentSchema,
  type FaqDocument,
  type FlowDocument,
} from "@agent-flow-builder/shared";

/** Fetch the current flow from the server (the editor's source of truth). */
export async function fetchFlow(): Promise<FlowDocument> {
  const res = await fetch("/flows");
  if (!res.ok) throw new Error(`GET /flows failed: ${res.status}`);
  return FlowDocumentSchema.parse(await res.json());
}

export interface SaveResult {
  ok: boolean;
  errors: string[];
}

/** Persist a flow. Server-side validation errors are returned, not thrown. */
export async function saveFlow(flow: FlowDocument): Promise<SaveResult> {
  const res = await fetch("/flows", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(flow),
  });
  if (res.ok) return { ok: true, errors: [] };
  const body = (await res.json().catch(() => ({}))) as { errors?: string[] };
  return { ok: false, errors: body.errors ?? [`Save failed: ${res.status}`] };
}

/** Fetch the global FAQ knowledge base from the server. */
export async function fetchFaq(): Promise<FaqDocument> {
  const res = await fetch("/faq");
  if (!res.ok) throw new Error(`GET /faq failed: ${res.status}`);
  return FaqDocumentSchema.parse(await res.json());
}

/** Persist the global FAQ KB. Server-side validation errors are returned, not thrown. */
export async function saveFaq(faq: FaqDocument): Promise<SaveResult> {
  const res = await fetch("/faq", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(faq),
  });
  if (res.ok) return { ok: true, errors: [] };
  const body = (await res.json().catch(() => ({}))) as { errors?: string[] };
  return { ok: false, errors: body.errors ?? [`Save failed: ${res.status}`] };
}

/** Start a fresh conversation actor against the current flow; returns its id. */
export async function createConversation(): Promise<string> {
  const res = await fetch("/conversations", { method: "POST" });
  if (!res.ok) throw new Error(`POST /conversations failed: ${res.status}`);
  const body = (await res.json()) as { id: string };
  return body.id;
}
