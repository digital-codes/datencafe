#!/usr/bin/env python3
"""Upgrade legacy story/design JSONs to the current datencafe 0.8 format.

Legacy versions 0.3/0.5/0.6 (public/assets/stories/*.json) carry a full
cytoscape capture in `flow` (elements/style/zoom/pan/...) and store the user
selection of value/number options directly in `value`. The current 0.8
format (see docs/design-json.md, src/services/designDoc.ts) expects a native
{nodes,edges} flow section, and the config dialogs render straight from the
stored option records: selects bind `value` (the list) plus `current` (the
selection), value/number inputs bind `value` (the setting — RandomGen's
generator and the import auto-start check still read `value`).

The transform mirrors the in-app migration `migrateV07toV08`
(src/services/designDoc.ts) plus the parts the import does per node:
  flow:  cytoscape elements  -> {nodes:[{id,position,visuals,classname}],
                                 edges:[{id,from,to,toPort?,label?}]}
         shape map: rectangle->rect, roundrectangle->roundrect,
                    round-octagon->octagon, star->star, square->square,
                    ellipse/other->circle
         icon:  url('/img/...') wrapper stripped
         style/state/zoom noise dropped, positions rounded to 0.1
  nodes: record kept INCLUDING the full option definitions (label, type,
         select, min/max, lists) so the config dialogs stay operable;
         select options whose `value` was overwritten with the saved scalar
         by the legacy writer get `current` = that scalar and a single-entry
         list; `specs: []` added (optional in 0.8, schema rebuilds on import)
  data:  section kept, missing `loaded` defaults set like the exporter
  story: kept, `agentTasks: []` added when absent
  next:  kept (>= 1)

The upgraded documents are written back in place (git history keeps the
legacy originals). Exit code is non-zero if any file fails.
"""

import json
import sys
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parent.parent
STORY_DIR = ROOT / "public" / "assets" / "stories"

SHAPE_MAP = {
    "rectangle": "rect",
    "roundrectangle": "roundrect",
    "round-octagon": "octagon",
    "star": "star",
    "square": "square",
}
DEFAULT_SHAPE = "circle"  # ellipse and anything unknown


def round_pos(v: float) -> float:
    return round(v * 10) / 10


def legacy_icon(img):
    if not isinstance(img, str) or img == "":
        return None
    if img.startswith("url('") and img.endswith("')"):
        inner = img[5:-2]
    else:
        inner = img
    # keep the asset readable: decode stray percent-encoding (legacy files
    # store e.g. /img/info/GDPR%2C_...jpg, the assets live with raw names)
    return unquote(inner) if "%" in inner else inner


def elements_of(flow):
    if isinstance(flow, list):
        return flow
    if isinstance(flow, dict):
        els = flow.get("elements")
        if isinstance(els, list):
            return els
        if isinstance(els, dict):
            return list(els.get("nodes") or []) + list(els.get("edges") or [])
    if flow is not None:
        # good enough for legacy files: everything else is cytoscape noise
        els = flow.get("elements")
        if els is not None:
            return elements_of(els)
    raise ValueError("flow section missing or unsupported")


def convert_flow(design, classname_by_id):
    gnodes, gedges = [], []
    for el in elements_of(design.get("flow")):
        if not isinstance(el, dict):
            continue
        d = el.get("data")
        if not isinstance(d, dict) or not d.get("id"):
            continue
        if d.get("source") is not None and d.get("target") is not None:
            edge = {"id": d["id"], "from": d["source"], "to": d["target"]}
            if d.get("port") is not None:
                edge["toPort"] = d["port"]
            if isinstance(d.get("type"), str) and d["type"] != "":
                edge["label"] = d["type"]
            gedges.append(edge)
        else:
            t = d.get("type") if isinstance(d.get("type"), dict) else {}
            pos = el.get("position") or {}
            gnodes.append({
                "id": d["id"],
                "position": {"x": round_pos(pos.get("x", 0)),
                             "y": round_pos(pos.get("y", 0))},
                "visuals": {
                    "shape": SHAPE_MAP.get(t.get("shp"), DEFAULT_SHAPE),
                    "border": t.get("bd") if isinstance(t.get("bd"), str) else "#f00",
                    "icon": legacy_icon(t.get("img")),
                },
                "classname": t.get("name") or classname_by_id.get(d["id"], ""),
            })
    return {"nodes": gnodes, "edges": gedges}


