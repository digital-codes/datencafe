// csv node class, extends DcNode
// plain HTML table view (no chart library), with an empty state

import { DcNode } from "./DcNode"
import { SigPort } from "./DcNode"
import { DataSpecs } from "./DcNode"
import { NodeSpec } from '@/services/GlobalDefs';
import i18n from "@/i18n";

// escape user data before it goes into the table markup
function escapeHtml(value: any): string {
  const s = value === null || value === undefined ? "" : String(value);
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export class TablePlot extends DcNode {
  // properties
  static _display = true
  static _type = NodeSpec.TABLE
  private updCnt = 0
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"]
    const edges: string[] = ["d"]
    super(id, "tableplot", ports, edges)
    DcNode.print(TablePlot._type + " created") // no access to super._id etc here
  }
  // getters
  get type() { return TablePlot._type }
  get display() { return TablePlot._display }
  // methods
  async updated(msg: string, y?: any) {
    this.updCnt++
    const src = msg.split("-")[1]
    DcNode.print(src + " updated " + super.id + ": " + String(this.updCnt) + "..." + String(y))
    const dt = DcNode.providers.getDataById(src)
    const df = new DcNode.dfd.DataFrame(dt)
    const divId = DcNode.pre.PLOTPREFIX + super.id
    const target = await document.getElementById(divId)
    if ((target === undefined) || (target == null)) {
      throw (new Error("Invalid ID: " + String(divId)))
    }

    const cols = df.columnNames()
    if (cols.length == 0) {
      // explicit empty state for nodes without data
      target.innerHTML =
        "<p class='dfEmpty'>" + String(i18n.global.t("charts.table.empty")) + "</p>"
      await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
      return
    }

    // plain HTML table via dflib toArray(true) (header row included)
    const rows = df.toArray(true)

    let html = "<table class='dcDataTable'>"
    for (let r = 0; r < rows.length; r++) {
      if (r == 0) {
        // header row from toArray(true)
        html += "<thead><tr>"
        for (const c of rows[r]) {
          html += "<th>" + escapeHtml(c) + "</th>"
        }
        html += "</tr></thead>"
      } else {
        html += "<tr>"
        for (let c = 0; c < rows[r].length; c++) {
          const cell = rows[r][c]
          // numeric formatting parity with the former plotly table ('.3f')
          const text = typeof cell === "number"
            ? cell.toFixed(3)
            : escapeHtml(cell)
          html += "<td>" + text + "</td>"
        }
        html += "</tr>"
      }
    }
    html += "</table>"
    target.innerHTML = html

    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id)
  }
  msgOn(x: string, y: string) {
    // set event listener for signal 
    DcNode.print("msg ON for " + x + " on port " + y)
    super.messaging.on(x, (y: any) => { this.updated(x, y) })
    const sigs = this.signals
    if (sigs.find(s => s.signal == x) === undefined) {
      sigs.push({ signal: x, port: y } as SigPort)
    }
    this.signals = sigs
    DcNode.print("Signals now: " + JSON.stringify(this.signals))
  }
  msgOff(x: string) {
    // set event listener for signal 
    DcNode.print("msg OFF for " + x)
    super.messaging.off(x)
    const sigs = this.signals
    const idx = sigs.findIndex(s => s.signal == x)
    if (idx == -1) throw (new Error("Invalid signal"))
    sigs.splice(idx, 1)
    this.signals = sigs
    DcNode.print("Signals now: " + JSON.stringify(this.signals))
  }
  async getImage() {
    // plain HTML table: no canvas to export (whole-page export covers it)
    DcNode.print("Table view has no image export")
    return ""
  }
}
