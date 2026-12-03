"""Mission DAG validation for AEGIS workflows."""

from __future__ import annotations

from typing import Any

MAX_NODES = 40
MAX_EDGES = 80
ALLOWED_NODE_TYPES = {"action", "approval", "transform"}


class GraphError(ValueError):
    pass


def validate_graph(graph: Any) -> dict[str, Any]:
    if not isinstance(graph, dict):
        raise GraphError("graph must be an object")
    nodes = graph.get("nodes")
    edges = graph.get("edges")
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise GraphError("graph must contain nodes and edges arrays")
    if not nodes:
        raise GraphError("graph must contain at least one node")
    if len(nodes) > MAX_NODES or len(edges) > MAX_EDGES:
        raise GraphError(f"graph limits: max {MAX_NODES} nodes / {MAX_EDGES} edges")

    ids: set[str] = set()
    for node in nodes:
        if not isinstance(node, dict) or not isinstance(node.get("id"), str):
            raise GraphError("each node needs a string id")
        node_id = node["id"]
        if node_id in ids:
            raise GraphError(f"duplicate node id: {node_id}")
        if node.get("type") not in ALLOWED_NODE_TYPES:
            raise GraphError(f"unsupported node type: {node.get('type')}")
        ids.add(node_id)

    adjacency: dict[str, list[str]] = {node_id: [] for node_id in ids}
    for edge in edges:
        if not isinstance(edge, dict):
            raise GraphError("each edge must be an object")
        source, target = edge.get("from"), edge.get("to")
        if source not in ids or target not in ids:
            raise GraphError("edge references an unknown node")
        adjacency[source].append(target)

    # Kahn's algorithm — a DAG must be fully reducible.
    indegree = {node_id: 0 for node_id in ids}
    for targets in adjacency.values():
        for target in targets:
            indegree[target] += 1
    queue = [node_id for node_id, degree in indegree.items() if degree == 0]
    visited = 0
    while queue:
        current = queue.pop()
        visited += 1
        for target in adjacency[current]:
            indegree[target] -= 1
            if indegree[target] == 0:
                queue.append(target)
    if visited != len(ids):
        raise GraphError("graph contains a cycle")

    return {"nodes": nodes, "edges": edges}
