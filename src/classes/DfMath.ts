// proc node class, extends DcNode: DfOps (catalog entry "dfmath") —
// pandas-flavoured derived columns on one dataframe input:
//   df["amount_div_area"] = df["amount"] / df["area"]   (two columns)
//   df["price_mul_2"]      = df["price"] * 2            (column + scalar)
//   df["price"]            = df["price"].round()        (conversion, in place)
// Three configurable operation lines, each with a primary column and an
// OPTIONAL second column (empty choice): second column set -> two-column
// operator line, otherwise single-column scalar math or conversion.
// Lines start idle/applied with typical, useful proposal defaults
// (owner change add-dfops-pandas-style, compact widget revision).

import { DcNode } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import { DelayTimer } from "@/services/DelayTimer"
import { DATA_DFMATH_PREVIEW_ROWS, DATA_DFMATH_UPDATE_DELAY_MS } from "@/services/generatedConstants";
import { StorageTypes } from "@/services/GlobalDefs";
import type { Row } from "dflib";
import { DataSpecs } from "./DcNode"

// numeric dflib ctypes (same set as the combine finger used)
const NUMERIC = ["int32", "float32"]

// empty choice of the optional second-column select
const COL2_NONE = "(none)"

// numeric conversion set ("off" = not a conversion line)
const CONVERSIONS = ["off", "to-number", "to-string", "round", "floor", "ceil"]

function numOrNaN(v: any): number {
  if (typeof v === "number") return v
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v)
    return isNaN(n) ? NaN : n
  }
  return NaN
}

// strict numeric-string parse: ""/whitespace is missing, not zero
function parseNum(v: unknown): number {
  if (typeof v === "number") return v
  const s = String(v ?? "").trim()
  if (s === "") return NaN
  return Number(s)
}

interface LineCfg {
  col: string
  col2: string
  op: string
  scalar: string
  conv: string
  target: string
}

export class DfOps extends DcNode {
  // properties
  static _type = NodeSpec.PROC
  static _display = false
  // recursion guard for the one-shot re-run after a rebuild with restored
  // saved selections (import path, combine-node idiom)
  private rerunning = false

