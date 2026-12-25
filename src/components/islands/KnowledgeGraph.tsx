import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ZoomIn, ZoomOut, RotateCcw, X, Search } from 'lucide-react';
import type { GraphData, GraphNode } from '../../lib/types';
import { cacheGraph, getCachedGraph } from '../../lib/idb';

interface SimNode extends GraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
}

interface SimEdge {
  source: SimNode;
  target: SimNode;
}

export function KnowledgeGraph() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [graph, setGraph] = useState<GraphData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const simNodesRef = useRef<SimNode[]>([]);
  const simEdgesRef = useRef<SimEdge[]>([]);
  const hoveredIdRef = useRef<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  const highlightSetRef = useRef<Set<string> | null>(null);

  // Camera transform
  const camRef = useRef({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<
    | { type: 'node'; node: SimNode; moved: boolean; startX: number; startY: number }
    | { type: 'pan'; startX: number; startY: number; origX: number; origY: number }
    | null
  >(null);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/graph');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: GraphData = await res.json();
      setGraph(data);
      cacheGraph(data).catch(() => {});
    } catch (err) {
      const cached = await getCachedGraph();
      if (cached) {
        setGraph(cached);
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load knowledge graph.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGraph();
  }, [loadGraph]);

  useEffect(() => {
    selectedIdRef.current = selectedNode?.id ?? null;
  }, [selectedNode]);

  useEffect(() => {
    if (!graph) {
      highlightSetRef.current = null;
      return;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      highlightSetRef.current = null;
      return;
    }
    const matches = new Set(
      graph.nodes
        .filter(
          (n) =>
            n.title.toLowerCase().includes(q) ||
            n.deckTitle.toLowerCase().includes(q) ||
            n.tags.some((t) => t.toLowerCase().includes(q))
        )
        .map((n) => n.id)
    );
    highlightSetRef.current = matches;
  }, [graph, searchQuery]);

  // Close drawer on Escape
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedNode(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const resetView = useCallback(() => {
    camRef.current = { x: 0, y: 0, zoom: 1 };
  }, []);

  const adjustZoom = useCallback((factor: number) => {
    camRef.current.zoom = Math.max(0.45, Math.min(2.6, camRef.current.zoom * factor));
  }, []);

  useEffect(() => {
    if (!graph || !canvasRef.current || !containerRef.current) return;

    const canvas = canvasRef.current;
    const container = containerRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = container.clientWidth || 800;
    let height = container.clientHeight || 600;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = container.clientWidth || 800;
      height = container.clientHeight || 600;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Seed positions evenly on a golden spiral for fast, clean settling.
    const count = graph.nodes.length;
    const simNodes: SimNode[] = graph.nodes.map((node, i) => {
      const angle = i * 2.39996;
      const dist = 70 + Math.sqrt(i + 1) * 58;
      return {
        ...node,
        x: Math.cos(angle) * dist,
        y: Math.sin(angle) * dist,
        vx: 0,
        vy: 0,
        radius: 10 + Math.min(14, node.cardCount * 2.2 + node.linkDegree * 1.1),
      };
    });

    const nodeById = new Map<string, SimNode>();
    for (const n of simNodes) nodeById.set(n.id, n);

    const simEdges: SimEdge[] = [];
    for (const edge of graph.edges) {
      const s = nodeById.get(edge.source);
      const t = nodeById.get(edge.target);
      if (s && t) simEdges.push({ source: s, target: t });
    }

    simNodesRef.current = simNodes;
    simEdgesRef.current = simEdges;

    const adjacency = new Map<string, Set<string>>();
    for (const n of simNodes) adjacency.set(n.id, new Set([n.id]));
    for (const e of simEdges) {
      adjacency.get(e.source.id)?.add(e.target.id);
      adjacency.get(e.target.id)?.add(e.source.id);
    }

    const toWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const cam = camRef.current;
      return {
        x: (sx - width / 2 - cam.x) / cam.zoom,
        y: (sy - height / 2 - cam.y) / cam.zoom,
      };
    };

    const pickNode = (wx: number, wy: number): SimNode | null => {
      for (let i = simNodes.length - 1; i >= 0; i--) {
        const n = simNodes[i];
        const dx = wx - n.x;
        const dy = wy - n.y;
        const hitRadius = n.radius + 8;
        if (dx * dx + dy * dy <= hitRadius * hitRadius) return n;
      }
      return null;
    };

    const stepPhysics = () => {
      const repulsion = 4200;
      const springLen = Math.min(180, Math.max(115, 210 - count * 2));
      const springK = 0.022;
      const gravity = 0.012;

      for (let i = 0; i < simNodes.length; i++) {
        const a = simNodes[i];
        a.vx += -a.x * gravity;
        a.vy += -a.y * gravity;
        for (let j = i + 1; j < simNodes.length; j++) {
          const b = simNodes[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const distSq = dx * dx + dy * dy + 25;
          const force = repulsion / distSq;
          const dist = Math.sqrt(distSq);
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          a.vx -= fx;
          a.vy -= fy;
          b.vx += fx;
          b.vy += fy;
        }
      }

      for (const edge of simEdges) {
        const dx = edge.target.x - edge.source.x;
        const dy = edge.target.y - edge.source.y;
        const dist = Math.sqrt(dx * dx + dy * dy) || 1;
        const diff = (dist - springLen) * springK;
        const fx = (dx / dist) * diff;
        const fy = (dy / dist) * diff;
        edge.source.vx += fx;
        edge.source.vy += fy;
        edge.target.vx -= fx;
        edge.target.vy -= fy;
      }

      const dragNode = dragRef.current?.type === 'node' ? dragRef.current.node : null;
      for (const n of simNodes) {
        if (dragNode && dragNode.id === n.id) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx *= 0.84;
        n.vy *= 0.84;
        n.x += Math.max(-14, Math.min(14, n.vx));
        n.y += Math.max(-14, Math.min(14, n.vy));
      }
    };

    // Pre-settle slightly so initial paint looks composed.
    for (let i = 0; i < (prefersReduced ? 120 : 48); i++) {
      stepPhysics();
    }

    const onPointerDown = (e: PointerEvent) => {
      const world = toWorld(e.clientX, e.clientY);
      const hit = pickNode(world.x, world.y);
      canvas.setPointerCapture(e.pointerId);
      if (hit) {
        dragRef.current = {
          type: 'node',
          node: hit,
          moved: false,
          startX: e.clientX,
          startY: e.clientY,
        };
      } else {
        dragRef.current = {
          type: 'pan',
          startX: e.clientX,
          startY: e.clientY,
          origX: camRef.current.x,
          origY: camRef.current.y,
        };
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (drag) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (drag.type === 'node') {
          if (Math.hypot(dx, dy) > 4) drag.moved = true;
          const world = toWorld(e.clientX, e.clientY);
          drag.node.x = world.x;
          drag.node.y = world.y;
          canvas.style.cursor = 'grabbing';
        } else {
          camRef.current.x = drag.origX + dx;
          camRef.current.y = drag.origY + dy;
          canvas.style.cursor = 'grabbing';
        }
        return;
      }

      const world = toWorld(e.clientX, e.clientY);
      const hit = pickNode(world.x, world.y);
      hoveredIdRef.current = hit ? hit.id : null;
      canvas.style.cursor = hit ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (drag?.type === 'node' && !drag.moved) {
        setSelectedNode(drag.node);
      }
      dragRef.current = null;
      if (canvas.hasPointerCapture(e.pointerId)) {
        canvas.releasePointerCapture(e.pointerId);
      }
      canvas.style.cursor = hoveredIdRef.current ? 'pointer' : 'grab';
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      camRef.current.zoom = Math.max(0.45, Math.min(2.6, camRef.current.zoom * factor));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', resize);

    let rafId = 0;
    let ticks = 0;
    const render = () => {
      if (!prefersReduced && (ticks < 240 || dragRef.current?.type === 'node')) {
        stepPhysics();
        ticks++;
      }

      const cam = camRef.current;
      ctx.clearRect(0, 0, width, height);

      ctx.save();
      ctx.translate(width / 2 + cam.x, height / 2 + cam.y);
      ctx.scale(cam.zoom, cam.zoom);

      const focusId = hoveredIdRef.current ?? selectedIdRef.current;
      const focusNeighbors = focusId ? adjacency.get(focusId) ?? null : null;
      const searchMatches = highlightSetRef.current;

      // Gossamer 1px edges
      for (const edge of simEdges) {
        const connectedToFocus =
          focusId && (edge.source.id === focusId || edge.target.id === focusId);
        const matchesSearch =
          !searchMatches || (searchMatches.has(edge.source.id) && searchMatches.has(edge.target.id));

        ctx.beginPath();
        ctx.moveTo(edge.source.x, edge.source.y);
        ctx.lineTo(edge.target.x, edge.target.y);
        ctx.lineWidth = connectedToFocus ? 1.35 / cam.zoom : 1 / cam.zoom;
        if (focusId) {
          ctx.strokeStyle = connectedToFocus
            ? 'rgba(201, 166, 148, 0.62)'
            : 'rgba(154, 137, 140, 0.08)';
        } else if (searchMatches) {
          ctx.strokeStyle = matchesSearch
            ? 'rgba(201, 166, 148, 0.45)'
            : 'rgba(154, 137, 140, 0.06)';
        } else {
          ctx.strokeStyle = 'rgba(154, 137, 140, 0.24)';
        }
        ctx.stroke();
      }

      // Nodes & labels
      for (const node of simNodes) {
        const isFocused = node.id === focusId;
        const isActive =
          (!focusNeighbors || focusNeighbors.has(node.id)) &&
          (!searchMatches || searchMatches.has(node.id));

        const alpha = isActive ? 1 : 0.22;
        ctx.save();
        ctx.globalAlpha = alpha;

        // Subtle ring color by mastery
        const ringColor = isFocused
          ? '#F2EAE5'
          : node.masteryRatio >= 0.5
            ? '#C9A694'
            : '#991732';

        ctx.beginPath();
        ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#0D0709';
        ctx.fill();
        ctx.lineWidth = isFocused ? 2.2 : 1.4;
        ctx.strokeStyle = ringColor;
        ctx.stroke();

        // Inner due indicator core for notes with cards due
        if (node.dueCount > 0) {
          ctx.beginPath();
          ctx.arc(node.x, node.y, Math.max(2.5, node.radius * 0.28), 0, Math.PI * 2);
          ctx.fillStyle = '#7A1026';
          ctx.fill();
        }

        // Crisp readable label
        ctx.font = `${isFocused ? 600 : 500} 12px "Plus Jakarta Sans", system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = isFocused ? '#F2EAE5' : '#C9BBB8';
        ctx.fillText(node.title, node.x, node.y + node.radius + 7);

        ctx.restore();
      }

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [graph]);

  const stats = useMemo(
    () => ({
      nodes: graph?.nodes.length ?? 0,
      edges: graph?.edges.length ?? 0,
    }),
    [graph]
  );

  return (
    <div
      ref={containerRef}
      className="relative w-full h-[calc(100dvh-62px)] md:h-dvh overflow-hidden bg-[#080506]"
    >
      {/* Top minimal overlay controls */}
      <div className="pointer-events-none absolute top-0 inset-x-0 z-10 p-5 sm:p-7 flex flex-wrap items-start justify-between gap-4">
        <div className="pointer-events-auto">
          <h1 className="font-editorial text-[30px] leading-none text-[#F2EAE5]">
            Knowledge <em className="italic text-[#C9A694]">graph</em>
          </h1>
          <p className="mt-1.5 tabular text-[12px] text-[#88767A]">
            {stats.nodes} notes · {stats.edges} links
          </p>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#88767A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <label htmlFor="graph-search" className="sr-only">
              Highlight notes in graph
            </label>
            <input
              id="graph-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find concept..."
              className="w-[170px] sm:w-[210px] pl-9 pr-3 py-2 min-h-[40px] rounded-[4px] bg-[#10090B]/90 border border-[#241216] text-[12.5px] text-[#F2EAE5] placeholder:text-[#88767A] focus:border-[#C9A694] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => adjustZoom(1.2)}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-[4px] bg-[#10090B]/90 border border-[#241216] text-[#9A898C] hover:text-[#F2EAE5]"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => adjustZoom(0.82)}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-[4px] bg-[#10090B]/90 border border-[#241216] text-[#9A898C] hover:text-[#F2EAE5]"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-[4px] bg-[#10090B]/90 border border-[#241216] text-[#9A898C] hover:text-[#F2EAE5]"
            aria-label="Reset camera"
          >
            <RotateCcw className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="pointer-events-none hidden sm:flex absolute bottom-6 left-7 z-10 items-center gap-5 text-[11.5px] text-[#88767A]">
        <span className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full border border-[#C9A694]" />
          Mastered
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full border border-[#991732]" />
          Learning
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#7A1026]" />
          Due card linked
        </span>
      </div>

      {loading ? (
        <div className="w-full h-full flex items-center justify-center text-[14px] text-[#88767A]">
          Building force-directed graph...
        </div>
      ) : error ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="text-[14px] text-[#DC5367]">{error}</p>
          <button
            type="button"
            onClick={loadGraph}
            className="btn-oxblood px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px]"
          >
            Retry
          </button>
        </div>
      ) : stats.nodes === 0 ? (
        <div className="w-full h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
          <p className="text-[14px] text-[#9A898C]">
            No notes yet. Add notes containing [[wikilinks]] to populate the graph.
          </p>
          <a
            href="/notes?new=1"
            className="btn-oxblood px-5 py-2.5 min-h-[44px] rounded-[4px] text-[13px]"
          >
            Create first note
          </a>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="block w-full h-full touch-none"
          aria-label="Interactive force-directed knowledge graph"
        />
      )}

      {/* Node Inspector Drawer */}
      <AnimatePresence>
        {selectedNode && (
          <motion.aside
            initial={{ x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: '100%', opacity: 0.6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="absolute top-0 right-0 bottom-0 z-20 w-full max-w-[360px] glass-surface border-y-0 border-r-0 border-l border-white/[0.08] p-6 sm:p-7 flex flex-col justify-between overflow-y-auto shadow-[-24px_0_60px_rgba(0,0,0,0.55)]"
            aria-label={`Details for ${selectedNode.title}`}
          >
            <div className="space-y-6">
              <div className="flex items-start justify-between gap-3 border-b border-[#241216] pb-4">
                <div>
                  <p className="text-[12px] text-[#C9A694]">{selectedNode.deckTitle}</p>
                  <h2 className="mt-1 font-editorial text-[30px] leading-tight text-[#F2EAE5]">
                    {selectedNode.title}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedNode(null)}
                  className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center text-[#9A898C] hover:text-[#F2EAE5]"
                  aria-label="Close inspector"
                >
                  <X className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </div>

              <p className="text-[13.5px] leading-relaxed text-[#9A898C]">
                {selectedNode.excerpt || 'No body excerpt yet.'}
              </p>

              {selectedNode.tags.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedNode.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11.5px] text-[#9A898C] border border-[#241216] px-2 py-0.5 rounded-[3px]"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-3 pt-2 border-t border-[#241216] text-[13px]">
                <div className="flex items-center justify-between">
                  <span className="text-[#88767A]">Linked cards</span>
                  <span className="tabular text-[#F2EAE5]">{selectedNode.cardCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#88767A]">Due for review</span>
                  <span
                    className={`tabular ${
                      selectedNode.dueCount > 0 ? 'text-[#DC5367]' : 'text-[#5D9B81]'
                    }`}
                  >
                    {selectedNode.dueCount}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#88767A]">Graph connections</span>
                  <span className="tabular text-[#F2EAE5]">{selectedNode.linkDegree}</span>
                </div>
                <div className="pt-2">
                  <div className="flex items-center justify-between text-[11.5px] text-[#88767A] mb-1.5">
                    <span>Mastery</span>
                    <span className="tabular">{Math.round(selectedNode.masteryRatio * 100)}%</span>
                  </div>
                  <div className="h-[2px] w-full bg-[#1C0E12]">
                    <div
                      className="h-full bg-[#49826B]"
                      style={{ width: `${Math.round(selectedNode.masteryRatio * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 flex flex-col gap-2.5">
              <a
                href={`/notes?note=${encodeURIComponent(selectedNode.id)}`}
                className="btn-oxblood w-full py-3 min-h-[44px] rounded-[4px] text-[13.5px] font-medium text-center"
              >
                Edit note
              </a>
              <a
                href={`/review/${encodeURIComponent(selectedNode.deckId)}?noteId=${encodeURIComponent(selectedNode.id)}`}
                className="w-full py-3 min-h-[44px] rounded-[4px] border border-[#331920] text-[13.5px] text-[#F2EAE5] hover:border-[#C9A694]/50 text-center transition-colors"
              >
                Review linked cards
              </a>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
