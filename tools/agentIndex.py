#!/usr/bin/env python3
# agentIndex.py (phase 08): offline builder for the semantic dataset search.
#
# Harvests a CKAN catalogue harvest CSV (items1-*.csv shape: one row per
# distribution: package,group,title,notes,url,file,...), embeds
# title+notes (+group) with the embedding endpoint of the configured tier
# (config.ini [LOCAL]/[REMOTE] emburl/embmd/embkey — the standalone [EMBED]
# section was dropped; the index MUST be built with a model compatible with
# the tier that will query it), and writes either
#   - pgvector upsert SQL (--backend pg --dsn ... --out agent_index.sql), or
#   - the flat store: vectors.bin (row-major float32) + meta.jsonl
# Since migrate-search-postgres-hybrid (2026-12-15) the runtime backend is
# PostgreSQL only: seed it with `php tools/pgImport.php` (--from-bin for
# a flat store, --csv to embed + upsert in one step); --backend pg here is
# legacy.
#
# Ops tooling only — never shipped in the browser bundle. Chunked so
# govdata-scale harvests (500 MB+) stream in batches.

import argparse
import configparser
import csv
import json
import os
import sys
import struct
import urllib.request

EMBED_DIM = None  # read from the first embedding


def load_config(path):
    cfg = configparser.ConfigParser(interpolation=None)
    cfg.read(path)
    return cfg


def read_basedir(path):
    """basedir.txt -> the access dir that holds config.ini (the only
    config source; owner rule 2026-12-22)."""
    with open(path, encoding="utf-8") as fh:
        bd = fh.read().strip().strip("\'\"")
    if not bd:
        sys.exit(f"basedir.txt is empty: {path}")
    return bd


def embed_texts(url, model, key, texts, timeout=120, chunk=16):
    """Embed texts with BGE-M3; understands both Ollama (/api/embed) and
    OpenAI-compatible (/embeddings) response shapes."""
    out = []
    for i in range(0, len(texts), chunk):
        part = texts[i : i + chunk]
        body = json.dumps({"model": model, "input": part}).encode()
        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "Content-Type": "application/json",
                **({"Authorization": f"Bearer {key}"} if key else {}),
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as r:
            data = json.loads(r.read().decode())
        if isinstance(data, dict) and "embeddings" in data:  # ollama
            vecs = data["embeddings"]
        elif isinstance(data, dict) and "data" in data:  # openai-compatible
            vecs = [d["embedding"] for d in data["data"]]
        else:
            raise ValueError(f"unexpected embedding response: {list(data.keys())}")
        out.extend(vecs)
    return out


def normalize(vec):
    norm = sum(v * v for v in vec) ** 0.5 or 1.0
    return [v / norm for v in vec]


def rows_from_csv(path, limit):
    with open(path, newline="", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for n, row in enumerate(reader):
            if limit and n >= limit:
                break
            title = (row.get("title") or "").strip()
            notes = (row.get("notes") or "").strip()
            if not title and not notes:
                continue  # keep the index meaningful
            yield {
                "portal": "",
                "package": (row.get("package") or "").strip(),
                "title": title,
                "notes": notes,
                "group": (row.get("group") or "").strip(),
                "url": (row.get("url") or "").strip(),
                "file": (row.get("file") or "").strip(),
            }


def write_flat(out_dir, vectors, metas):
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, "vectors.bin"), "wb") as f:
        for v in vectors:
            f.write(struct.pack(f"{len(v)}f", *v))
    with open(os.path.join(out_dir, "meta.jsonl"), "w", encoding="utf-8") as f:
        for m in metas:
            f.write(json.dumps(m, ensure_ascii=False) + "\n")
    with open(os.path.join(out_dir, "dim.json"), "w", encoding="utf-8") as f:
        json.dump({"dim": len(vectors[0]), "rows": len(vectors)}, f)


def sql_quote(s):
    return "'" + s.replace("'", "''") + "'"


