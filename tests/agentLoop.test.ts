// run-loop anti-churn guards (live test: identical getCatalog repeats
// burned the whole step budget; small models also emit tool-call salvos)
import { describe, it, expect, vi, beforeEach } from "vitest";
import { TextEncoder } from "node:util";
// jsdom lacks TextEncoder — jose's SignJWT needs it
(globalThis as any).TextEncoder ??= TextEncoder;
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { repeatGuard } = await import("@/services/agent");
const { agentPrompts } = await import("@/services/agentPrompts");
const { noteUrl } = await import("@/services/urlProvenance");

describe("read-repeat guard", () => {
  it("allows the same deterministic read up to SAME_CALL_CAP, then refuses", () => {
    const st = { lastSig: "", count: 0 };
    const sig = JSON.stringify(["getCatalog", {}]);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
    const fourth = repeatGuard(st, sig, false);
    expect(fourth.skip).toBe(true);
    expect(fourth.error).toContain("previous result stands");
  });

  it("a different call or a write resets counting", () => {
    const st = { lastSig: "", count: 0 };
    const sig = JSON.stringify(["getCatalog", {}]);
    repeatGuard(st, sig, false);
    repeatGuard(st, sig, false);
    expect(repeatGuard(st, JSON.stringify(["getState", {}]), false).skip).toBe(false);
    expect(st.count).toBe(1);
    // a write always runs and clears the guard (design changed)
    expect(repeatGuard(st, JSON.stringify(["addNode", { type: "loadcsv" }]), true).skip).toBe(false);
    expect(st.count).toBe(0);
    expect(repeatGuard(st, sig, false).skip).toBe(false);
  });
});

describe("catalog pre-warm (wire)", () => {
  it("rides the system content so the first query plans without inventory", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => null,
      configureNode: async () => false,
      connectNode: async () => null,
      removeNode: async () => false,
      removeEdge: async () => false,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({
        classnames: [
          { id: "loadcsv", group: "source", display: false, label: "CSV laden", info: "Laedt eine CSV.", inputs: [], out: "dataframe" },
          { id: "selrows", group: "processing", display: false, label: "Zeilen filtern", info: "Filtert Zeilen.", inputs: [{ id: "A", kind: "dataframe" }, { id: "B", kind: "dataframe" }], out: "dataframe" },
        ],
      }),
      getPorts: () => [],
    } as any);
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    const prompt = (await import("@/services/agentPrompts")).agentPrompts("en");
    const wire = agent.buildWire(prompt);
    expect(wire[0].role).toBe("system");
    const sys = String(wire[0].content);
    expect(sys).toContain("NODE CATALOG");
    expect(sys).toContain("loadcsv [source] CSV laden");
    // port ids AND kinds render (2026-12-16 fix: the anchor used to show
    // "[object Object]/[object Object]" for object-shaped inputs)
    expect(sys).toContain("(inputs: A:dataframe, B:dataframe)");
    expect(sys).toContain("-> out:dataframe");
  });
});

describe("write policy (2nd write needs an approved plan)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("direct op + uninvited connect: the second write is refused with the plan requirement", async () => {
    const { UserStore } = (await import("@/services/UserStore"));
    const userStore = UserStore();
    // the relay client verifies its own token — neuter the check for the
    // mocked relay (jose signing inside jsdom is flaky in vitest)
    vi.spyOn(userStore as any, "jwtVerify").mockResolvedValue(true);
    userStore.$patch({ token: "test-token", key: "test-key" } as any);

    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => "N1",
      configureNode: async () => true,
      connectNode: async () => "E-1",
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any);
    // relay: round 1 = addNode (direct op ok), round 2 = connectNode (2nd
    // write in an unapproved run -> refused), round 3 = plain text
    const calls: Array<any> = [
      {
        status: "ok",
        model: "m",
        provider: "p",
        message: {
          role: "assistant",
          content: "",
          tool_calls: [
            { id: "c1", type: "function", function: { name: "addNode", arguments: '{"type":"loadcsv"}' } },
          ],
        },
      },
      {
        status: "ok",
        model: "m",
        provider: "p",
        message: {
          role: "assistant",
          content: "",
          tool_calls: [
            { id: "c2", type: "function", function: { name: "connectNode", arguments: '{"from":"N1","to":"N9"}' } },
          ],
        },
      },
      {
        status: "ok",
        model: "m",
        provider: "p",
        message: { role: "assistant", content: "Ich habe den Knoten hinzugefügt.", tool_calls: null },
      },
    ];
    let n = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => calls[Math.min(n++, calls.length - 1)],
      }))
    );

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    await agent.send("lade csv und schau es dir an", "de");

    const texts = agent.messages.map((m) => String(m.content));
    // the SECOND write was refused with the approved-plan requirement
    expect(texts.some((t) => t.includes("needs an approved plan"))).toBe(true);
    expect(agent.messages.filter((m) => m.role === "tool").length).toBe(2);
  });
});

