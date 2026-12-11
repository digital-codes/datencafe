// csv node class, extends DcNode

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { DataSpecs, pickNumericCol, normConfigValue } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
// echarts adapter + tile config
import { chart, ChartHandle, ChartTileConfig, histogramBins, histogramBinTick, buildHistogramSeries } from "@/services/echarts";
import i18n from "@/i18n";
import histoTile from "@/assets/charts/histogram.json";

const tileConfig = histoTile as unknown as ChartTileConfig;

export class HistoPlot extends DcNode {
  // properties
  private updCnt = 0;
  static _display = true;
  static _type = NodeSpec.CHART; //"chart"
  private plot: ChartHandle | null = null;
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"];
    const edges: string[] = ["d"];
    super(id, "histoplot", ports, edges);
    DcNode.print(HistoPlot._type + " created"); // no access to super._id etc here
  }
  // getters/setters
  get type() {
    return HistoPlot._type;
  }
  get display() {
    return HistoPlot._display;
  }
  // methods
  // --------------------------------------------------
  async configure(optionString: string) {
    // we know the config structure here, so can just use the index
    const options = JSON.parse(optionString);
    for (let i = 0; i < this.config.options.length; i++) {
      this.config.options[i].current = normConfigValue(options[i]);
      DcNode.print("Set option:" + options[i]);
    }
    if (this.signals.length < 1) {
      // configuration still active for later updates
      this.configured = true;
      return;
    }
    // just use first signal to trigger an update
    const src = this.signals[0].signal.split("-")[1];
    DcNode.print("Updating from:" + src);
    this.configured = true;
    await this.draw(src)
  }
  // --------------------------------------------------
  async updated(msg: string, y?: any) {
    this.updCnt++;
    const src = msg.split("-")[1];
    DcNode.print(
      src +
      " updated " +
      this.id +
      ": " +
      String(this.updCnt) +
      "..." +
      String(y)
    );
    const dt = DcNode.providers.getDataById(src);
    const df = new DcNode.dfd.DataFrame(dt);
    // pick first column as x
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
      // set new config, default pick first column as x
      // -------
      // set config from columns
      const storedOptions = this.config?.options as any[];
      const config = this.config;
      config.pop = "mixed";
      config.options = [
        {
          id: "xaxis",
          type: "string",
          label: "X-Axis",
          select: true,
          value: cols,
          current: cols[cols.length - 1],
        },
      ];
      // restore currents from a configuration loaded from the store
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
    }
    // draw
    await this.draw(src);
  }
  // ------- do the drawing
  private async draw(src: string) {
    const dt = DcNode.providers.getDataById(src);
// draw guard: no data yet (edge wired before the source ran) or an
    // empty frame — leave the current chart as-is instead of throwing
    if (!dt) {
      DcNode.print("No data on " + this.id + ", skipping draw");
      return;
    }
    const df = new DcNode.dfd.DataFrame(dt);
    const divId = DcNode.pre.PLOTPREFIX + this.id;
    const target = document.getElementById(divId);
    if (target === undefined || target == null) {
      throw new Error("Invalid ID: " + String(divId));
    }
    // visualization nodes stay empty until configured (popover or stored config)
    if (this.awaitConfiguration(target)) {
      return;
    }

    // check if we have the xaxis configured
    const xConfig = this.config.options.find(
      (option: any) => option.id == "xaxis"
    );
    const cols = df.columnNames();
    let xCol = cols[cols.length - 1]; // will become variable
    if (xConfig !== undefined && xConfig.current != "") {
      xCol = xConfig.current;
    }
    let xIdx = cols.findIndex((name: string) => name == xCol);
    const selected = xIdx;
    // histogram needs numbers: fall back from a text selection
    xIdx = pickNumericCol(DcNode.dfd.ctypes(df), xIdx);
    // keep popover + axis labels on the actually rendered column
    if (xConfig !== undefined && selected !== xIdx) {
      const config = this.config;
      xConfig.current = cols[xIdx];
      this.config = config;
    }
    const X = df.column(cols[xIdx]).values;
    // histogram = binned bar series (adapter binning: Freedman-Diaconis,
    // Sturges fallback; empty input -> empty chart, single value -> 1 bin)
    const numeric = X.filter((v: any) => typeof v === "number" && !isNaN(v));
    const bins = histogramBins(numeric);
    const series = [buildHistogramSeries(cols[xIdx], bins)];

    const option = {
      title: { text: i18n.global.t(tileConfig.titleKey), left: "center" },
      // full bin range for each bar, e.g. "[23.40, 24.50): 5"
      tooltip: {
        trigger: tileConfig.tooltip,
        formatter: (p: any) =>
          Array.isArray(p.data) ? `${p.data[2]}: ${p.data[1]}` : String(p.value),
      },
      legend: { bottom: 0, type: "scroll" },
      grid: { left: "10%", right: "5%", top: "15%", bottom: "15%", containLabel: true },
      xAxis: {
        type: "category",
        name: cols[xIdx],
        // middle-anchored name stays inside the grid (no right-edge clipping)
        nameLocation: "middle",
        nameGap: 28,
        axisLabel: { hideOverlap: true },
        data: bins.map(histogramBinTick),
      },
      yAxis: { type: "value", name: i18n.global.t(tileConfig.ylabelKey) },
      series,
    };

    if (this.plot === null) {
      target.innerHTML = ""; // remove placeholder
    }
    this.plot = chart(target);
    this.plot.setOption(option);
    this.plot.resize();

    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
  }
  msgOn(x: string, y: string) {
    // set event listener for signal
    DcNode.print("msg ON for " + x + " on port " + y);
    super.messaging.on(x, (y: any) => {
      this.updated(x, y);
    });
    const sigs = this.signals;
    if (sigs.find((s) => s.signal == x) === undefined) {
      sigs.push({ signal: x, port: y } as SigPort);
    }
    this.signals = sigs;
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
  }
  msgOff(x: string) {
    // set event listener for signal
    DcNode.print("msg OFF for " + x);
    super.messaging.off(x);
    const sigs = this.signals;
    const idx = sigs.findIndex((s) => s.signal == x);
    if (idx == -1) throw new Error("Invalid signal");
    sigs.splice(idx, 1);
    this.signals = sigs;
    DcNode.print("Signals now: " + JSON.stringify(this.signals));
  }
  async getImage() {
    if (this.plot == null) {
      DcNode.print("Empty plot");
      return "";
    }
    return this.plot.getDataURL({ type: "png", pixelRatio: 2 });
  }
}
