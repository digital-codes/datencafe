// loader label pair (add-try-plan-and-loader-label + editable value
// override, owner side-fix 2026-12-21): the FILE loaders carry TWO label
// options — "label" = the COLUMN NAME of the constant origin column, and
// "labelvalue" = an optional explicit VALUE; when labelvalue is empty the
// default applies (the file-name stem of the loaded URL / uploaded file),
// so the stem stays machine-derived and every loader can stack under ONE
// shared label while the visible field lets the user override the value.
// Loaded columns keep their names (a name conflict skips the label
// column), mirroring the original LoadCsv semantics.

import { DcNode } from "@/classes/DcNode";

export function loaderLabelColumn(options: Array<{ id?: string; value?: unknown }>): string {
  const o = options.find((x) => x?.id === "label");
  return String(o?.value ?? "").trim();
}

// the effective label content: the explicit override, else the stem
export function loaderLabelContent(options: Array<{ id?: string; value?: unknown }>, stem: string): string {
  const v = options.find((x) => x?.id === "labelvalue");
  const t = String(v?.value ?? "").trim();
  return t !== "" ? t : stem;
}

export function fileStem(name: string): string {
  const base = String(name ?? "").split("?")[0].split("#")[0].split("/").pop() ?? "";
  return decodeURIComponent(base).replace(/\.[^.]*$/, "");
}

// applies the label pair to a parsed tabular frame; returns the frame to
// publish (unchanged df when off/conflict/misuse). The misuse guard
// refuses label = file-name (one constant column per file after a stack
// — 2026-12-21 live finding) with a CAPTURED warning (LoadJson refusal
// pattern: getState/getPreview surface it to the user AND the loop).
export async function applyLoaderLabel(
  nodeId: string,
  df: any,
  options: Array<{ id?: string; value?: unknown }>,
  stem: string
): Promise<{ df: any; applied: boolean; warning?: string }> {
  const name = loaderLabelColumn(options);
  if (name === "" || stem === "") return { df, applied: false };
  const rows = DcNode.dfd.toJSON(df) as any[];
  if (!Array.isArray(rows) || rows.length === 0) return { df, applied: false };
  const warn = async (message: string): Promise<{ df: any; applied: boolean; warning?: string }> => {
    try {
      if (!(await DcNode.providers.exists(nodeId))) {
        await DcNode.providers.add(nodeId, true);
      }
      const wmeta = await DcNode.providers.getMeta(nodeId);
      wmeta.warning = message;
      await DcNode.providers.setMeta(nodeId, wmeta);
    } catch {
      /* capture is best-effort */
    }
    console.warn("loaderLabel:", message);
    return { df, applied: false, warning: message };
  };
  if (name.toLowerCase() === stem.toLowerCase()) {
    return await warn(
      "Label misuse: the label option is the COLUMN NAME — put the same short name on every loader to stack (the row value = the file stem comes automatically), not the file name itself"
    );
  }
  if (Object.keys(rows[0]).includes(name)) return { df, applied: false }; // loaded columns win
  const content = loaderLabelContent(options, stem);
  if (Object.keys(rows[0]).includes(content)) {
    // the override content equals a loaded column NAME: the constant
    // text would shadow real data — refuse like a name conflict
    return { df, applied: false };
  }
  for (const row of rows) {
    row[name] = content;
  }
  const labelled = new DcNode.dfd.DataFrame(rows as any);
  // a previous misuse capture is stale once a proper label applied
  try {
    if (await DcNode.providers.exists(nodeId)) {
      const meta = await DcNode.providers.getMeta(nodeId);
      if (meta?.warning && String(meta.warning).startsWith("Label misuse")) {
        delete meta.warning;
        await DcNode.providers.setMeta(nodeId, meta);
      }
    }
  } catch {
    /* cleanup is best-effort */
  }
  return { df: labelled, applied: true };
}
