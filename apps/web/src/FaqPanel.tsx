import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { FaqDocument, FaqEntry } from "@agent-flow-builder/shared";
import { fetchFaq, saveFaq } from "./api.js";

export interface FaqPanelProps {
  open: boolean;
  onClose: () => void;
}

/** Stable-ish id for a freshly added entry (no crypto dependency needed here). */
function newEntryId(existing: FaqEntry[]): string {
  let n = existing.length + 1;
  const ids = new Set(existing.map((e) => e.id));
  while (ids.has(`faq-${n}`)) n += 1;
  return `faq-${n}`;
}

/**
 * Side panel to view/edit the global FAQ knowledge base. Loaded from GET /faq on
 * mount (no localStorage), edited locally, and persisted via PUT /faq on save.
 */
export function FaqPanel(props: FaqPanelProps) {
  const query = useQuery({
    queryKey: ["faq"],
    queryFn: fetchFaq,
    enabled: props.open,
  });

  if (!props.open) return null;

  return (
    <section className="flex h-full w-96 flex-col border-l border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-800">
          FAQ knowledge base
        </h2>
        <button
          className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
          onClick={props.onClose}
        >
          Close
        </button>
      </header>
      {query.isLoading ? (
        <p className="p-4 text-sm text-slate-400">Loading FAQ…</p>
      ) : query.isError || !query.data ? (
        <p className="p-4 text-sm text-slate-500">
          Could not load the FAQ. Is the server running on :3001?
        </p>
      ) : (
        <FaqEditor key={JSON.stringify(query.data)} initial={query.data} />
      )}
    </section>
  );
}

function FaqEditor({ initial }: { initial: FaqDocument }) {
  const [entries, setEntries] = useState<FaqEntry[]>(initial.entries);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  // Clear the "Saved." note the moment the user edits again.
  useEffect(() => {
    setSaved(false);
  }, [entries]);

  const update = (id: string, patch: Partial<FaqEntry>) =>
    setEntries((prev) =>
      prev.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    );

  const remove = (id: string) =>
    setEntries((prev) => prev.filter((e) => e.id !== id));

  const add = () =>
    setEntries((prev) => [
      ...prev,
      { id: newEntryId(prev), question: "", answer: "" },
    ]);

  const handleSave = async () => {
    setSaving(true);
    const result = await saveFaq({ entries });
    setSaving(false);
    setErrors(result.errors);
    setSaved(result.ok);
  };

  return (
    <>
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {entries.length === 0 && (
          <p className="text-sm text-slate-400">No FAQ entries yet.</p>
        )}
        {entries.map((entry) => (
          <div
            key={entry.id}
            className="rounded border border-slate-200 bg-slate-50 p-3"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase text-slate-400">
                Entry
              </span>
              <button
                className="rounded border border-red-300 px-2 py-0.5 text-xs text-red-600"
                onClick={() => remove(entry.id)}
              >
                Remove
              </button>
            </div>
            <input
              className="mb-2 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              placeholder="Question…"
              value={entry.question}
              onChange={(e) => update(entry.id, { question: e.target.value })}
            />
            <textarea
              className="h-20 w-full rounded border border-slate-300 px-2 py-1 text-sm"
              placeholder="Answer…"
              value={entry.answer}
              onChange={(e) => update(entry.id, { answer: e.target.value })}
            />
          </div>
        ))}
        <button
          className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
          onClick={add}
        >
          + Add entry
        </button>
      </div>
      <footer className="border-t border-slate-200 p-3">
        {errors.length > 0 && (
          <ul className="mb-2 list-disc rounded bg-red-50 px-5 py-2 text-xs text-red-700">
            {errors.map((err, i) => (
              <li key={i}>{err}</li>
            ))}
          </ul>
        )}
        {saved && errors.length === 0 && (
          <p className="mb-2 text-xs text-emerald-600">Saved.</p>
        )}
        <button
          className="w-full rounded bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save FAQ"}
        </button>
      </footer>
    </>
  );
}
