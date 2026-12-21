// tests for the plan-card try chip (add-try-plan-and-loader-label): both
// chips flip the SAME write gate; the try flag only marks the flavor, and
// the prompts teach the canvas-review mode.

import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

setActivePinia(createPinia());
const { useAgent } = await import("@/services/agent");
const { agentPrompts } = await import("@/services/agentPrompts");

describe("plan try chip (same gate, different flavor)", () => {
  beforeEach(() => {
    useAgent().reset();
  });

  it("tryApprove flips the same gate and marks the flavor", () => {
    const agent = useAgent();
    agent.$patch({ pendingPlan: true, planApproved: false } as any);
    agent.tryApprove();
    expect(agent.planApproved).toBe(true);
    expect(agent.pendingPlan).toBe(false);
    expect((agent as any).tryApproved).toBe(true);
    // and the plain chip still marks itself
    agent.reset();
    agent.$patch({ pendingPlan: true, planApproved: false } as any);
    agent.approvePlan();
    expect(agent.planApproved).toBe(true);
    expect((agent as any).tryApproved).toBe(false);
  });

  it("reset clears the try flag with the rest of the session", () => {
    const agent = useAgent();
    agent.tryApprove();
    agent.reset();
    expect((agent as any).tryApproved).toBe(false);
    expect(agent.planApproved).toBe(false);
  });

  it("prompts teach the chips + canvas-review mode in the plan stage (English model surface)", () => {
    for (const loc of ["en", "de"] as const) {
      const plan = agentPrompts(loc).stages.plan;
      // single-language English model surface for both locales
      expect(plan).toContain("approve");
      expect(plan).toContain("try it on the canvas");
      expect(plan).toContain("canvas");
      expect(plan).toContain("arguments");
    }
  });
});