describe("greeting + budget footer marker", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("greets once per session, then never again", async () => {
    const { useAgent } = await import("@/services/agent");
    const { agentPrompts } = await import("@/services/agentPrompts");
    const agent = useAgent();
    const prompt = agentPrompts("de");
    expect(agent.greet("de")).toBe(true);
    expect(agent.messages.length).toBe(1);
    expect(agent.messages[0].role).toBe("assistant");
    expect(agent.messages[0].content).toBe(prompt.texts.greeting);
    expect(agent.greet("de")).toBe(false); // second call is a no-op
  });

  it("marks truncated runs via budgetTruncated (no chat note)", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => "N1",
      configureNode: async () => true,
      connectNode: async () => null,
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const userStore = UserStore();
    vi.spyOn(userStore as any, "jwtVerify").mockResolvedValue(true);
    userStore.$patch({ token: "test-token", key: "test-key" } as any);

    // 24 DISTINCT read rounds (different nodeId args: writes would hit the
    // 2-write policy refusals, identical reads the repeat guard) -> the run
    // truncates at maxSteps
    let round = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        round += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            status: "ok", model: "m", provider: "p",
            message: {
              role: "assistant",
              content: "",
              tool_calls: [
                {
                  id: "c" + round,
                  type: "function",
                  function: {
                    name: "getPreview",
                    arguments: JSON.stringify({ nodeId: "source node " + round }),
                  },
                },
              ],
            },
          }),
        };
      })
    );
    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    await agent.send("errre ich was", "en");
    expect(agent.budgetTruncated).toBe(true);
    const blob = agent.messages.map((m) => m.content).join("\n");
    expect(blob).not.toContain("ich halte hier an");
    expect(blob).not.toContain("Ich halte hier an");
  });
});

describe("plan approval (chip or typed ok)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  function relay(toolCalls: Array<any>, content = "") {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        status: "ok", model: "m", provider: "p",
        message: { role: "assistant", content, tool_calls: toolCalls.length ? toolCalls : null },
      }),
    };
  }
  const tc = (id: string, name: string, args: string) => ([
    { id, type: "function", function: { name, arguments: args } },
  ]);

  it("no message unlocks writes — only the plan-card chip (approvePlan)", async () => {
    setActivePinia(createPinia());
    const { useDesignOps } = await import("@/services/designOps");
    // the fake design must REFLECT writes: the loop guard fingerprints
    // getState around every write, so a constant empty state would read
    // every real write as a no-progress write
    const design = {
      nodes: [] as any[],
      edges: [] as any[],
      journal: [] as any[],
    };
    useDesignOps().register({
      addNode: async () => {
        const id = `N9${design.nodes.length}`;
        design.nodes.push({ id, classname: "loadcsv", options: [] });
        return id;
      },
      configureNode: async () => true,
      connectNode: async () => "E-9",
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: design.nodes, edges: design.edges, journal: design.journal }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const userStore = UserStore();
    vi.spyOn(userStore as any, "jwtVerify").mockResolvedValue(true);
    userStore.$patch({ token: "test-token", key: "test-key" } as any);

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();

    // run 1: direct write ok, connect refused -> hidden plan reminder
    const seq1 = [
      relay(tc("1", "addNode", '{"type":"loadcsv"}')),
      relay(tc("2", "connectNode", '{"from":"N1","to":"N2"}')),
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq1[Math.min(i++, seq1.length - 1)]));
    await agent.send("lade csv", "de");
    expect(agent.pendingPlan).toBe(false);
    const blob = agent.messages.map((m) => String(m.content)).join(" ");
    expect(blob).toContain(agentPrompts("de").texts.planReminder);

    // run 2: the user types "ok" WITHOUT a plan card — nothing unlocks, the
    // write stays refused ("no"/"do something else" must be equally inert)
    vi.stubGlobal("fetch", vi.fn(async () => relay(tc("3", "connectNode", '{"from":"N1","to":"N2"}'))));
    await agent.send("ok", "de");
    expect(agent.pendingPlan).toBe(false);
    expect(agent.planApproved).toBe(false);

    // run 3: the model presents a REAL plan card (JSON envelope)
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({
        status: "ok", model: "m", provider: "p",
        message: {
          role: "assistant",
          content: JSON.stringify({ reply: "Mein Plan", plan: [
            { n: 1, action: "addNode", detail: "barplot" },
          ]}),
          tool_calls: null,
        },
      }),
    })));
    await agent.send("weiter", "de");
    expect(agent.pendingPlan).toBe(true);
    expect(agent.planApproved).toBe(false); // chip is the only approval

    // the chip click (approvePlan) then unlocks the next run
    agent.approvePlan();
    // the scripted url https://x must read as session-seen (the gate
    // refuses untracked loader urls; this test checks the plan unlock)
    noteUrl("https://x", "search");
    // one write, then the model STOPS (build contract: one call per step;
    // a static same-write stub would loop until the loop guard refuses it)
    const run4 = [relay(tc("4", "configureNode", '{"id":"N1","currents":{"url":"https://x"}}')),
      relay([], "Fertig.")];
    let j = 0;
    vi.stubGlobal("fetch", vi.fn(async () => run4[Math.min(j++, run4.length - 1)]));
    await agent.send("ok", "de");
    const toolMsgs = agent.messages.filter((m) => m.role === "tool");
    expect(String(toolMsgs.at(-1)?.content)).toContain('"ok":true');
  });
});