  // constructor
  constructor(id: string, typeInfo: any) {
    const ports: string[] = ["A"]
    const edges: string[] = ["d"]
    super(id, "dfmath", ports, edges, { pop: "mixed", options: [] })
    DcNode.print(DfOps._type + " created")
    DcNode.providers.add(this.id)
  }
  // getters/setters
  get type() { return DfOps._type }
  get display() { return DfOps._display }
  // methods
  async configure(optionString: string) {
    // cold-start: option blocks build on the first data update; if the user
    // beats that (configures before any UPD arrived), rebuild first and let
    // the popover reopen with proposals — the incoming currents cannot map
    // onto an empty schema
    if (Array.isArray(this.config.options) && this.config.options.length === 0) {
      if (this.signals.length >= 1) {
        this.rerunning = true
        try {
          await this.updated(this.signals[0].signal)
        } finally {
          this.rerunning = false
        }
        return
      }
    }
    const options = JSON.parse(optionString)
    const prevLines = this.readLinesSafe()
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = options[i]
    }
    this.trackPrefills(prevLines)
    if (this.signals.length < 1) {
      // defer: keep the staged choices until the input attaches
      return
    }
    this.updated(this.signals[0].signal)
  }

  // target-name prefill rule (design 3a): while a line's target still holds
  // the name the system would have generated for the previous operand state
  // (or is empty), it regenerates from the new operands; a user-typed name
  // is never overwritten.
  private trackPrefills(prevLines: Array<LineCfg | null>): void {
    for (const i of [1, 2, 3]) {
      const target = this.config.options.find((o: any) => o.id === `line${i}_target`)
      if (!target) continue
      const prev = prevLines[i - 1]
      const cur = this.readLinesSafe()[i - 1]
      if (!cur) continue
      const now = String(target.current ?? "").trim()
      const prevAuto = prev ? autoName(prev) : ""
      if (now === "" || (prev && now === prevAuto)) {
        target.current = autoName(cur)
      }
    }
  }
  // ---------------------------------------------------------
  async updated(msg: string, y?: any) {
    DcNode.print("Update for " + msg + ", " + this.id + ", " + JSON.stringify(this.signals))
    const sigA = this.signals.find(s => s.port == "A")
    if (sigA == undefined) {
      DcNode.print("Update. Too few sources for " + this.id)
      return
    }
    if (!DcNode.providers.hasData(sigA.signal.split("-")[1])) {
      DcNode.print("No data port A")
      return
    }
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1])
    const dfA = await new DcNode.dfd.DataFrame(dtA)

    // schema-driven config rebuild: option blocks per line with column
    // lists from the current input; stored selections merge over it
    const storedOptions = this.config
      .options as Array<{ id: string; current?: unknown }>
    const specs: DataSpecs[] = [
      { port: "A", columns: dfA.columnNames(), types: DcNode.dfd.ctypes(dfA) },
    ]
    if (this.specs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs
      await this.rebuildConfig(dfA, storedOptions)
      // import path: with restored saved selections the operation can run
      // at once — one re-run (the rebuild branch otherwise cancels and the
      // set pipeline would stay uncomputed, combine-node idiom)
      if (
        Array.isArray(storedOptions) &&
        storedOptions.length > 0 &&
        !this.rerunning
      ) {
        this.rerunning = true
        try {
          await this.updated(msg)
        } finally {
          this.rerunning = false
        }
        return
      }
      DcNode.print("New config. cancel update")
      return
    }

    // ---- evaluation: three lines in order, against the working frame
    const lines = this.readLines()
    let outCols = [...dfA.columnNames()]
    let outVals: any[][] = outCols.map((c) => [
      ...dfA.column(c).values as unknown[],
    ])
    const ensureCol = (name: string) => {
      if (!outCols.includes(name)) {
        outCols.push(name)
        outVals.push(new Array(dfA.count()).fill(undefined))
      }
      return outCols.indexOf(name)
    }
    let seriesCounter = 0
    let anyActive = false
    for (const line of lines) {
      // lines 2/3 may park the line via the empty primary choice
      if (!line.col || line.col === COL2_NONE) continue
      if (!outCols.includes(line.col)) continue
      const colIdx = outCols.indexOf(line.col)
      const twoCol = line.col2 !== "" && line.col2 !== COL2_NONE && outCols.includes(line.col2)
      if (twoCol) {
        const col2Idx = outCols.indexOf(line.col2)
        const av = (outVals[colIdx] as any[]).map(numOrNaN)
        const bv = (outVals[col2Idx] as any[]).map(numOrNaN)
        const calc = (x: number, yv: number): number => {
          switch (line.op) {
            case "+": return x + yv
            case "-": return x - yv
            case "*": return x * yv
            case "/": return yv === 0 ? NaN : x / yv // x/0 -> NaN
            default: return NaN
          }
        }
        const name = line.target || autoName(line)
        const idx = ensureCol(dedupe(outCols, name, seriesCounter++))
        outVals[idx] = av.map((x, i) => calc(x, bv[i]))
        anyActive = true
      } else if (line.conv !== "off") {
        // single-column conversion: the result goes to its own column —
        // original columns always pass through unmodified (owner rule)
        const src = outVals[colIdx] as any[]
        let res: any[]
        switch (line.conv) {
          case "to-number": res = src.map(parseNum); break
          case "to-string": res = src.map((v) =>
            typeof v === "number" && Number.isFinite(v) ? String(v) : v); break
          case "round": res = src.map((v) => { const n = numOrNaN(v); return isNaN(n) ? n : Math.round(n) }); break
          case "floor": res = src.map((v) => { const n = numOrNaN(v); return isNaN(n) ? n : Math.floor(n) }); break
          case "ceil": res = src.map((v) => { const n = numOrNaN(v); return isNaN(n) ? n : Math.ceil(n) }); break
          default: continue
        }
        const name = line.target || autoName(line)
        const idx = outCols.includes(name) && name !== line.col
          ? outCols.indexOf(name)
          : ensureCol(dedupe(outCols, name, seriesCounter++))
        outVals[idx] = res
        anyActive = true
      } else if (String(line.scalar).trim() !== "") {
        const s = parseNum(line.scalar)
        if (isNaN(s)) {
          DcNode.print("Scalar not numeric, line skipped")
          continue
        }
        const av = (outVals[colIdx] as any[]).map(numOrNaN)
        const calc = (x: number): number => {
          switch (line.op) {
            case "+": return x + s
            case "-": return x - s
            case "*": return x * s
            case "/": return s === 0 ? NaN : x / s
            default: return NaN
          }
        }
        const name = line.target || autoName(line)
        const idx = ensureCol(dedupe(outCols, name, seriesCounter++))
        outVals[idx] = av.map(calc)
        anyActive = true
      }
    }
    if (!anyActive) {
      DcNode.print("Nothing configured")
      return
    }
    const rowList: Row[] = []
    for (let i = 0; i < dfA.count(); i++) {
      const row: Row = {}
      for (let j = 0; j < outCols.length; j++) {
        row[outCols[j]] = outVals[j][i]
      }
      rowList.push(row)
    }
    const df = new DcNode.dfd.DataFrame(rowList, outCols)
    // put data into store then send message
    const meta = await DcNode.providers.getMeta(this.id)
    meta.storagetype = StorageTypes.DATAFRAME
    await DcNode.providers.update(this.id, DcNode.dfd.toJSON(df), meta)
    await DelayTimer(20)
    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
    await this.messaging.emit(DcNode.signals.UPDPREFIX as string + this.id)
  }

  // ---------------------------------------------------------
  // config build: three line blocks, fixed option order (the popover
  // payload references options by index)
  private async rebuildConfig(
    dfA: any,
    storedOptions: Array<{ id: string; current?: unknown }> | undefined
  ): Promise<void> {
    const cols = dfA.columnNames()
    const types = DcNode.dfd.ctypes(dfA)
    const numeric = cols.filter((c: string, i: number) => NUMERIC.includes(types[i]))
    const ints = cols.filter((c: string, i: number) => types[i] === "int32")
    const floats = cols.filter((c: string, i: number) => types[i] === "float32")
    const strings = cols.filter((c: string, i: number) => types[i] === "string")
    const sparse = dfA.toJSON(true) as Row[]
    const options: any[] = []
    for (const i of [1, 2, 3]) {
      const p = this.proposal(i, { numeric, ints, floats, strings, sparse, cols })
      // line 1 needs a mandatory primary column; lines 2/3 may park the
      // whole line via the empty choice (owner rule: 1..3 operations)
      const colChoices = i === 1 ? cols : [COL2_NONE, ...cols]
      options.push(
        {
          id: `line${i}_col`, type: "string", label: `Line ${i} column`,
          select: true, value: colChoices, current: p.col,
        },
        {
          id: `line${i}_col2`, type: "string", label: `Line ${i} second column (optional)`,
          select: true, value: [COL2_NONE, ...cols], current: p.col2,
        },
        {
          id: `line${i}_op`, type: "string", label: `Line ${i} operator`,
          select: true, value: ["+", "-", "*", "/"], current: p.op,
        },
        {
          id: `line${i}_scalar`, type: "number", label: `Line ${i} scalar (single column)`,
          select: false, current: p.scalar,
        },
        {
          id: `line${i}_conv`, type: "string", label: `Line ${i} conversion (single column)`,
          select: true, value: CONVERSIONS, current: p.conv,
        },
        {
          id: `line${i}_target`, type: "string", label: `Line ${i} result column`,
          select: false, current: p.target,
        },
      )
    }
    // merge surviving saved selections after the rebuild — only
    // still-existing options keep their stored current
    this.restoreCurrents(storedOptions, options);
    const config = this.config
    config.pop = "mixed"
    config.options = options
    this.config = config
  }

  // typical, useful default for line i (prefills; user-editable later)
  private proposal(
    i: number,
    ctx: {
      numeric: string[]
      ints: string[]
      floats: string[]
      strings: string[]
      sparse: Row[]
      cols: string[]
    }
  ): LineCfg {
    const idle: LineCfg = {
      col: i === 1 ? (ctx.cols[0] ?? "") : COL2_NONE, col2: COL2_NONE, op: "/",
      scalar: "", conv: "off", target: "",
    }
    if (i === 1) {
      if (ctx.numeric.length < 2) return idle
      const a = ctx.numeric[0], b = ctx.numeric[1]
      return { col: a, col2: b, op: "/", scalar: "", conv: "off", target: `${a}_div_${b}` }
    }
    if (i === 2) {
      if (ctx.numeric.length === 0) return idle
      const a = ctx.numeric[0]
      return { col: a, col2: COL2_NONE, op: "*", scalar: "2", conv: "off", target: `${a}_mul_2` }
    }
    // line 3: single-column conversion — integer columns never propose
    // round/floor/ceil (owner rule)
    const looksNumeric = (col: string): boolean => {
      const vals = (ctx.sparse as any[]).slice(0, DATA_DFMATH_PREVIEW_ROWS)
        .map((r) => r[col])
        .filter((v) => v !== undefined && v !== null && String(v).trim() !== "")
      if (vals.length === 0) return false
      return vals.every((v) => !isNaN(Number(String(v).trim())))
    }
    const parseCol = ctx.strings.find(looksNumeric)
    if (parseCol) {
      return { col: parseCol, col2: COL2_NONE, op: "/", scalar: "", conv: "to-number", target: `${parseCol}_num` }
    }
    if (ctx.floats.length > 0) {
      // float shaping is the useful dtype fix (e.g. rounded counts)
      return { col: ctx.floats[0], col2: COL2_NONE, op: "/", scalar: "", conv: "round", target: `${ctx.floats[0]}_round` }
    }
    if (ctx.ints.length > 0) {
      return { col: ctx.ints[0], col2: COL2_NONE, op: "/", scalar: "", conv: "to-string", target: `${ctx.ints[0]}_str` }
    }
    return idle
  }

  // read the three line configs from the option list
  private readLinesSafe(): Array<LineCfg | null> {
    if (!Array.isArray(this.config.options) || this.config.options.length === 0)
      return [null, null, null]
    return this.readLines()
  }

  private readLines(): LineCfg[] {
    const opt = (id: string): any => this.config.options.find((o: any) => o.id === id)
    return [1, 2, 3].map((i) => ({
      col: String(opt(`line${i}_col`)?.current ?? ""),
      col2: String(opt(`line${i}_col2`)?.current ?? COL2_NONE),
      op: String(opt(`line${i}_op`)?.current ?? "/"),
      scalar: String(opt(`line${i}_scalar`)?.current ?? ""),
      conv: String(opt(`line${i}_conv`)?.current ?? "off"),
      target: String(opt(`line${i}_target`)?.current ?? "").trim(),
    }))
  }

  // optional per-class hook (WorkFlow configNode, LoadExcel pattern): the
  // schema-aware option blocks must exist BEFORE the config popover opens —
  // an upstream burst may have published before the signal attached
  async prepareOptions(_options: any[]): Promise<void> {
    if (Array.isArray(this.config.options) && this.config.options.length > 0) {
      return
    }
    const sigA = this.signals.find(s => s.port == "A")
    if (sigA == undefined) return
    if (!DcNode.providers.hasData(sigA.signal.split("-")[1])) return
    const dtA = await DcNode.providers.getDataById(sigA.signal.split("-")[1])
    const dfA = await new DcNode.dfd.DataFrame(dtA)
    await this.rebuildConfig(dfA, [])
  }

  msgOn(x: string, y: string) {
    this.listenSignal(x, y);
    // cold-start: build the schema-aware option blocks on the first
    // opportunity — an import may attach the signal AFTER the upstream
    // published, so the next tick could be far away (generator period)
    if (Array.isArray(this.config.options) && this.config.options.length === 0) {
      setTimeout(() => { void this.updated(String(x)); }, DATA_DFMATH_UPDATE_DELAY_MS);
    }
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
}

// operand-derived target name for a line (prefill rule): conversions get
// their own result column — originals pass through unmodified. The name is
// computed from the line's operands ONLY (never from a stored target) so
// the prefill tracking can regenerate it.
function autoName(line: LineCfg): string {
  if (line.conv !== "off") {
    const frag: Record<string, string> = {
      "to-number": "num", "to-string": "str",
      "round": "round", "floor": "floor", "ceil": "ceil",
    }
    return `${line.col}_${frag[line.conv] ?? "conv"}`
  }
  if (line.col2 !== "" && line.col2 !== COL2_NONE)
    return `${line.col}_${opName(line.op)}_${line.col2}`
  if (String(line.scalar).trim() !== "")
    return `${line.col}_${opName(line.op)}_${line.scalar}`
  return line.col
}

// operator symbol -> name fragment for target prefill
function opName(op: string): string {
  switch (op) {
    case "+": return "add"
    case "-": return "sub"
    case "*": return "mul"
    case "/": return "div"
    default: return "op"
  }
}

// collision-safe column name (combine pushSeries suffix idiom)
function dedupe(outCols: string[], name: string, counter: number): string {
  if (!outCols.includes(name)) return name
  return `${name}_${counter}`
}