def convert_option(opt):
    """Normalize one option record from the legacy live-value semantics to
    the 0.8 dialog semantics WITHOUT dropping any definition field
    (label/type/select/min/max/shared/column) — the config dialogs render
    from the stored records: selects bind `value` (the list) and `current`
    (the selection); value/number inputs bind `value` directly."""
    if not isinstance(opt, dict) or opt.get("id") in (None, ""):
        return None
    out = dict(opt)
    if opt.get("select") is True and not isinstance(opt.get("value"), list):
        # a legacy writer stored the SELECTION in value, destroying the
        # list — keep the choice as current and give the select a
        # single-entry list so the dialog stays operable
        out["value"] = [opt["value"]]
        out["current"] = opt.get("current", opt["value"])
    return out


def convert_node_record(rec):
    out = {k: v for k, v in rec.items() if k != "config"}
    cfg = rec.get("config")
    if isinstance(cfg, dict):
        out["config"] = {
            k: v for k, v in cfg.items() if k != "options"
        }
        opts = cfg.get("options")
        if isinstance(opts, list):
            out["config"]["options"] = [
                c for c in (convert_option(o) for o in opts) if c
            ]
    # specs are a 0.8 addition (input schema snapshot) — optional, the
    # import rebuilds the schema from data when absent
    out.setdefault("specs", [])
    return out


def upgrade(design):
    classname_by_id = {}
    for n in design.get("nodes") or []:
        if isinstance(n, dict) and isinstance(n.get("id"), str) \
                and isinstance(n.get("classname"), str):
            classname_by_id[n["id"]] = n["classname"]

    nodes = [
        convert_node_record(n) for n in design.get("nodes") or []
        if isinstance(n, dict)
    ]
    data = []
    for entry in design.get("data") or []:
        if not isinstance(entry, dict):
            continue
        e = dict(entry)
        e.setdefault("loaded", bool(e.get("data")))
        e.setdefault("meta", {})
        data.append(e)

    story = design.get("story") if isinstance(design.get("story"), dict) \
        else {}
    if "agentTasks" not in story:
        story = {**story, "agentTasks": []}

    nxt = design.get("next")
    return {
        "version": "0.8",
        "flow": convert_flow(design, classname_by_id),
        "nodes": nodes,
        "data": data,
        "next": nxt if isinstance(nxt, (int, float)) else 1,
        "story": story,
    }


def main() -> int:
    files = sorted(STORY_DIR.rglob("*.json"))
    failed = 0
    for path in files:
        try:
            design = json.loads(path.read_text(encoding="utf-8"))
        except Exception as exc:  # corrupt json — leave untouched
            print(f"SKIP {path.relative_to(ROOT)}: {exc}")
            continue
        version = design.get("version")
        if version == "0.8":
            print(f"OK   {path.relative_to(ROOT)}: already 0.8")
            continue
        if version in ("0.7",):
            # the app migrates 0.7 itself; still normalize for consistency
            design["version"] = "0.7-special-cased-in-app"
        if not isinstance(version, str):
            print(f"SKIP {path.relative_to(ROOT)}: no version field")
            failed += 1
            continue
        up = upgrade(design)
        path.write_text(json.dumps(up, indent=2, ensure_ascii=False) + "\n",
                        encoding="utf-8")
        print(f"UP   {path.relative_to(ROOT)}: {version} -> 0.8 "
              f"({len(up['flow']['nodes'])} nodes, "
              f"{len(up['flow']['edges'])} edges)")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