describe("fenced JSON envelopes (```json wrapper)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("a FENCED plan card is parsed (pendingPlan set)", async () => {
    const { useDesignOps } = await import("@/services/designOps");
    useDesignOps().register({
      addNode: async () => null, configureNode: async () => false,
      connectNode: async () => null, removeNode: async () => false,
      removeEdge: async () => false,
      getState: () => ({ nodes: [], edges: [], journal: [] }),
      getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const us = UserStore();
    vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
    us.$patch({ token: "t", key: "k" } as any);

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true, status: 200,
      json: async () => ({
        status: "ok", model: "m", provider: "p",
        message: {
          role: "assistant",
          content: [
            "```json",
            JSON.stringify({ reply: "Plan bereit", plan: [
              { n: 1, action: "addNode", detail: "loadcsv" },
            ]}),
            "```",
          ].join("\n"),
          tool_calls: null,
        },
      }),
    })));
    await agent.send("weiter", "de");
    expect(agent.pendingPlan).toBe(true);
    // the fenced strips leave no fence text in the chat
    expect(agent.messages.map((m) => String(m.content)).join(" ")).not.toContain("```");
  });

  it("PROSE before a fenced plan card still parses the card (real-model record 2026-12-13)",
    async () => {
      const { useDesignOps } = await import("@/services/designOps");
      useDesignOps().register({
        addNode: async () => null, configureNode: async () => false,
        connectNode: async () => null, removeNode: async () => false,
        removeEdge: async () => false,
        getState: () => ({ nodes: [], edges: [], journal: [] }),
        getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
      } as any);
      const { UserStore } = await import("@/services/UserStore");
      const us = UserStore();
      vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
      us.$patch({ token: "t", key: "k" } as any);

      const { useAgent } = await import("@/services/agent");
      const agent = useAgent();
      vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({
          status: "ok", model: "m", provider: "p",
          message: {
            role: "assistant",
            content: [
              "Hier ist der ausgearbeitete Bauplan für deine Pipeline.",
              "```json",
              JSON.stringify({ reply: "Plan", plan: [
                { n: 1, action: "addNode", detail: "loadcsv" },
              ]}),
              "```",
            ].join("\n"),
            tool_calls: null,
          },
        }),
      })));
      await agent.send("weiter", "de");
      expect(agent.pendingPlan).toBe(true);
    }
  );

  it("PROSE around a bare (unfenced) plan card still parses it (real-model record 2026-12-13)",
    async () => {
      const { useDesignOps } = await import("@/services/designOps");
      useDesignOps().register({
        addNode: async () => null, configureNode: async () => false,
        connectNode: async () => null, removeNode: async () => false,
        removeEdge: async () => false,
        getState: () => ({ nodes: [], edges: [], journal: [] }),
        getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
      } as any);
      const { UserStore } = await import("@/services/UserStore");
      const us = UserStore();
      vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
      us.$patch({ token: "t", key: "k" } as any);

      const { useAgent } = await import("@/services/agent");
      const agent = useAgent();
      vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({
          status: "ok", model: "m", provider: "p",
          message: {
            role: "assistant",
            content: [
              "Hier ist der Bauplan für die gewünschte Auswertung:",
              "",
              JSON.stringify({ reply: "Plan", plan: [
                { n: 1, action: "addNode", detail: "loadcsv" },
              ]}),
            ].join("\n"),
            tool_calls: null,
          },
        }),
      })));
      await agent.send("weiter", "de");
      expect(agent.pendingPlan).toBe(true);
    }
  );

  it("prose + fenced ACTION envelope executes in the text fallback path",
    async () => {
      const { useDesignOps } = await import("@/services/designOps");
      useDesignOps().register({
        addNode: async () => "N1", configureNode: async () => true,
        connectNode: async () => null, removeNode: async () => false,
        removeEdge: async () => false,
        getState: () => ({ nodes: [], edges: [], journal: [] }),
        getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
      } as any);
      const { UserStore } = await import("@/services/UserStore");
      const us = UserStore();
      vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
      us.$patch({ token: "t", key: "k" } as any);

      const { useAgent } = await import("@/services/agent");
      const agent = useAgent();
      vi.stubGlobal("fetch", vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({
          status: "ok", model: "m", provider: "p",
          message: {
            role: "assistant",
            content:
              "Ich lege den Knoten an.\n```json\n" +
              JSON.stringify({ action: { tool: "addNode", arguments: { type: "loadcsv" } } }) +
              "\n```",
            tool_calls: null,
          },
        }),
      })));
      await agent.sendJsonFallback("lade die daten", "de");
      const toolMsgs = agent.messages.filter((m) => m.role === "tool");
      expect(toolMsgs.length).toBeGreaterThanOrEqual(1);
      expect(String(toolMsgs[0].content)).toContain('"id":"N1"');
      expect(String(toolMsgs[0].content)).not.toContain("ERROR");
    }
  );
});

