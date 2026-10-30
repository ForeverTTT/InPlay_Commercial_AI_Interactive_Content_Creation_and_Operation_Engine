"use client";
// 数据视图（界面设计 6.6）：显示所选发布版本的快照（用快照里的坐标排版），不是当前草稿；每 3 秒轮询，页面不可见时暂停
import "@xyflow/react/dist/base.css";
import { MiniMap, ReactFlow, useReactFlow, type Edge, type Node } from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { EmptyState, Skeleton } from "@/components/ui/Decor";
import { NODE_H, NODE_W } from "@/lib/graph/layout";
import type { MapData } from "@/lib/types";
import { DataEdge, DataNode, MapLegend, type DataEdgeData, type DataNodeData } from "./DataLayer";
import { MarkerDefs } from "./FlowEdge";
import { mapBus, nodeTags } from "./StoryMap";

const nodeTypes = { data: DataNode };
const edgeTypes = { data: DataEdge };

export function DataMap({ data, selection, onSelect }:
  { data: MapData | undefined; selection: { kind: "node" | "edge"; id: string } | null; onSelect: (s: { kind: "node" | "edge"; id: string } | null) => void }) {
  const rf = useReactFlow();
  const [showPaths, setShowPaths] = useState(true);
  const g = data?.graph;

  const { nodes, edges } = useMemo(() => {
    if (!g) return { nodes: [] as Node<DataNodeData>[], edges: [] as Edge<DataEdgeData>[] };
    const tags = nodeTags(g.nodes.map((n: any) => ({ ...n, key: String(Math.round((n.pos?.x ?? 0) + 100000)).padStart(7, "0") })) as any);
    const completed = data?.completed ?? Object.values(data?.nodes ?? {}).filter((x) => x.is_ending).reduce((a, x) => a + x.reaches, 0);
    const maxPlayers = Math.max(0, ...Object.values(data?.edges ?? {}).map((e) => e.players));
    const pathOf: Record<string, number[]> = {};
    (data?.top_paths ?? []).slice(0, 3).forEach((p, k) => {
      for (let i = 0; i + 1 < p.path.length; i++) {
        const e = g.edges.find((x: any) => x.from === p.path[i] && x.to === p.path[i + 1]);
        if (e) (pathOf[e.id] ??= []).push(k);
      }
    });
    const hiNode = selection?.kind === "node" ? selection.id : null;
    const nodes: Node<DataNodeData>[] = g.nodes.map((n: any) => {
      const st = data?.nodes[n.id];
      return {
        id: n.id, type: "data", position: n.pos ?? { x: 0, y: 0 }, width: NODE_W, height: NODE_H, draggable: false,
        selected: selection?.kind === "node" && selection.id === n.id,
        data: {
          title: n.title, tag: tags[n.id] ?? "", isStart: n.id === g.start_node, isEnding: !!n.is_ending, endingType: n.ending_type,
          stat: st, endingShare: st?.ending_share ?? (n.is_ending && completed ? (st?.reaches ?? 0) / completed : null), highlight: false,
        },
      };
    });
    const edges: Edge<DataEdgeData>[] = g.edges.map((e: any) => ({
      id: e.id, source: e.from, target: e.to, type: "data",
      selected: selection?.kind === "edge" && selection.id === e.id,
      data: { label: e.label, stat: data?.edges[e.id], maxPlayers, topPaths: pathOf[e.id] ?? [], showPaths,
        highlight: !!hiNode && (e.from === hiNode || e.to === hiNode) },
    }));
    return { nodes, edges };
  }, [g, data, selection, showPaths]);


  // 来自 URL focus 或数据看板"在地图上查看"
  useEffect(() => {
    const on = (ev: Event) => {
      const { kind, id } = (ev as CustomEvent).detail as { kind: "node" | "edge"; id: string };
      const nid = kind === "edge" ? g?.edges.find((e: any) => e.id === id)?.from : id;
      const n = g?.nodes.find((x: any) => x.id === nid);
      if (!n) return;
      onSelect({ kind, id });
      rf.setCenter(n.pos.x + NODE_W / 2, n.pos.y + NODE_H / 2, { zoom: 1.05, duration: 480 });
    };
    mapBus.addEventListener("focus", on);
    return () => mapBus.removeEventListener("focus", on);
  }, [g, rf, onSelect]);

  if (data && !g) return <div className="absolute inset-0 contour"><EmptyState title="这个故事还没有发布版本" className="h-full" /></div>;
  // 数据到了再挂载画布：React Flow 的 fitView 在第一次量好节点尺寸后自动适配视野；换版本时重新挂载
  if (!g) return <div className="absolute inset-0 contour"><Skeleton className="absolute inset-0 opacity-40" /></div>;

  return (
    <div className="absolute inset-0 contour">
      <MarkerDefs />
      <ReactFlow key={data?.version_id ?? "none"} nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes}
        fitView fitViewOptions={{ padding: 0.16, maxZoom: 1.1 }}
        nodesDraggable={false} nodesConnectable={false} deleteKeyCode={null} zoomOnDoubleClick={false} panActivationKeyCode="Space"
        onNodeClick={(_, n) => onSelect({ kind: "node", id: n.id })}
        onEdgeClick={(_, e) => onSelect({ kind: "edge", id: e.id })}
        onPaneClick={() => onSelect(null)}
        minZoom={0.25} maxZoom={2} proOptions={{ hideAttribution: true }}>
        <MiniMap pannable zoomable position="bottom-right" nodeStrokeWidth={0} nodeClassName={(n) => (n.selected ? "mm-gold" : "mm-teal")}
          maskColor="rgba(5,6,7,0.6)" style={{ width: 200, height: 130 }} />
      </ReactFlow>
      {/* 画布整体变暗 20% */}
      <div className="pointer-events-none absolute inset-0 bg-[rgba(5,6,7,0.2)]" />
      <div className="pointer-events-none absolute inset-0 vignette" />
      <MapLegend showPaths={showPaths} onToggle={() => setShowPaths((v) => !v)} plays={data?.plays ?? 0} />
    </div>
  );
}
