#!/usr/bin/env python3
# flatSearch.py (phase 08, RETIRED 2026-12-15 by migrate-search-postgres-
# hybrid): the 'flat' semantic-search backend — a tiny stdlib+numpy HTTP
# service over the agentIndex.py flat store (vectors.bin row-major float32
# + meta.jsonl), like digital-codes/ragExample/search pyAnnService.py but
# dependency-light (no flask/joblib).
#
# DEPRECATED: agentSearch.php now queries PostgreSQL directly (pgvector +
# pg_trgm hybrid); this service is no longer called by any runtime path.
# Kept only for ops rollback of a legacy deployment — do not start for new
# deployments; seed the DB with `php tools/pgImport.php --from-bin`.
#
#   python3 tools/flatSearch.py -d /var/lib/datencafe/agent -p 9010
#
# POST /search {"vector": [...], "limit": 5}  ->  {"results": [{"i": 12,
#   "similarity": 0.87, "meta": {...}}]}   (vectors are normalized, so the
# cosine top-k is a dot product; GET / returns a health line)

import argparse
import json
import os
import struct
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import numpy as np

STATE = {"matrix": None, "meta": []}


def load_store(store_dir, dim=None):
    path = os.path.join(store_dir, "vectors.bin")
    size = os.path.getsize(path)
    # dim comes from the index sidecar (agentIndex.py writes dim.json);
    # --dim overrides only when the sidecar is missing
    sidecar = os.path.join(store_dir, "dim.json")
    if dim is None and os.path.exists(sidecar):
        with open(sidecar, encoding="utf-8") as f:
            dim = int(json.load(f)["dim"])
    if dim is None:
        raise SystemExit("dim unknown: rebuild the index or pass --dim")
    matrix = np.fromfile(path, dtype=np.float32).reshape(size // 4 // dim, dim)
    norms = np.linalg.norm(matrix, axis=1, keepdims=True) + 1e-9
    matrix = matrix / norms
    meta_path = os.path.join(store_dir, "meta.jsonl")
    with open(meta_path, encoding="utf-8") as f:
        meta = [json.loads(line) for line in f if line.strip()]
    if len(meta) != matrix.shape[0]:
        print(f"warning: meta rows ({len(meta)}) != vector rows ({matrix.shape[0]})")
    STATE["matrix"], STATE["meta"] = matrix, meta
    print(f"loaded {matrix.shape[0]} vectors of dim {matrix.shape[1]}")


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, payload):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._json(200, {"status": "ok", "vectors": int(STATE["matrix"].shape[0]), "dim": int(STATE["matrix"].shape[1])})

    def do_POST(self):
        if self.path.rstrip() != "/search":
            self._json(404, {"error": "unknown path"})
            return
        try:
            req = json.loads(self.rfile.read(int(self.headers.get("Content-Length", 0))))
            vec = np.array(req.get("vector", []), dtype=np.float32)
            limit = int(req.get("limit", 5))
            if vec.size == 0:
                self._json(400, {"error": "missing query vector"})
                return
            n = np.linalg.norm(vec) + 1e-9
            sims = STATE["matrix"] @ (vec / n)
            top = np.argsort(-sims)[: max(1, min(limit, 50))]
            results = [
                {"i": int(i), "similarity": float(sims[i]), "meta": STATE["meta"][i]}
                for i in top
            ]
            self._json(200, {"results": results})
        except Exception as e:  # noqa: BLE001 - service must not die on bad calls
            self._json(500, {"error": str(e)})

    def log_message(self, fmt, *args):  # keep stdout clean
        pass


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("-d", "--store", default="/var/lib/datencafe/agent")
    ap.add_argument("-p", "--port", type=int, default=9010)
    ap.add_argument("-D", "--dim", type=int, default=None)
    args = ap.parse_args()
    load_store(args.store, args.dim)
    print(f"flat search listening on http://127.0.0.1:{args.port}")
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
