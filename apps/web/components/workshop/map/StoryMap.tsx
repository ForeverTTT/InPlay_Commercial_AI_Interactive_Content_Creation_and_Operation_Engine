"use client";
// 故事地图（编辑视图，界面设计 6.3、工程架构设计 11.6）
// - 拖动移动节点；双击空白处或右键新建节点；从右侧连接点拖到另一个节点新增选项；Delete 删除；Ctrl+Z / Ctrl+Shift+Z
// - 小地图放在校验条上方，不被遮住
// - 生成期间只读：可以缩放、平移、点开查看；节点平滑地自动重新布局
import "@xyflow/react/dist/base.css";
import {
  applyNodeChanges, MiniMap, ReactFlow, useReactFlow, type Edge, type Node, type NodeChange, type OnConnect,
} from "@xyflow/react";
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ACT_NAMES } from "@/lib/format";
import { layout, NODE_H, NODE_W } from "@/lib/graph/layout";
import { useStudio } from "@/lib/store/studio";
import type { GraphNode } from "@/lib/types";
import { FlowEdge, MarkerDefs, type FlowEdgeData } from "./FlowEdge";
import { StoryNode, type StoryNodeData } from "./StoryNode";

const nodeTypes = { story: StoryNode };
const edgeTypes = { flow: FlowEdge };

/** 校验条"定位"、URL focus 用：把地图移到对应位置并选中 */
export const mapBus = typeof window !== "undefined" ? new EventTarget() : (null as unknown as EventTarget);
export function focusOn(kind: "node" | "edge", id: string) {
  mapBus?.dispatchEvent(new CustomEvent("focus", { detail: { kind, id } }));
}

/** 每个节点的标签"第一幕 · 03"：按幕分组，组内按 key 排序 */
export function nodeTags(nodes: GraphNode[]): Record<string, string> {
  const by: Record<string, GraphNode[]> = {};
  for (const n of nodes) (by[n.act_ref ?? "act?"] ??= []).push(n);
  const out: Record<string, string> = {};
  for (const [act, list] of Object.entries(by)) {
    list.sort((a, b) => (a.key ?? "").localeCompare(b.key ?? "", undefined, { numeric: true }));
    list.forEach((n, i) => { out[n.id] = `${ACT_NAMES[act] ?? "番外"} · ${String(i + 1).padStart(2, "0")}`; });
  }
  return out;
}

type Menu = { x: number; y: number; kind: "pane" | "node" | "edge"; id?: string; flow?: { x: number; y: number } } | null;

