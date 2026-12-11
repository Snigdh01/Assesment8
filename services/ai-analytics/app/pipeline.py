import hashlib
import json
import math
from pathlib import Path
from typing import Any, Dict, List


def deterministic_embed(text: str, dims: int = 16) -> List[float]:
    digest = hashlib.sha256(text.encode("utf-8")).digest()
    vec = [((digest[i % len(digest)] / 255.0) * 2.0 - 1.0) for i in range(dims)]
    norm = math.sqrt(sum(x * x for x in vec)) or 1.0
    return [round(x / norm, 6) for x in vec]


def cosine_similarity(a: List[float], b: List[float]) -> float:
    return sum(x * y for x, y in zip(a, b))


def run_ingestion_pipeline(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    """Typed ingestion, normalization, deduplication, chunking, and embedding generation."""
    seen_hashes = set()
    chunks = []
    skipped = 0

    for rec in records:
        content = str(rec.get("content", "")).strip()
        if not content or not rec.get("org_id") or not rec.get("id"):
            skipped += 1
            continue
        content_hash = hashlib.sha256(f"{rec['org_id']}:{content}".encode("utf-8")).hexdigest()
        if content_hash in seen_hashes:
            skipped += 1
            continue
        seen_hashes.add(content_hash)

        chunks.append({
            "id": rec["id"],
            "org_id": rec["org_id"],
            "source_type": rec.get("source_type", "general"),
            "allowed_roles": rec.get("allowed_roles", ["erp_admin"]),
            "revoked": bool(rec.get("revoked", False)),
            "content": content,
            "source_hash": content_hash,
            "embedding": deterministic_embed(content),
            "embedding_version": "v1",
        })

    return {"processed": len(chunks), "skipped": skipped, "chunks": chunks}


def load_knowledge_base() -> List[Dict[str, Any]]:
    data_path = Path(__file__).resolve().parent.parent / "data" / "erp_knowledge_v1.json"
    raw = json.loads(data_path.read_text(encoding="utf-8"))
    return run_ingestion_pipeline(raw)["chunks"]


def retrieve_authorized_chunks(
    chunks: List[Dict[str, Any]], org_id: str, role: str, query: str, top_k: int = 3
) -> List[Dict[str, Any]]:
    q_vec = deterministic_embed(query)
    scored = []
    for ch in chunks:
        if ch["org_id"] != org_id or ch["revoked"]:
            continue
        if role != "erp_admin" and role not in ch["allowed_roles"]:
            continue
        sim = cosine_similarity(q_vec, ch["embedding"])
        # Keyword boost for deterministic accuracy
        q_words = set(query.lower().split())
        c_words = set(ch["content"].lower().split())
        overlap = len(q_words & c_words) * 0.15
        scored.append((sim + overlap, ch))
    scored.sort(key=lambda x: x[0], reverse=True)
    return [item[1] for item in scored[:top_k]]
