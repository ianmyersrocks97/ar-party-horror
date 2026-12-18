import type { RoomNodeBindingV2 } from './room-package-v2.js';

export interface SpatialGraphNode {
  id: string;
  forbidden?: boolean;
  connections: Iterable<string>;
}

export interface SpatialNodeResolveInput {
  currentNodeId: string;
  position: readonly [number, number, number];
  nodeBindings: readonly RoomNodeBindingV2[];
  graph: ReadonlyMap<string, SpatialGraphNode>;
}

export interface SpatialNodeResolveResult {
  nodeId: string;
  targetNodeId: string;
  path: string[];
  changed: boolean;
  forbiddenWarning: string | null;
}

function dist3D(a: readonly [number, number, number], b: readonly [number, number, number]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function bfsPath(
  graph: ReadonlyMap<string, SpatialGraphNode>,
  fromId: string,
  toId: string,
): string[] | null {
  if (fromId === toId) return [fromId];
  if (!graph.has(fromId) || !graph.has(toId)) return null;
  const queue: string[] = [fromId];
  const prev = new Map<string, string | null>([[fromId, null]]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const node = graph.get(cur);
    if (!node) continue;
    for (const next of node.connections) {
      const nextNode = graph.get(next);
      if (!nextNode || nextNode.forbidden || prev.has(next)) continue;
      prev.set(next, cur);
      if (next === toId) {
        const path: string[] = [next];
        let step = prev.get(next);
        while (step !== null && step !== undefined) {
          path.push(step);
          step = prev.get(step);
        }
        path.reverse();
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}

export function resolveSpatialNode(input: SpatialNodeResolveInput): SpatialNodeResolveResult {
  const { currentNodeId, position, nodeBindings, graph } = input;
  const byNode = new Map<string, RoomNodeBindingV2>();
  for (const b of nodeBindings) {
    byNode.set(b.nodeId, b);
  }

  let forbiddenWarning: string | null = null;
  let nearestForbiddenDist = Infinity;
  for (const b of nodeBindings) {
    if (!b.forbidden) continue;
    const d = dist3D(position, b.position);
    if (d <= b.enterRadiusMeters && d < nearestForbiddenDist) {
      nearestForbiddenDist = d;
      forbiddenWarning = b.nodeId;
    }
  }

  const currentBinding = byNode.get(currentNodeId);
  if (currentBinding && !currentBinding.forbidden) {
    const stayRadius = currentBinding.enterRadiusMeters + currentBinding.exitHysteresisMeters;
    if (dist3D(position, currentBinding.position) <= stayRadius) {
      return {
        nodeId: currentNodeId,
        targetNodeId: currentNodeId,
        path: [currentNodeId],
        changed: false,
        forbiddenWarning,
      };
    }
  }

  let best: RoomNodeBindingV2 | null = null;
  let bestDist = Infinity;
  for (const b of nodeBindings) {
    if (b.forbidden) continue;
    const graphNode = graph.get(b.nodeId);
    if (!graphNode || graphNode.forbidden) continue;
    const d = dist3D(position, b.position);
    if (d <= b.enterRadiusMeters && d < bestDist) {
      bestDist = d;
      best = b;
    }
  }

  if (!best || best.nodeId === currentNodeId) {
    return {
      nodeId: currentNodeId,
      targetNodeId: currentNodeId,
      path: [currentNodeId],
      changed: false,
      forbiddenWarning,
    };
  }

  const path = bfsPath(graph, currentNodeId, best.nodeId);
  if (!path || path.length < 2) {
    return {
      nodeId: currentNodeId,
      targetNodeId: currentNodeId,
      path: [currentNodeId],
      changed: false,
      forbiddenWarning,
    };
  }

  return {
    nodeId: path[1]!,
    targetNodeId: best.nodeId,
    path,
    changed: true,
    forbiddenWarning,
  };
}
