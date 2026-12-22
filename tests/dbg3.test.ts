import { describe, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
setActivePinia(createPinia());
describe("dbg3", () => {
  it("dumps the real result", async () => {
    const { UserStore } = await import("@/services/UserStore");
    const us: any = UserStore();
    vi.spyOn(us, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);
    const body = { status: "ok", results: [{ id: "poi-0", mimetype: "", title: "POI" }] };
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true, status: 200,
      headers: new Headers({ "content-type": "application/json" }),
      json: async () => body,
      text: async () => JSON.stringify(body),
      arrayBuffer: async () => new TextEncoder().encode(JSON.stringify(body)).buffer as ArrayBuffer,
    }));
    const { executeTool } = await import("@/services/agentTools");
    const res = await executeTool("search_datasets", { query: "x" }, { actor: "agent", writeAllowed: false });
    console.log("DBG:", JSON.stringify(res).slice(0, 500));
  });
});
