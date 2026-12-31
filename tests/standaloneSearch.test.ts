// tests for decouple-agent-and-search (client side): standalone search
// store — resource-row grouping into datasets (60-row window -> <=20
// list), honest bounds (empty result, rowsCap note), the shared
// selection tray -> agent lock bridge (multi-dataset), package resource
// fetch for the picker, loader class mapping, and the pane-session reset
// clearing the tray.
import { describe, it, expect, beforeEach, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const row = (portal: string, pkg: string, title: string, url: string, mimetype = "CSV", notes = "") => ({
  portal,
  package: pkg,
  title,
  notes,
  mimetype,
  url,
});

const hitBody = (rows: unknown[], note = "") => ({
  ok: true,
  status: 200,
  headers: new Headers({ "content-type": "application/json" }),
  json: async () => ({ status: "ok", backend: "pg", results: rows, ...(note ? { note } : {}) }),
  text: async () => JSON.stringify({ status: "ok", results: rows, ...(note ? { note } : {}) }),
});

beforeEach(() => {
  setActivePinia(createPinia());
  vi.resetModules();
});

async function freshStore() {
  const mod = await import("@/services/standaloneSearch");
  return mod;
}

describe("standalone search store", () => {
  it("groups resource rows into dataset rows (max 20) and drops empty title/notes packages", async () => {
    const rows: unknown[] = [];
    for (let i = 0; i < 25; i++) {
      rows.push(row("bw", "pkg-" + i, "Titel " + i, "https://x/" + i + ".csv", "CSV", "Notizen " + i));
    }
    // same package twice -> grouped, resources deduped
    rows.push(row("bw", "pkg-0", "", "https://x/0.json", "GeoJSON"));
    // a package without title AND notes -> dropped
    rows.push(row("bw", "empty-pkg", "", "https://x/e.csv", "CSV", ""));
    const fetchMock = vi.fn(async () => hitBody(rows));
    vi.stubGlobal("fetch", fetchMock);

    const s = await freshStore();
    const st = s.standaloneSearch();
    st.setQuery("schulplan");
    await st.search();

    expect(st.state.list.length).toBe(20);
    expect(st.state.listedCount).toBe(25); // empty-pkg dropped from 26 groups
    const p0 = st.state.list.find((d) => d.package === "pkg-0")!;
    expect(p0.resources.map((r) => r.url).sort()).toEqual(["https://x/0.csv", "https://x/0.json"]);
    expect(st.state.emptyResult).toBe(false);
  });

  it("answers honestly on zero matches and surfaces the rows-cap note", async () => {
    const fetchMock = vi.fn(async () => hitBody([], "anonymous search answers at most 25 results (rowsCap 25)"));
    vi.stubGlobal("fetch", fetchMock);
    const s = await freshStore();
    const st = s.standaloneSearch();
    st.setQuery("nichts");
    await st.search();
    expect(st.state.emptyResult).toBe(true);
    expect(st.state.rowsCapNote).toContain("rowsCap 25");
    expect(st.state.list.length).toBe(0);
  });

  it("tray toggles per dataset and syncs the agent lock (multi-dataset, flattened urls)", async () => {
    const fetchMock = vi.fn(async () =>
      hitBody([
        row("bw", "pkg-a", "Datensatz A", "https://x/a1.csv", "CSV"),
        row("ka-tp", "pkg-b", "Datensatz B", "https://x/b1.csv", "CSV"),
        row("ka-tp", "pkg-b", "B zweite", "https://x/b2.csv", "GeoJSON"),
      ])
    );
    vi.stubGlobal("fetch", fetchMock);
    const s = await freshStore();
    const st = s.standaloneSearch();
    st.setQuery("x");
    await st.search();
    await st.toggleSelected("bw|pkg-a");
    await st.toggleSelected("ka-tp|pkg-b");
    expect(st.isSelected("bw|pkg-a")).toBe(true);
    await st.syncSelectionLock();

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    expect(agent.datasetLock).not.toBeNull();
    expect(agent.datasetLock!.entries.length).toBe(2);
    expect(agent.datasetLock!.urls.sort()).toEqual([
      "https://x/a1.csv",
      "https://x/b1.csv",
      "https://x/b2.csv",
    ]);
    expect(agent.datasetLock!.title).toContain("2 datasets");
    expect(agent.datasetLock!.entries[1].envelope.total).toBe(2);
    void agent;

    // unchecking everything clears the lock
    await st.toggleSelected("bw|pkg-a");
    await st.toggleSelected("ka-tp|pkg-b");
    await st.syncSelectionLock();
    const agent2 = (await import("@/services/agent")).useAgent();
    expect(agent2.datasetLock).toBeNull();
  });

  it("pane-session reset clears the tray and the lock (spec: lock rides the pane session)", async () => {
    const fetchMock = vi.fn(async () => hitBody([row("bw", "pkg-a", "A", "https://x/a.csv")]));
    vi.stubGlobal("fetch", fetchMock);
    const s = await freshStore();
    const st = s.standaloneSearch();
    st.setQuery("x");
    await st.search();
    await st.toggleSelected("bw|pkg-a");
    await st.syncSelectionLock();

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    expect(agent.datasetLock).not.toBeNull();
    agent.reset();
    expect(st.state.selected.length).toBe(0);
    expect(agent.datasetLock).toBeNull();
  });

  it("fetchPackageResources maps the package-scope answer and keeps the note", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        hitBody(
          [
            row("bw", "pkg-a", "csv res", "https://x/a.csv", "CSV"),
            row("bw", "pkg-a", "pdf res", "https://x/a.pdf", "application/pdf"),
            row("bw", "pkg-a", "dup", "https://x/a.csv", "CSV"),
            row("other-pkg", "other", "wrong", "https://x/other.csv", "CSV"),
          ],
          "capped"
        )
      )
    );
    const s = await freshStore();
    const st = s.standaloneSearch();
    const r = await st.fetchPackageResources("pkg-a");
    expect(r.resources.map((x) => x.url)).toEqual(["https://x/a.csv", "https://x/a.pdf"]);
    expect(r.note).toBe("capped");
  });

  it("loaderClassFor maps the loader vocabulary with geojson ahead of json", async () => {
    const s = await freshStore();
    expect(s.loaderClassFor("csv")).toBe("loadcsv");
    expect(s.loaderClassFor("text/csv")).toBe("loadcsv");
    expect(s.loaderClassFor("geojson")).toBe("loadgeo");
    expect(s.loaderClassFor("application/json")).toBe("loadjson");
    expect(s.loaderClassFor("xlsx")).toBe("loadexcel");
    expect(s.loaderClassFor("txt")).toBe("loadtext");
    expect(s.loaderClassFor("pdf")).toBeNull();
  });
});
