// proc node class, extends DcNode
// bag of words: joins all values of the selected text column into ONE corpus
// string, tokenizes case-insensitively (unicode-letter aware, so umlauts
// survive; punctuation splits; digits stay inside letter runs) and publishes
// the corpus-wide word/count table (word, count) sorted by descending count.
// Port B is an OPTIONAL stopword input: one stopword per row of its first
// column — matching tokens (same normalization) are removed from the bag.

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
import { DataSpecs } from "./DcNode";
import { DelayTimer } from "@/services/DelayTimer"
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";

const TEXT_COLUMN_ID = "textcol";

// token runs of unicode letters + digits: diacritics (ä, ö, é …) are letters,
// commas/punctuation split, digits inside a run stay attached
const TOKEN_RE = /[\p{L}\p{N}]+/gu;

export class BagOfWords extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  private updCnt = 0
  // recursion guard for the one-shot re-run after a rebuild with restored
  // saved selections (import path, AggValues contract)
  private rerunning = false
  static _display = false
  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ['A', 'B']
    const edges: string[] = ['d']
    super(id, "bagofwords", ports, edges)
    DcNode.print(BagOfWords._type + " created") // no access to super._id etc here
    // add to providers
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return BagOfWords._type }
  get display() { return BagOfWords._display }
  // methods
  // --------------------------------------------------
  async configure(optionString: string) {
    // we know the config structure here, so can just use the index
    const options = JSON.parse(optionString);
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i];
      DcNode.print("Set option:" + options[i]);
    }
    if (this.signals.length < 1) {
      // defer: keep the staged choices until the input attaches
      return;
    }
    // just use first signal to trigger an update
    DcNode.print("Updating with:" + this.signals[0].signal)
    this.updated(this.signals[0].signal)
  }
  // --------------------------------------------------
  async updated(msg: string, y?: any) {
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>
    this.updCnt++;
    DcNode.print("Update for " + msg + ", " + this.id + "," + JSON.stringify(this.signals))
    // check ports: A (corpus) is required, B (stopwords) is optional
    const sigA = this.signals.find((s: SigPort) => s.port === "A");
    if (!sigA) {
      DcNode.print("Update. No corpus source (A) for " + this.id)
      // defer: keep the stored options until the input attaches
      return
    }
    const src = sigA.signal.split("-")[1];
    if (!(await DcNode.providers.exists(src))) {
      // corpus source not loaded yet (e.g. a stopword update arrived first)
      DcNode.print("Corpus source has no data yet for " + this.id)
      return
    }
    const dt = await DcNode.providers.getDataById(src);
    const df = await new DcNode.dfd.DataFrame(dt);
    const cols = df.columnNames();
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: cols,
        types: DcNode.dfd.ctypes(df),
      },
    ];
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs;
      // -------
      // set config from columns: one select for the corpus text column
      const config = this.config;
      config.pop = "mixed";
      config.options = [
        {
          id: TEXT_COLUMN_ID,
          type: "string",
          label: "Text column",
          select: true,
          value: cols.slice(),
          current: cols[0] ?? "",
        },
      ];
      // merge the saved choices after the rebuild — kept only when the
      // column still exists and the value is in the (new) option list
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
      // import path: with the saved selection restored the operation can run
      // at once (AggValues one-shot re-run contract)
      if (
        Array.isArray(storedOptions) &&
        storedOptions.length > 0 &&
        !this.rerunning
      ) {
        this.rerunning = true;
        try {
          await this.updated(msg)
        } finally {
          this.rerunning = false
        }
      }
      // we're done
      DcNode.print("New config. cancel update")
      return
    }

    // corpus column: current selection when still valid, else first column
    const colOpt = (this.config.options as Array<any>).find(
      (o: any) => o.id === TEXT_COLUMN_ID
    );
    const known = new Set(cols);
    let textCol = colOpt && known.has(String(colOpt.current))
      ? String(colOpt.current)
      : cols[0];
    if (textCol === undefined) {
      // no columns at all: loud empty output
      await this.publish(this.emptyFrame());
      return;
    }

    // ONE corpus from the input lines (owner emphasis) — joining with \n
    // keeps tokens from spanning line borders
    const values = df.column(textCol).values as any[];
    const corpus = values
      .filter((v) => v !== null && v !== undefined)
      .map((v) => String(v))
      .join("\n");

    // corpus-wide counting, first-appearance order inside equal counts
    const counts = new Map<string, number>();
    for (const m of corpus.toLowerCase().matchAll(TOKEN_RE)) {
      const word = m[0];
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }

    // optional stopword input (port B): one stopword per row of the first
    // column, normalized with the same tokenizer, then removed from the bag.
    // Source resolution prefers the triggering message (robust against a
    // stale second port-B booking), else the booked port-B signal.
    const sigB = this.signals.find((s: SigPort) => s.port === "B");
    if (sigB) {
      const trigger = this.signals.find((s: SigPort) => s.signal === msg);
      const stopSrc = (trigger && trigger.port === "B"
        ? msg
        : sigB.signal
      ).split("-")[1];
      if (await DcNode.providers.exists(stopSrc)) {
        try {
          const stopDt = await DcNode.providers.getDataById(stopSrc);
          const stopDf = await new DcNode.dfd.DataFrame(stopDt);
          const stopCols = stopDf.columnNames();
          if (stopCols.length > 0) {
            const stopValues = stopDf.column(stopCols[0]).values as any[];
            const stopTokens = new Set<string>();
            for (const v of stopValues) {
              if (v === null || v === undefined) continue;
              for (const m of String(v).toLowerCase().matchAll(TOKEN_RE)) {
                stopTokens.add(m[0]);
              }
            }
            for (const w of stopTokens) {
              counts.delete(w);
            }
          }
        } catch (e) {
          // an unreadable stopword input must never break the bag
          DcNode.print("Stopword input unreadable for " + this.id + ": " + String(e));
        }
      }
    }
    const rows: Row[] = [...counts.entries()]
      .sort((a, b) => b[1] - a[1]) // stable sort: ties keep first appearance
      .map(([word, count]) => ({ word, count }))
    await this.publish(new DcNode.dfd.DataFrame(rows, ["word", "count"]));
  }
  // ------------
  private emptyFrame() {
    return new DcNode.dfd.DataFrame([], ["word", "count"]);
  }
  // ------------
  private async publish(df: any) {
    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(df), meta)
    await DelayTimer(20)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
  }
  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
}
