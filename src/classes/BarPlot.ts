// csv node class, extends DcNode

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { DataSpecs, normConfigValue } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
// echarts adapter + tile config
import { chart, ChartHandle, ChartTileConfig } from "@/services/echarts";
import i18n from "@/i18n";
import barTile from "@/assets/charts/bar.json";

const tileConfig = barTile as unknown as ChartTileConfig;

export class BarPlot extends DcNode {
  // properties
  static _display = true;
  static _type = NodeSpec.CHART;
  private updCnt = 0;
  private plot: ChartHandle | null = null;
  // constructor
  constructor(id: string, typeInfo: any) {
    // although we need to call this first,
    // the super elements will be initialized later
    // access to super properties in the derived constructor
    // may result in "undefined" ...
    const ports: string[] = ["A"];
    const edges: string[] = ["d"];
    super(id, "barplot", ports, edges);
    DcNode.print(BarPlot._type + " created"); // no access to super._id etc here
  }
  // getters/setters
  get type() {
    return BarPlot._type;
  }
  get display() {
    return BarPlot._display;
  }
  // methods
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
          id: "stacked",
          type: "number",
          label: "Stacked",
          select: false,
          value: 0,
          min: 0,
          max: 1,
          current: 0,
        },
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
      DcNode.print("DOM element not found for " + divId + ", skipping draw");
      return;
    }
    // visualization nodes stay empty until configured (popover or stored config)
    if (this.awaitConfiguration(target)) {
      return;
    }

    // check if we have the xaxis configured
    const xConfig = this.config.options.find(
      (option: any) => option.id == "xaxis"
    );
    const modeConfig = this.config.options.find(
      (option: any) => option.id == "stacked"
    );
    const cols = df.columnNames();
    // empty frame (churn during import/churn cycles): nothing to chart — bail
    if (!cols || cols.length === 0) return;
    let xCol = cols[cols.length - 1]; // will become variable
    if (xConfig !== undefined && xConfig.current != "") {
      xCol = xConfig.current;
    }
    let xIdx = cols.findIndex((name: string) => name == xCol);
    if (xIdx === -1) xIdx = cols.length - 1; // stale selection
    const X = df.column(cols[xIdx]).values;
    // stacked option parity: 0 = grouped, 1 = stacked
    const stacked = modeConfig !== undefined && modeConfig.current != 0;
    const series = [];
    for (let i = 0; i < cols.length; i++) {
      if (i == xIdx) continue;
      series.push({
        name: cols[i],
        type: tileConfig.series.type,
        stack: stacked ? "total" : undefined,
        data: df.column(cols[i]).values,
      });
    }

    const option = {
      title: { text: i18n.global.t(tileConfig.titleKey), left: "center" },
      tooltip: { trigger: tileConfig.tooltip },
      legend: { bottom: 0, type: "scroll" },
      grid: { left: "10%", right: "5%", top: "15%", bottom: "15%", containLabel: true },
      xAxis: {
        type: "category",
        name: cols[xIdx],
        nameLocation: "middle",
        nameGap: 28,
        axisLabel: { hideOverlap: true },
        data: X,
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
    this.listenSignal(x, y);
  }
  msgOff(x: string, y?: string) {
    this.unlistenSignal(x, y);
  }
  async getImage() {
    if (this.plot == null) {
      DcNode.print("Empty plot");
      return "";
    }
    return this.plot.getDataURL({ type: "png", pixelRatio: 2 });
  }
}
