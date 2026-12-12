// story (agent assistance): the user's agent queries land in the data
// story as agentTasks — reset on app load / project erase / login (owner
// request 2026-12-12). Session-scoped on purpose: never persisted alone.
import { describe, it, expect, beforeEach } from "vitest";
import { createPinia, setActivePinia } from "pinia";

const { UserStore } = await import("@/services/UserStore");

describe("agentTasks in the data story", () => {
  beforeEach(() => setActivePinia(createPinia()));

  it("collects the queries in order, trimmed", () => {
    const store = UserStore();
    store.addAgentTask("load csv and plot");
    store.addAgentTask("  filter by stadtteil  ");
    store.addAgentTask(""); // ignored
    expect(store.getAgentTasks()).toEqual(["load csv and plot", "filter by stadtteil"]);
    expect(store.getStory().agentTasks).toEqual(["load csv and plot", "filter by stadtteil"]);
  });

  it("caps the list at 50 entries (story size bound)", () => {
    const store = UserStore();
    for (let i = 0; i < 55; i++) store.addAgentTask(`task ${i}`);
    const tasks = store.getAgentTasks();
    expect(tasks.length).toBe(50);
    expect(tasks[0]).toBe("task 5"); // oldest dropped
    expect(tasks.at(-1)).toBe("task 54");
  });

  it("clear() wipes the list (app load / logout boundary)", () => {
    const store = UserStore();
    store.addAgentTask("something");
    store.clear();
    expect(store.getAgentTasks()).toEqual([]);
  });

  it("resetAgentTasks() mirrors clear semantics for project erase", () => {
    const store = UserStore();
    store.addAgentTask("a");
    store.resetAgentTasks();
    expect(store.getAgentTasks()).toEqual([]);
  });

  it("clearStory() keeps the tasks (story fields only)", () => {
    const store = UserStore();
    store.addAgentTask("q1");
    store.clearStory();
    expect(store.getAgentTasks()).toEqual(["q1"]);
  });
});