describe("build stage retirement (the executor replaces model build turns)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("the planning run ends at the plan card — no build turns ride the wire",
    async () => {
      const { useDesignOps } = await import("@/services/designOps");
      useDesignOps().register({
        addNode: async () => "NX", configureNode: async () => true,
        connectNode: async () => null, removeNode: async () => false,
        removeEdge: async () => false,
        getState: () => ({ nodes: [], edges: [], journal: [] }),
        getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
      } as any);
      const { UserStore } = await import("@/services/UserStore");
      const us = UserStore();
      vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
      us.$patch({ token: "t", key: "k" } as any);

      const bodies: Array<any> = [];
      const { useAgent } = await import("@/services/agent");
      const agent = useAgent();

      // scripted model: plan card FIRST turn — the run must END there
      let round = 0;
      const finisher = vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({
          status: "ok", model: "m", provider: "p",
          message: { role: "assistant", content: "Fertig gebaut.", tool_calls: null },
        }),
      }));
      vi.stubGlobal("fetch", vi.fn(async (_u: any, init: any) => {
        round += 1;
        if (init)
          bodies.push(JSON.parse(String(init?.body ?? "{}")));
        if (round === 1) {
          return {
            ok: true, status: 200,
            json: async () => ({
              status: "ok", model: "m", provider: "p",
              message: {
                role: "assistant",
                content: JSON.stringify({
                  reply: "Plan steht",
                  plan: [
                    { n: 1, tool: "addNode", arguments: { type: "loadcsv", name: "LA" } },
                  ],
                }),
                tool_calls: null,
              },
            }),
          };
        }
        return finisher();
      }));

      await agent.send("plan", "de");
      // the card ended the run: the finisher relay was NEVER called
      expect(finisher).not.toHaveBeenCalled();
      expect(agent.pendingPlan).toBe(true);
      // the build stage text no longer exists (retired with the executor)
      expect(bodies.length).toBe(1);
    }
  );
});

