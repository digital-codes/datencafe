// urlProvenance (add-url-provenance-guard): strict normalised exact-match
// registry for the agent's loader-URL gate. The critical negative: a known
// portal BASE url must never vouch for an invented path under it.

import { describe, it, expect, beforeEach } from "vitest";
import {
  noteUrl,
  isKnownUrl,
  extractUrls,
  normalizeUrl,
  resetProvenance,
  provenanceSize,
} from "@/services/urlProvenance";

describe("urlProvenance registry", () => {
  beforeEach(() => resetProvenance());

  it("matches after trim, punctuation, case and fragment normalisation", () => {
    expect(noteUrl(" https://Transparenz.Karlsruhe.de/ds/a/b/download/x.csv. ", "search")).toBe(true);
    expect(isKnownUrl("https://transparenz.karlsruhe.de/ds/a/b/download/x.csv")).toBe(true);
    expect(isKnownUrl("https://transparenz.karlsruhe.de/ds/a/b/download/x.csv#frag")).toBe(true);
  });

  it("a known portal base does NOT vouch for an invented path under it", () => {
    noteUrl("https://transparenz.karlsruhe.de", "catalogue");
    expect(isKnownUrl("https://transparenz.karlsruhe.de")).toBe(true);
    expect(
      isKnownUrl("https://transparenz.karlsruhe.de/dataset/00000000-0000-0000-0000-000000000000/resource/11111111-1111-1111-1111-111111111111/download/altersstruktur.csv")
    ).toBe(false);
  });

  it("query strings compare verbatim; empty path collapses", () => {
    noteUrl("https://a.de/x?a=1#frag", "user");
    expect(isKnownUrl("https://a.de/x?a=1")).toBe(true);
    expect(isKnownUrl("https://a.de/x?a=2")).toBe(false);
    noteUrl("https://h.de/", "catalogue");
    expect(isKnownUrl("https://h.de")).toBe(true);
  });

  it("refuses non-http and garbage values", () => {
    expect(noteUrl("ftp://a.de/x", "user")).toBe(false);
    expect(noteUrl("/data/local.csv", "user")).toBe(false);
    expect(noteUrl("not a url", "user")).toBe(false);
    expect(isKnownUrl("ftp://a.de/x")).toBe(false);
    expect(provenanceSize()).toBe(0);
  });

  it("search entries evict FIFO at the cap; user entries stay sticky", () => {
    noteUrl("https://user.example.de/mine.csv", "user");
    for (let i = 0; i < 600; i++) noteUrl(`https://s.example.de/r/${i}.csv`, "search");
    expect(isKnownUrl("https://s.example.de/r/599.csv")).toBe(true);
    expect(isKnownUrl("https://s.example.de/r/0.csv")).toBe(false);
    expect(isKnownUrl("https://user.example.de/mine.csv")).toBe(true);
  });

  it("a sticky source is never downgraded to search", () => {
    noteUrl("https://a.de/keep.csv", "user");
    noteUrl("https://a.de/keep.csv", "search");
    for (let i = 0; i < 600; i++) noteUrl(`https://s.example.de/r/${i}.csv`, "search");
    expect(isKnownUrl("https://a.de/keep.csv")).toBe(true);
  });
});

describe("urlProvenance url extraction from chat text", () => {
  beforeEach(() => resetProvenance());

  it("harvests URLs and strips trailing punctuation and wrappers", () => {
    const urls = extractUrls(
      "lade mal https://a.de/x.csv, oder https://transparenz.karlsruhe.de/ds/y (https://b.de/z) und <https://c.de/q>."
    );
    expect(urls).toEqual([
      "https://a.de/x.csv",
      "https://transparenz.karlsruhe.de/ds/y",
      "https://b.de/z",
      "https://c.de/q",
    ]);
  });

  it("a dangling markdown closer does not become part of the URL", () => {
    expect(extractUrls("(https://b.de/y).")).toEqual(["https://b.de/y"]);
  });

  it("extracted user URLs are noteable and known", () => {
    const [first] = extractUrls("hier: https://user.example.de/daten.csv!");
    noteUrl(first, "user");
    expect(isKnownUrl(first)).toBe(true);
  });

  it("normalizeUrl stays null-faithful for non-http input", () => {
    expect(normalizeUrl("/data/local.csv")).toBeNull();
    expect(normalizeUrl("https://ok.de/x")).not.toBeNull();
  });
});