export function StoryMap({ readOnly, visual, onPreview }: { readOnly: boolean; visual: boolean; onPreview: (nodeId: string) => void }) {
  const s = useStudio();
  const rf = useReactFlow();
  const wrap = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [hoverEdge, setHoverEdge] = useState<string | null>(null);
  const nodesArr = useMemo(() => Object.values(s.nodes), [s.nodes]);
  const edgesArr = useMemo(() => Object.values(s.edges), [s.edges]);

  // —— 校验（前端规则实时算）——
  const report = useMemo(() => s.report(readOnly ? "full" : "confirm"), [s.nodes, s.edges, s.characters, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  const issueMap = useMemo(() => {
    const m: Record<string, { n: number; error: boolean }> = {};
    for (const i of report.issues) {
      if (!i.target) continue;
      const cur = (m[i.target] ??= { n: 0, error: false });
      cur.n += 1;
      if (i.severity === "error") cur.error = true;
    }
    return m;
  }, [report]);

  // —— 布局 ——
  const target = useMemo(() => layout(nodesArr, edgesArr), [nodesArr, edgesArr]);
  const [pos, setPos] = useState<Record<string, { x: number; y: number }>>({});
  const posRef = useRef(pos);
  posRef.current = pos;
  useEffect(() => {
    const from = posRef.current;
    const animate = readOnly && Object.keys(from).length > 0 && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!animate) return setPos(target);
    const t0 = performance.now();
    let raf = 0;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const k = ease(Math.min(1, (now - t0) / 480));
      const next: Record<string, { x: number; y: number }> = {};
      for (const [id, p] of Object.entries(target)) {
        const f = from[id] ?? p;
        next[id] = { x: f.x + (p.x - f.x) * k, y: f.y + (p.y - f.y) * k };
      }
      setPos(next);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, readOnly]);

  // 生成结束后：把自动布局算出的位置存下来（刷新后不变）
  useEffect(() => {
    if (readOnly) return;
    const missing = nodesArr.filter((n) => !n.pos);
    if (!missing.length) return;
    s.moveNodes(Object.fromEntries(missing.map((n) => [n.id, target[n.id]])), false);
  }, [readOnly, nodesArr.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // 生成中：地图随节点增加平滑地适配视野
  const count = nodesArr.length;
  const fitted = useRef(false);
  useEffect(() => {
    if (!count) return;
    if (!fitted.current && !readOnly) { fitted.current = true; return; } // 打开时已有节点：交给 React Flow 的 fitView
    if (!fitted.current || readOnly) {
      const t = setTimeout(() => rf.fitView({ padding: 0.18, duration: fitted.current ? 480 : 0, maxZoom: 1.1 }), fitted.current ? 520 : 60);
      fitted.current = true;
      return () => clearTimeout(t);
    }
  }, [count, readOnly, rf]);

  // 新出现的节点：依次浮现（间隔 80ms），先让光沿新边走到终点
  const delays = useRef<Record<string, number>>({});
  const now = Date.now();
  const fresh = nodesArr.filter((n) => (s.appeared[n.id] ?? 0) > now - 2500).sort((a, b) => s.appeared[a.id] - s.appeared[b.id]);
  fresh.forEach((n, i) => { delays.current[n.id] ??= 450 + (i % 12) * 80; });

  const tags = useMemo(() => nodeTags(nodesArr), [nodesArr]);
  const sel = s.selection;
  const fillBusy = useMemo(() => new Set(Object.values(s.activeJobs).filter((j) => j.system === "fill_node").map((j) => j.target_id)), [s.activeJobs]);

  const [rfNodes, setRfNodes] = useState<Node<StoryNodeData>[]>([]);
  useEffect(() => {
    // 保留 React Flow 量好的尺寸，否则重建节点对象时边会短暂消失
    setRfNodes((prev) => {
      const measured = Object.fromEntries(prev.map((p) => [p.id, p.measured]));
      return nodesArr.map((n) => ({
      id: n.id,
      measured: measured[n.id] ?? { width: NODE_W, height: NODE_H },
      type: "story",
      position: pos[n.id] ?? target[n.id] ?? { x: 0, y: 0 },
      selected: sel?.kind === "node" && sel.id === n.id,
      draggable: !readOnly,
      connectable: !readOnly,
      width: NODE_W,
      height: NODE_H,
      data: {
        node: n,
        tag: tags[n.id] ?? "",
        avatars: (n.character_ids ?? []).map((cid) => s.characters[cid]).filter(Boolean).map((c) => ({ id: c.id!, name: c.name, url: c.avatar_url })),
        issues: issueMap[n.id]?.n ?? 0,
        error: !!issueMap[n.id]?.error,
        visual,
        palette: s.brief?.art_style?.palette,
        delay: delays.current[n.id] ?? 0,
        busy: fillBusy.has(n.id) || n.content_status === "writing",
        dim: false,
      },
    }));
    });
  }, [nodesArr, pos, sel, readOnly, tags, issueMap, visual, s.characters, fillBusy]); // eslint-disable-line react-hooks/exhaustive-deps

  const hotNode = sel?.kind === "node" ? sel.id : null;
  const rfEdges: Edge<FlowEdgeData>[] = useMemo(() => edgesArr.map((e) => ({
    id: e.id,
    source: e.from_node,
    target: e.to_node,
    type: "flow",
    selected: sel?.kind === "edge" && sel.id === e.id,
    data: {
      label: e.label,
      hot: !!hotNode && (e.from_node === hotNode || e.to_node === hotNode),
      hover: hoverEdge === e.id,
      fresh: (s.appeared[e.to_node] ?? 0) > now - 1500,
      error: !!issueMap[e.id]?.error,
    },
  })), [edgesArr, sel, hotNode, hoverEdge, issueMap]); // eslint-disable-line react-hooks/exhaustive-deps

  // —— 交互 ——
  const onNodesChange = useCallback((changes: NodeChange<Node<StoryNodeData>>[]) => {
    const moves = changes.filter((c) => c.type === "position" || c.type === "dimensions");
    if (moves.length) setRfNodes((ns) => applyNodeChanges(moves, ns));
  }, []);

  const onNodeDragStop = useCallback((_: unknown, __: Node, dragged: Node[]) => {
    if (readOnly) return;
    const p = Object.fromEntries(dragged.map((n) => [n.id, { x: Math.round(n.position.x), y: Math.round(n.position.y) }]));
    setPos((cur) => ({ ...cur, ...p }));
    s.moveNodes(p);
  }, [readOnly, s]);

  const onConnect: OnConnect = useCallback((c) => {
    if (readOnly || !c.source || !c.target) return;
    if (c.source === c.target) return s.say("选项不能指回自己", "warn");
    void s.addEdge(c.source, c.target, "新的选择").then((e) => e && s.select({ kind: "node", id: c.source! }));
  }, [readOnly, s]);

  const addAt = useCallback(async (clientX: number, clientY: number) => {
    if (readOnly) return;
    const p = rf.screenToFlowPosition({ x: clientX, y: clientY });
    const n = await s.addNode("新的场景", { x: Math.round(p.x - NODE_W / 2), y: Math.round(p.y - NODE_H / 2) });
    if (n) s.select({ kind: "node", id: n.id });
  }, [readOnly, rf, s]);

  // 键盘：Delete 删除、Ctrl+Z 撤销、Ctrl+Shift+Z 重做（输入框里不拦截）
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true], [role=dialog]")) return;
      const st = useStudio.getState();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (readOnly) return;
        void (e.shiftKey ? st.redo() : st.undo());
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        if (!readOnly) void st.redo();
      } else if (e.key === "Delete" && st.selection && !readOnly) { // 只认 Delete（界面设计 6.3），Backspace 容易误删
        if (st.selection.kind === "node") void st.deleteNode(st.selection.id);
        if (st.selection.kind === "edge") void st.deleteEdge(st.selection.id);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [readOnly]);

  // 定位
  useEffect(() => {
    const on = (ev: Event) => {
      const { kind, id } = (ev as CustomEvent).detail as { kind: "node" | "edge"; id: string };
      const st = useStudio.getState();
      let nodeId = id;
      if (kind === "edge") {
        const e = st.edges[id];
        if (!e) return;
        nodeId = e.from_node;
      }
      const p = posRef.current[nodeId];
      if (!p) return;
      st.select({ kind, id });
      rf.setCenter(p.x + NODE_W / 2 + (kind === "edge" ? 120 : 0), p.y + NODE_H / 2, { zoom: 1.05, duration: 480 });
    };
    mapBus.addEventListener("focus", on);
    return () => mapBus.removeEventListener("focus", on);
  }, [rf]);

  return (
    <div ref={wrap} className={clsx("absolute inset-0 contour")}
      onDoubleClick={(e) => { if ((e.target as HTMLElement).classList.contains("react-flow__pane")) void addAt(e.clientX, e.clientY); }}>
      <MarkerDefs />
      <ReactFlow
        nodes={rfNodes}
        edges={rfEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeDragStop={onNodeDragStop}
        onConnect={onConnect}
        onNodeClick={(_, n) => { setMenu(null); s.select({ kind: "node", id: n.id }); }}
        onEdgeClick={(_, e) => { setMenu(null); s.select({ kind: "edge", id: e.id }); }}
        onPaneClick={() => { setMenu(null); s.select(null); }}
        onEdgeMouseEnter={(_, e) => setHoverEdge(e.id)}
        onEdgeMouseLeave={() => setHoverEdge(null)}
        onPaneContextMenu={(e) => { e.preventDefault(); if (!readOnly) setMenu({ x: e.clientX, y: e.clientY, kind: "pane" }); }}
        onNodeContextMenu={(e, n) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, kind: "node", id: n.id }); }}
        onEdgeContextMenu={(e, ed) => { e.preventDefault(); if (!readOnly) setMenu({ x: e.clientX, y: e.clientY, kind: "edge", id: ed.id }); }}
        nodesDraggable={!readOnly}
        nodesConnectable={!readOnly}
        elementsSelectable
        deleteKeyCode={null}
        zoomOnDoubleClick={false}
        panActivationKeyCode="Space"
        minZoom={0.25}
        maxZoom={2}
        fitView
        fitViewOptions={{ padding: 0.18, maxZoom: 1.1 }}
        proOptions={{ hideAttribution: true }}
        connectionLineStyle={{ stroke: "var(--teal)", strokeWidth: 1, strokeDasharray: "4 4" }}
      >
        <MiniMap pannable zoomable position="bottom-right" nodeStrokeWidth={0}
          nodeClassName={(n) => {
            const d = n.data as StoryNodeData;
            return clsx(d.error ? "mm-ember" : d.node.is_start || n.selected ? "mm-gold" : "mm-teal");
          }}
          maskColor="rgba(5,6,7,0.6)" style={{ width: 200, height: 130, marginBottom: 64 }} />
      </ReactFlow>
      <div className="pointer-events-none absolute inset-0 vignette" />
      {menu && (
        <div className="fixed z-[60] min-w-[160px] border border-line bg-bg1 py-1 text-sm fade-in" style={{ left: menu.x, top: menu.y }}
          onMouseLeave={() => setMenu(null)}>
          {menu.kind === "pane" && (
            <button className="block w-full px-4 py-2 text-left text-t2 hover:bg-bg2 hover:text-t1" onClick={() => { void addAt(menu.x, menu.y); setMenu(null); }}>新建节点</button>
          )}
          {menu.kind === "node" && (
            <>
              <button className="block w-full px-4 py-2 text-left text-t2 hover:bg-bg2 hover:text-t1" onClick={() => { onPreview(menu.id!); setMenu(null); }}>从这里试玩</button>
              {!readOnly && <button className="block w-full px-4 py-2 text-left text-t2 hover:bg-bg2 hover:text-ember" onClick={() => { void s.deleteNode(menu.id!); setMenu(null); }}>删除节点</button>}
            </>
          )}
          {menu.kind === "edge" && (
            <button className="block w-full px-4 py-2 text-left text-t2 hover:bg-bg2 hover:text-ember" onClick={() => { void s.deleteEdge(menu.id!); setMenu(null); }}>删除选项</button>
          )}
        </div>
      )}
    </div>
  );
}
