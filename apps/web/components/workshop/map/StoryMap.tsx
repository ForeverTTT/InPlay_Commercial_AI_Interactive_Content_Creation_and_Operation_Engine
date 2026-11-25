"use client";
// 故事地图（编辑视图，界面设计 6.3、工程架构设计 11.6）
// - 拖动移动节点；双击空白处或右键新建节点；从右侧连接点拖到另一个节点新增选项；Delete 删除；Ctrl+Z / Ctrl+Shift+Z
// - 小地图放在校验条上方，不被遮住
// - 生成期间只读：可以缩放、平移、点开查看；节点平滑地自动重新布局
import "@xyflow/react/dist/base.css";
import {
  applyNodeChanges, MiniMap, ReactFlow, useReactFlow, useViewport, type Edge, type Node, type NodeChange, type OnConnect,
} from "@xyflow/react";
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ACT_NAMES, roman } from "@/lib/format";
import { layout, layoutByAct, NODE_H, NODE_W } from "@/lib/graph/layout";
import { useStudio } from "@/lib/store/studio";
import type { GraphNode } from "@/lib/types";
import { FlowEdge, MarkerDefs, type FlowEdgeData } from "./FlowEdge";
import { ActBand, StoryNode, type StoryNodeData } from "./StoryNode";

const nodeTypes = { story: StoryNode, band: ActBand };
const edgeTypes = { flow: FlowEdge };

/** 校验条"定位"、URL focus 用：把地图移到对应位置并选中 */
export const mapBus = typeof window !== "undefined" ? new EventTarget() : (null as unknown as EventTarget);
export function focusOn(kind: "node" | "edge", id: string) {
  mapBus?.dispatchEvent(new CustomEvent("focus", { detail: { kind, id } }));
}

const ACT_ORDER = ["act1", "act2", "act3", "act4", "act?", "finale"];
/** 节点所在的栏：结局统一归到 FINALE，其余按幕 */
export const actKey = (n: Pick<GraphNode, "act_ref" | "is_ending">) => (n.is_ending ? "finale" : n.act_ref && ACT_NAMES[n.act_ref] ? n.act_ref : "act?");
const actEn = (k: string) => (k === "finale" ? "FINALE" : k === "act?" ? "INTERLUDE" : `ACT ${roman(Number(k.replace("act", "")))}`);
const actZh = (k: string) => (k === "finale" ? "终幕" : ACT_NAMES[k] ?? "番外");

/** 每个节点的标签"SC.03 · ACT II"：按幕、再按 key 统一编场次号；结局标 FINALE */
export function nodeTags(nodes: GraphNode[]): Record<string, string> {
  const sorted = [...nodes].sort((a, b) => {
    const d = ACT_ORDER.indexOf(actKey(a)) - ACT_ORDER.indexOf(actKey(b));
    return d || (a.key ?? "").localeCompare(b.key ?? "", undefined, { numeric: true });
  });
  const out: Record<string, string> = {};
  sorted.forEach((n, i) => { out[n.id] = `SC.${String(i + 1).padStart(2, "0")} · ${actEn(actKey(n))}`; });
  return out;
}

/** 幕的背景竖条：每栏从最左的节点到最右的节点；相邻两栏重叠时在中间截断 */
function actBands(nodes: GraphNode[], pos: Record<string, { x: number; y: number }>): Node[] {
  const groups = new Map<string, { min: number; max: number }>();
  let top = Infinity, bottom = -Infinity;
  for (const n of nodes) {
    const p = pos[n.id];
    if (!p) continue;
    const k = actKey(n);
    const g = groups.get(k) ?? { min: Infinity, max: -Infinity };
    g.min = Math.min(g.min, p.x);
    g.max = Math.max(g.max, p.x + NODE_W);
    groups.set(k, g);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y + NODE_H);
  }
  if (groups.size < 2) return [];
  const list = [...groups.entries()].sort((a, b) => a[1].min - b[1].min);
  return list.map(([k, g], i) => {
    const left = g.min - 50;
    const nextLeft = list[i + 1] ? list[i + 1][1].min - 50 : Infinity;
    const right = Math.min(g.max + 50, nextLeft - 4);
    return {
      id: `band-${k}`, type: "band", position: { x: left, y: top - 110 }, draggable: false, selectable: false, connectable: false, focusable: false,
      zIndex: -1, data: { en: actEn(k), zh: actZh(k), w: Math.max(NODE_W, right - left), h: bottom - top + 220, alt: i % 2 === 1 },
    } as Node;
  });
}