def write_pg(out_file, vecs_and_metas):
    with open(out_file, "w", encoding="utf-8") as f:
        f.write("-- agent dataset index (phase 08); table:\n")
        f.write("-- CREATE EXTENSION IF NOT EXISTS vector;\n")
        f.write(f"-- CREATE TABLE IF NOT EXISTS agent_docs (\n")
        f.write("--   id text PRIMARY KEY, portal text, package text, title text,\n")
        f.write("--   notes text, group_name text, url text, file text,\n")
        f.write("--   embedding vector({});\n".format(EMBED_DIM or 1024))
        f.write("--   ) with hnsw (m=16, ef_construction=64);\n")
        for i, (vec, m) in enumerate(vecs_and_metas):
            lit = "[" + ",".join(f"{v:.6f}" for v in vec) + "]"
            doc_id = f"{m['portal']}:{m['package']}:{i}"
            f.write(
                "INSERT INTO agent_docs (id, portal, package, title, notes, group_name, url, file, embedding) VALUES ("
                + ", ".join(
                    [
                        sql_quote(doc_id),
                        sql_quote(m["portal"]),
                        sql_quote(m["package"]),
                        sql_quote(m["title"]),
                        sql_quote(m["notes"]),
                        sql_quote(m["group"]),
                        sql_quote(m["url"]),
                        sql_quote(m["file"]),
                        f"{lit}::vector",
                    ]
                )
                + ") ON CONFLICT (id) DO UPDATE SET embedding = excluded.embedding;\n"
            )


def main():
    ap = argparse.ArgumentParser(description="build the agent dataset vector index")
    ap.add_argument("--csv", required=True, help="harvest CSV (items1-*.csv shape)")
    ap.add_argument("--portal", required=True, help="portal id stamped into the metadata")
    _root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    _basedir_txt = next(
        (os.path.join(_root, d, "basedir.txt") for d in ("php", "public/php")
         if os.path.isfile(os.path.join(_root, d, "basedir.txt"))),
        os.path.join(_root, "php", "basedir.txt"))
    ap.add_argument("--basedir-txt", default=_basedir_txt,
                    help="path to basedir.txt (it names the DIRECTORY that holds config.ini; auto: php/ then public/php/basedir.txt)")
    ap.add_argument("--tier", choices=["local", "remote"], default="local",
                    help="whose section (LOCAL/REMOTE) provides the embedding endpoint")
    ap.add_argument("--backend", choices=["flat", "pg"], default="flat")
    ap.add_argument("--out-dir", default="/var/lib/datencafe/agent", help="flat store directory")
    ap.add_argument("--out-sql", default="agent_index.sql", help="pg upsert SQL file")
    ap.add_argument("--limit", type=int, default=0, help="max rows (0=all)")
    ap.add_argument("--text-max", type=int, default=1500, help="max chars per embedded text")
    args = ap.parse_args()

    basedir = os.path.dirname(os.path.abspath(read_basedir(args.basedir_txt)))
    cfg = load_config(os.path.join(basedir, "config.ini"))
    section = args.tier.upper()
    if section not in cfg:
        sys.exit(f"agent config misses the [{section}] section")
    url = cfg[section].get("emburl", "")
    model = cfg[section].get("embmd", "BAAI/bge-m3")
    key = cfg[section].get("embkey", "")
    if not url:
        sys.exit(f"embedding url not configured for tier {args.tier} ([{section}] emburl)")

    texts, metas = [], []
    for m in rows_from_csv(args.csv, args.limit):
        text = (m["title"] + "\n" + m["notes"] + "\n" + m["group"])[: args.text_max]
        m["portal"] = args.portal
        texts.append(text)
        metas.append(m)
    if not texts:
        sys.exit("no rows to index")
    print(f"embedding {len(texts)} rows with {model} at {url} ...")
    vectors = embed_texts(url, model, key, texts)
    global EMBED_DIM
    EMBED_DIM = len(vectors[0])
    vectors = [normalize(v) for v in vectors]
    print(f"dim={EMBED_DIM}")

    if args.backend == "flat":
        write_flat(args.out_dir, vectors, metas)
        print(f"flat store written to {args.out_dir} (vectors.bin + meta.jsonl)")
    else:
        write_pg(args.out_sql, list(zip(vectors, metas)))
        print(f"pgvector upserts written to {args.out_sql}")


if __name__ == "__main__":
    main()
