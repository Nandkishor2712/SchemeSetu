"""NetworkX-powered Document Dependency DAG for ordered application readiness."""

import os
from typing import Any, Dict, List
import networkx as nx
import yaml

RULES_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), "rules")


def load_documents() -> Dict[str, Dict[str, Any]]:
    """Load document definitions and prerequisites from YAML."""
    path = os.path.join(RULES_DIR, "documents.yaml")
    with open(path, "r", encoding="utf-8") as f:
        data = yaml.safe_load(f) or {}
    return data.get("documents", {})


def build_document_order(required_doc_ids: List[str], lang: str = "en") -> List[Dict[str, Any]]:
    """Build a topologically sorted step-by-step document checklist using NetworkX.

    Automatically includes prerequisite documents even if a scheme only lists the final document.
    """
    all_docs = load_documents()
    graph = nx.DiGraph()

    # Collect required docs + transitive prerequisites
    visited = set()
    stack = list(required_doc_ids or [])
    while stack:
        doc_id = stack.pop()
        if doc_id in visited or doc_id not in all_docs:
            continue
        visited.add(doc_id)
        graph.add_node(doc_id)
        for prereq in all_docs[doc_id].get("prerequisites", []):
            if prereq in all_docs:
                graph.add_edge(prereq, doc_id)
                stack.append(prereq)

    ordered_ids = list(nx.topological_sort(graph))
    steps = []
    for idx, doc_id in enumerate(ordered_ids, start=1):
        doc = all_docs[doc_id]
        localized_name = doc.get(f"name_{lang}") or doc["name"]
        prereq_names = [
            (all_docs[p].get(f"name_{lang}") or all_docs[p]["name"])
            for p in doc.get("prerequisites", [])
            if p in all_docs
        ]
        steps.append(
            {
                "step": idx,
                "id": doc_id,
                "name": localized_name,
                "name_en": doc["name"],
                "where_to_get": doc.get("where_to_get", ""),
                "description": doc.get("description", ""),
                "typical_days": doc.get("typical_days", 5),
                "prerequisites": doc.get("prerequisites", []),
                "prerequisite_names": prereq_names,
                "is_prerequisite_only": doc_id not in (required_doc_ids or []),
            }
        )
    return steps
