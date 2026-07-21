import { useCallback, useEffect, useRef, useState } from "react";
import { ServerFrameSchema } from "@agent-flow-builder/shared";
import { createConversation } from "./api.js";

interface ChatMessage {
  role: "user" | "bot";
  text: string;
}

type Status = "connecting" | "open" | "ended" | "escalated" | "error";

export interface ChatDrawerProps {
  open: boolean;
  onClose: () => void;
  onActiveNode: (nodeId: string | null) => void;
}

export function ChatDrawer(props: ChatDrawerProps) {
  const { open, onActiveNode } = props;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<Status>("connecting");
  const [draft, setDraft] = useState("");
  const wsRef = useRef<WebSocket | null>(null);
  const streamingRef = useRef(false);
  const [runId, setRunId] = useState(0);

  // Append a streamed token, opening a fresh bot bubble on the first token of a
  // message. Nodes that emit no tokens (e.g. Classify) never create a bubble.
  const appendBotToken = useCallback((token: string) => {
    setMessages((prev) => {
      if (streamingRef.current) {
        const last = prev[prev.length - 1];
        const text = (last?.role === "bot" ? last.text : "") + token;
        return [...prev.slice(0, -1), { role: "bot", text }];
      }
      streamingRef.current = true;
      return [...prev, { role: "bot", text: token }];
    });
  }, []);

  // Open (or re-open, on restart) the conversation WebSocket.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let socket: WebSocket | null = null;

    setMessages([]);
    setStatus("connecting");
    streamingRef.current = false;
    onActiveNode(null);

    void createConversation()
      .then((id) => {
        if (cancelled) return;
        const scheme = location.protocol === "https:" ? "wss" : "ws";
        socket = new WebSocket(`${scheme}://${location.host}/conversations/${id}`);
        wsRef.current = socket;

        socket.onopen = () => setStatus("open");
        socket.onclose = () =>
          setStatus((s) =>
            s === "error" || s === "escalated" ? s : "ended",
          );
        socket.onmessage = (event) => {
          const parsed = ServerFrameSchema.safeParse(
            JSON.parse(event.data as string),
          );
          if (!parsed.success) return;
          const frame = parsed.data;
          switch (frame.type) {
            case "node_transition":
              onActiveNode(frame.nodeId);
              break;
            case "bot_token":
              appendBotToken(frame.token);
              break;
            case "bot_message_end":
              // Seal the current bubble; the next token opens a new one.
              streamingRef.current = false;
              break;
            case "conversation_end":
              onActiveNode(null);
              setStatus("ended");
              break;
            case "escalated":
              onActiveNode(null);
              setStatus("escalated");
              break;
            case "error":
              onActiveNode(null);
              setMessages((prev) => [
                ...prev,
                { role: "bot", text: `⚠ ${frame.message}` },
              ]);
              setStatus("error");
              break;
          }
        };
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });

    return () => {
      cancelled = true;
      socket?.close();
      wsRef.current = null;
    };
  }, [open, runId, onActiveNode, appendBotToken]);

  const sendMessage = () => {
    const text = draft.trim();
    if (!text || wsRef.current?.readyState !== WebSocket.OPEN) return;
    setMessages((prev) => [...prev, { role: "user", text }]);
    wsRef.current.send(JSON.stringify({ type: "user_message", text }));
    setDraft("");
  };

  if (!open) return null;

  return (
    <section className="flex h-full w-96 flex-col border-l border-slate-200 bg-white">
      <header className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800">Chat preview</h2>
          <p className="text-xs text-slate-400">status: {status}</p>
        </div>
        <div className="flex gap-2">
          <button
            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            onClick={() => setRunId((n) => n + 1)}
          >
            New conversation
          </button>
          <button
            className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
            onClick={props.onClose}
          >
            Close
          </button>
        </div>
      </header>

      {status === "escalated" && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs font-medium text-amber-800">
          ⚠ This conversation has been escalated to a human agent.
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto p-4">
        {messages.map((msg, i) => (
          <div
            key={i}
            className={
              msg.role === "user" ? "flex justify-end" : "flex justify-start"
            }
          >
            <span
              className={`max-w-[80%] whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                msg.role === "user"
                  ? "bg-blue-600 text-white"
                  : "bg-slate-100 text-slate-800"
              }`}
            >
              {msg.text || "…"}
            </span>
          </div>
        ))}
      </div>

      <footer className="border-t border-slate-200 p-3">
        <div className="flex gap-2">
          <input
            className="flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
            placeholder="Type a message…"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") sendMessage();
            }}
            disabled={status !== "open"}
          />
          <button
            className="rounded bg-blue-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-50"
            onClick={sendMessage}
            disabled={status !== "open"}
          >
            Send
          </button>
        </div>
      </footer>
    </section>
  );
}
