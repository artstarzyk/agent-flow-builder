import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  addEdge,
  useEdgesState,
  useNodesState,
  type Connection,
} from "@xyflow/react";
import {
  FlowDocumentSchema,
  findFlowStructureErrors,
  type FlowDocument,
} from "@agent-flow-builder/shared";
import { fetchFlow, saveFlow } from "./api.js";
import { FlowCanvas } from "./FlowCanvas.js";
import { Inspector } from "./Inspector.js";
import { ChatDrawer } from "./ChatDrawer.js";
import { FaqPanel } from "./FaqPanel.js";
import { toFlowDocument, toReactFlow, type EditorNode } from "./flow-model.js";

export function App() {
  const query = useQuery({ queryKey: ["flow"], queryFn: fetchFlow });

  if (query.isLoading) {
    return <Centered>Loading flow…</Centered>;
  }
  if (query.isError || !query.data) {
    return <Centered>Could not load flow. Is the server running on :3001?</Centered>;
  }
  // Remount the editor when the server's flow identity changes.
  return <Editor key={query.data.id} initialFlow={query.data} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-screen items-center justify-center text-slate-500">
      {children}
    </div>
  );
}

function Editor({ initialFlow }: { initialFlow: FlowDocument }) {
  const initial = useMemo(() => toReactFlow(initialFlow), [initialFlow]);
  const [nodes, setNodes, onNodesChange] = useNodesState<EditorNode>(
    initial.nodes,
  );
  const [edges, setEdges, onEdgesChange] = useEdgesState(initial.edges);
  const [flowName, setFlowName] = useState(initialFlow.name);
  const [startNodeId, setStartNodeId] = useState(initialFlow.startNodeId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeNodeId, setActiveNodeId] = useState<string | null>(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [faqOpen, setFaqOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveErrors, setSaveErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  // Inject start/active decoration for rendering without duplicating state.
  const displayNodes = useMemo<EditorNode[]>(
    () =>
      nodes.map((node) => ({
        ...node,
        data: {
          ...node.data,
          isStart: node.id === startNodeId,
          isActive: node.id === activeNodeId,
        },
      })),
    [nodes, startNodeId, activeNodeId],
  );

  const selectedNode = displayNodes.find((n) => n.id === selectedId) ?? null;

  const addNode = (node: EditorNode) => {
    setNodes((prev) => [...prev, node]);
    if (nodes.length === 0) setStartNodeId(node.id);
  };

  const handleAddNode = () => {
    const id = `node-${Date.now()}`;
    addNode({
      id,
      type: "message",
      position: { x: 120 + nodes.length * 40, y: 120 + nodes.length * 40 },
      data: {
        nodeType: "message",
        text: "New message",
        labels: [],
        isStart: false,
        isActive: false,
      },
    });
  };

  const handleAddClassifyNode = () => {
    const id = `node-${Date.now()}`;
    addNode({
      id,
      type: "classify",
      position: { x: 120 + nodes.length * 40, y: 120 + nodes.length * 40 },
      data: {
        nodeType: "classify",
        text: "",
        labels: ["intent_a", "intent_b"],
        isStart: false,
        isActive: false,
      },
    });
  };

  const handleAddAnswerNode = () => {
    const id = `node-${Date.now()}`;
    addNode({
      id,
      type: "answer",
      position: { x: 120 + nodes.length * 40, y: 120 + nodes.length * 40 },
      data: {
        nodeType: "answer",
        text: "",
        labels: [],
        isStart: false,
        isActive: false,
      },
    });
  };

  const handleAddEscalateNode = () => {
    const id = `node-${Date.now()}`;
    addNode({
      id,
      type: "escalate",
      position: { x: 120 + nodes.length * 40, y: 120 + nodes.length * 40 },
      data: {
        nodeType: "escalate",
        text: "",
        labels: [],
        isStart: false,
        isActive: false,
      },
    });
  };

  const handleChangeText = (nodeId: string, text: string) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, text } } : n,
      ),
    );
  };

  const handleChangeLabels = (nodeId: string, labels: string[]) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.id === nodeId ? { ...n, data: { ...n.data, labels } } : n,
      ),
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    setNodes((prev) => prev.filter((n) => n.id !== nodeId));
    setEdges((prev) =>
      prev.filter((e) => e.source !== nodeId && e.target !== nodeId),
    );
    if (selectedId === nodeId) setSelectedId(null);
    if (startNodeId === nodeId) {
      const remaining = nodes.filter((n) => n.id !== nodeId);
      setStartNodeId(remaining[0]?.id ?? "");
    }
  };

  const handleSave = async () => {
    setSaved(false);
    const doc = toFlowDocument({
      id: initialFlow.id,
      name: flowName,
      startNodeId,
      nodes,
      edges,
    });

    const parsed = FlowDocumentSchema.safeParse(doc);
    const clientErrors = parsed.success
      ? findFlowStructureErrors(parsed.data)
      : parsed.error.issues.map(
          (i) => `${i.path.join(".") || "flow"}: ${i.message}`,
        );

    if (clientErrors.length > 0) {
      setSaveErrors(clientErrors);
      return;
    }

    setSaving(true);
    const result = await saveFlow(parsed.success ? parsed.data : doc);
    setSaving(false);
    setSaveErrors(result.errors);
    setSaved(result.ok);
  };

  return (
    <div className="flex h-screen w-screen flex-col">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2">
        <h1 className="text-sm font-semibold text-slate-800">
          agent-flow-builder
        </h1>
        <div className="flex gap-2">
          <button
            className="rounded border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            onClick={() => setFaqOpen((o) => !o)}
          >
            {faqOpen ? "Hide FAQ" : "FAQ"}
          </button>
          <button
            className="rounded bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-500"
            onClick={() => setChatOpen((o) => !o)}
          >
            {chatOpen ? "Hide chat" : "Open chat"}
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1">
          <FlowCanvas
            nodes={displayNodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={(c: Connection) => setEdges((eds) => addEdge(c, eds))}
            onSelectNode={setSelectedId}
          />
        </div>

        <Inspector
          flowName={flowName}
          onChangeName={setFlowName}
          selectedNode={selectedNode}
          onChangeText={handleChangeText}
          onChangeLabels={handleChangeLabels}
          onSetStart={setStartNodeId}
          onDeleteNode={handleDeleteNode}
          onAddNode={handleAddNode}
          onAddClassifyNode={handleAddClassifyNode}
          onAddAnswerNode={handleAddAnswerNode}
          onAddEscalateNode={handleAddEscalateNode}
          onSave={handleSave}
          saving={saving}
          saveErrors={saveErrors}
          saved={saved}
        />

        <FaqPanel open={faqOpen} onClose={() => setFaqOpen(false)} />

        <ChatDrawer
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          onActiveNode={setActiveNodeId}
        />
      </div>
    </div>
  );
}