/** 左下角工具条（界面设计 6.3）：缩小 / 比例 / 放大、适应画面、按幕整理、跳到场景（Ctrl K） */
function MapToolbar({ readOnly, onTidy, nodes, onJump }: { readOnly: boolean; onTidy: () => void; nodes: GraphNode[]; onJump: (id: string) => void }) {
  const rf = useReactFlow();
  const { zoom } = useViewport();
  const [jump, setJump] = useState(false);
  const [q, setQ] = useState("");
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setJump((v) => !v); setQ(""); }
      if (e.key === "Escape") setJump(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, []);
  const hits = nodes.filter((n) => !q.trim() || n.title.includes(q.trim())).slice(0, 8);
  const btn = "h-[42px] border-l border-line px-3.5 text-xs text-t2 transition-colors hover:text-t1 disabled:text-t4";
  return (
    <div className="absolute bottom-[68px] left-6 z-10">
      {jump && (
        <div className="glass mb-2 w-[300px] p-2 fade-in" style={{ animationDuration: "160ms" }}>
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="输入场景名"
            onKeyDown={(e) => { if (e.key === "Enter" && hits[0]) { onJump(hits[0].id); setJump(false); } }}
            className="underline-input h-9 px-1 text-sm" aria-label="跳到场景" />
          <ul className="m-0 mt-1 max-h-[240px] list-none overflow-y-auto p-0">
            {hits.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => { onJump(n.id); setJump(false); }} className="block w-full truncate px-2 py-1.5 text-left font-serif text-sm text-t2 hover:text-goldtext" style={{ fontWeight: 600 }}>{n.title}</button>
              </li>
            ))}
            {!hits.length && <li className="px-2 py-2 text-xs text-t3">没有找到</li>}
          </ul>
        </div>
      )}
      <div role="toolbar" aria-label="地图工具" className="glass flex items-stretch overflow-hidden !rounded-[14px]">
        <button type="button" aria-label="缩小" onClick={() => rf.zoomOut({ duration: 240 })} className="h-[42px] w-[42px] text-t2 hover:text-t1">−</button>
        <span className="flex w-[54px] items-center justify-center border-x border-line font-mono text-[11px] text-t3">{Math.round(zoom * 100)}%</span>
        <button type="button" aria-label="放大" onClick={() => rf.zoomIn({ duration: 240 })} className="h-[42px] w-[42px] text-t2 hover:text-t1">+</button>
        <button type="button" onClick={() => rf.fitView({ padding: 0.18, duration: 480, maxZoom: 1.1 })} className={btn}>适应画面</button>
        <button type="button" onClick={onTidy} disabled={readOnly} title={readOnly ? "生成完成后才能整理" : "每一幕排成一段，结局放在最后"} className={btn}>按幕整理</button>
        <button type="button" onClick={() => { setJump((v) => !v); setQ(""); }} className={btn}>
          跳到场景 <span className="font-mono text-[10px] text-t3">CTRL K</span>
        </button>
      </div>
    </div>
  );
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
    // 故事线还在生成（readOnly）：地图是一幕一幕长出来的，"缺选项"这类问题只是还没建到，不标红
    if (readOnly) return m;
    for (const i of report.issues) {
      if (!i.target) continue;
      const cur = (m[i.target] ??= { n: 0, error: false });
      cur.n += 1;
      if (i.severity === "error") cur.error = true;
    }
    return m;
  }, [report, readOnly]);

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

  const speakers = useMemo(() => Object.fromEntries(Object.values(s.characters).map((c) => [c.id!, { name: c.name, url: c.avatar_url }])), [s.characters]);
  const choicesOf = useCallback((id: string) => edgesArr.filter((e) => e.from_node === id)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((e) => ({ id: e.id, label: e.label, to: s.nodes[e.to_node]?.title ?? "" })), [edgesArr, s.nodes]);

  const [rfNodes, setRfNodes] = useState<Node[]>([]);
  useEffect(() => {
    // 保留 React Flow 量好的尺寸，否则重建节点对象时边会短暂消失
    setRfNodes((prev) => {
      const measured = Object.fromEntries(prev.map((p) => [p.id, p.measured]));
      const cur = Object.fromEntries(nodesArr.map((n) => [n.id, pos[n.id] ?? target[n.id] ?? { x: 0, y: 0 }]));
      return [...actBands(nodesArr, cur), ...nodesArr.map((n) => ({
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
        choices: sel?.kind === "node" && sel.id === n.id ? choicesOf(n.id) : undefined,
        speakers,
      },
    }))];
    });
  }, [nodesArr, pos, sel, readOnly, tags, issueMap, visual, s.characters, fillBusy, choicesOf, speakers]); // eslint-disable-line react-hooks/exhaustive-deps

  // 按幕整理：每一幕排成一段、结局放在最后，并保存位置
  const tidy = useCallback(() => {
    if (readOnly) return;
    const p = layoutByAct(nodesArr.map((n) => ({ id: n.id })), edgesArr, (id) => actKey(s.nodes[id]), ACT_ORDER);
    setPos(p);
    s.moveNodes(p);
    setTimeout(() => rf.fitView({ padding: 0.18, duration: 480, maxZoom: 1.1 }), 60);
  }, [readOnly, nodesArr, edgesArr, s, rf]);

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
  const onNodesChange = useCallback((changes: NodeChange<Node>[]) => {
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
        onNodeClick={(_, n) => { if (n.type === "band") return; setMenu(null); s.select({ kind: "node", id: n.id }); }}
        onEdgeClick={(_, e) => { setMenu(null); s.select({ kind: "edge", id: e.id }); }}
        onPaneClick={() => { setMenu(null); s.select(null); }}
        onEdgeMouseEnter={(_, e) => setHoverEdge(e.id)}
        onEdgeMouseLeave={() => setHoverEdge(null)}
        onPaneContextMenu={(e) => { e.preventDefault(); if (!readOnly) setMenu({ x: e.clientX, y: e.clientY, kind: "pane" }); }}
        onNodeContextMenu={(e, n) => { e.preventDefault(); if (n.type !== "band") setMenu({ x: e.clientX, y: e.clientY, kind: "node", id: n.id }); }}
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
            if (n.type === "band") return "mm-band";
            const d = n.data as StoryNodeData;
            return clsx(d.error ? "mm-ember" : d.node.is_start || n.selected ? "mm-gold" : d.node.is_ending ? "mm-good" : "mm-teal");
          }}
          style={{ width: 200, height: 120, marginBottom: 68 }} />
      </ReactFlow>
      <div className="pointer-events-none absolute inset-0 vignette" />
      <MapToolbar readOnly={readOnly} onTidy={tidy} nodes={nodesArr} onJump={(id) => focusOn("node", id)} />
      {menu && (
        <div className="fixed z-[60] min-w-[160px] rounded-[14px] border border-[var(--glass-line)] bg-[var(--glass-solid)] shadow-[0_10px_30px_var(--shadow)] py-1 text-sm fade-in" style={{ left: menu.x, top: menu.y }}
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