describe("recap cards stay hidden and end the run (correction semantics)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("a re-presented plan card ends the run awaiting its chip; recaps stay hidden",
    async () => {
      const { useDesignOps } = await import("@/services/designOps");
      useDesignOps().register({
        addNode: async () => "NX", configureNode: async () => true,
        connectNode: async () => null, removeNode: async () => false,
        removeEdge: async () => false,
        getState: () => ({ nodes: [], edges: [], journal: [] }),
        getPreview: () => [], getCatalog: () => ({ classnames: [] }), getPorts: () => [],
      } as any);
      const { UserStore } = await import("@/services/UserStore");
      const us = UserStore();
      vi.spyOn(us as any, "jwtVerify").mockResolvedValue(true);
      us.$patch({ token: "t", key: "k" } as any);

      const { useAgent } = await import("@/services/agent");
      const agent = useAgent();
      let round = 0;
      const builder = vi.fn(async () => ({
        ok: true, status: 200,
        json: async () => ({
          status: "ok", model: "m", provider: "p",
          message: {
            role: "assistant",
            content: "", tool_calls: [
              { id: "b1", type: "function", function: { name: "addNode", arguments: '{"type":"loadcsv"}' } },
            ],
          },
        }),
      }));
      vi.stubGlobal("fetch", vi.fn(async () => {
        round += 1;
        const message = round === 1
          ? { role: "assistant", content: JSON.stringify({ reply: "Korrektur-Plan", plan: [{ n: 2, tool: "configureNode", arguments: { id: "N1", currents: { url: "/x.csv" } } }] }), tool_calls: null }
          : (builder(), { role: "assistant", content: "weiter", tool_calls: null });
        return {
          ok: true, status: 200,
          json: async () => ({ status: "ok", model: "m", provider: "p", message }),
        };
      }));
      await agent.send("korrigiere", "de");
      // the card ended the run: the builder relay NEVER fired
      expect(builder).not.toHaveBeenCalled();
      // the recap stays hidden — no visible duplicates
      const recaps = agent.messages.filter((m) => m.role === "assistant" && m.hidden && String(m.content).includes("Korrektur"));
      expect(recaps.length).toBe(0);
      expect(agent.messages.some((m) => m.role === "assistant" && !m.hidden && String(m.content).includes("Korrektur-Plan"))).toBe(true);
      // the card awaits its chip
      expect(agent.pendingPlan).toBe(true);
    }
  );
});

// loop guard end-to-end (change add-agent-loop-guard): oscillating writes
// that undo each other (A->B->A fingerprints) stop the run honestly
describe("oscillation loop guard (A->B->A)", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it("stops the run with the loopStop note when a fingerprint recurs", async () => {
    setActivePinia(createPinia());
    const { useDesignOps } = await import("@/services/designOps");
    // mutable mode option: configureNode flips it to the given value, so
    // equal -> not equal -> equal re-creates the first fingerprint
    const design = {
      nodes: [
        {
          id: "N1",
          classname: "selrows",
          options: [{ id: "mode", current: "equal" }],
        },
      ],
      edges: [] as any[],
      journal: [] as any[],
    };
    useDesignOps().register({
      addNode: async () => null,
      configureNode: async (_id: string, currents: any) => {
        (design.nodes[0].options[0] as any).current = currents.mode;
        return true;
      },
      connectNode: async () => null,
      removeNode: async () => true,
      removeEdge: async () => true,
      getState: () => ({ nodes: design.nodes, edges: design.edges, journal: design.journal }),
      getPreview: () => [],
      getCatalog: () => ({ classnames: [] }),
      getPorts: () => [],
    } as any);
    const { UserStore } = await import("@/services/UserStore");
    const userStore = UserStore();
    vi.spyOn(userStore as any, "jwtVerify").mockResolvedValue(true);
    userStore.$patch({ token: "t", key: "k" } as any);
    const { noteUrl } = await import("@/services/urlProvenance");
    noteUrl("https://x", "search");

    const { useAgent } = await import("@/services/agent");
    const agent = useAgent();
    agent.approvePlan(); // the oscillation guard, not the plan gate, is the subject here
    // single direct write allowed without a plan; writes run ONE per turn
    // (turn cap) so the oscillating pair spans two relay rounds
    const round1 = [
      { id: "1", type: "function", function: { name: "configureNode", arguments: '{"id":"N1","currents":{"mode":"not equal"}}' } },
    ];
    const round2 = [
      { id: "2", type: "function", function: { name: "configureNode", arguments: '{"id":"N1","currents":{"mode":"equal"}}' } },
    ];
    const seq = [
      { ok: true, status: 200, json: async () => ({ status: "ok", model: "m", provider: "p", message: { role: "assistant", content: "", tool_calls: round1 } }) },
      { ok: true, status: 200, json: async () => ({ status: "ok", model: "m", provider: "p", message: { role: "assistant", content: "", tool_calls: round2 } }) },
      { ok: true, status: 200, json: async () => ({ status: "ok", model: "m", provider: "p", message: { role: "assistant", content: "done", tool_calls: null } }) },
    ];
    let i = 0;
    vi.stubGlobal("fetch", vi.fn(async () => seq[Math.min(i++, seq.length - 1)]));
    await agent.send("konfiguriere", "de");
    const blob = agent.messages.map((m) => String(m.content)).join(" ");
    expect(blob).toContain(agentPrompts("de").texts.loopStop);
  });
});
