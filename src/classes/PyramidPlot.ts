// PyramidPlot (side add-on, owner request 2026-12-21): a mirrored
// horizontal bar chart — the classic age pyramid. Rendered as ONE stacked
// echarts bar row per category where the LEFT series is the negated
// mirror of the chosen column, so two bars grow in opposite directions
// from a central axis (reference demo: tmp/pyramid.png + tmp/pyramid.json,
// the echarts "Bar Pyramid" shape). Options follow the bar-pattern after
// data connects: the category column (default LAST), the LEFT column and
// the RIGHT column (defaults: the two last numeric columns — on the story
// frame with Personen/maennlich/weiblich these are the two sex columns).

// csv node class, extends DcNode

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { DataSpecs, normConfigValue } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
// echarts adapter + tile config
import { chart, ChartHandle, ChartTileConfig } from "@/services/echarts";
import i18n from "@/i18n";
import pyramidTile from "@/assets/charts/pyramid.json";

const tileConfig = pyramidTile as unknown as ChartTileConfig;

export class PyramidPlot extends DcNode {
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
    super(id, "pyramidplot", ports, edges);
    DcNode.print(PyramidPlot._type + " created"); // no access to super._id etc here
  }
  // getters/setters
  get type() {
    return PyramidPlot._type;
  }
  get display() {
    return PyramidPlot._display;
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
    await this.draw(src);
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
    // the shared category column (e.g. the age groups)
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
      // set new config, default picks: category = LAST column, left = the
      // second-to-last numeric column, right = the last numeric column
      const numeric = DcNode.dfd.ctypes(df)
        .map((t: string, i: number) => (t === "float32" || t === "int32" ? i : -1))
        .filter((i: number) => i >= 0);
      const rightIdx = numeric.length > 0 ? cols[numeric[numeric.length - 1]] : cols[cols.length - 1];
      const leftIdx =
        numeric.length > 1 ? cols[numeric[numeric.length - 2]] : cols[cols.length - 1];
      // the axis default: the FIRST non-numeric column (the groups) — the
      // last numeric columns belong to the mirror series
      const axisIdx =
        numeric.length > 0 && numeric[0] > 0 ? cols[numeric[0] - 1] : cols[cols.length - 1];

      const storedOptions = this.config?.options as any[];
      const config = this.config;
      config.pop = "mixed";
      config.options = [
        {
          id: "xaxis",
          type: "string",
          label: "Categories",
          select: true,
          value: cols,
          current: axisIdx,
        },
        {
          id: "leftcol",
          type: "string",
          label: "Left (negated)",
          select: true,
          value: cols,
          current: leftIdx,
        },
        {
          id: "rightcol",
          type: "string",
          label: "Right",
          select: true,
          value: cols,
          current: rightIdx,
        },
      ];
      // restore currents from a configuration loaded from the store
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
    }
    // draw
    await this.draw(src);
  }
  // ------- pick helpers
  private pickColumn(options: any[], id: string, cols: string[], fallback: string): string {
    const o = options.find((x: any) => x.id == id);
    const pick = String(o?.current ?? "");
    return cols.includes(pick) ? pick : fallback;
  }
  private pickAxis(cols: string[], options: any[], numericCols: string[]): string {
    const viaOption = this.pickColumn(options, "xaxis", cols, "");
    if (viaOption !== "" && !numericCols.includes(viaOption)) return viaOption;
    // first non-numeric column (the groups), else the last column
    return cols.find((name: string) => !numericCols.includes(name)) ?? cols[cols.length - 1];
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

    const cols = df.columnNames();
    // empty frame (churn during import/churn cycles): nothing to chart — bail
    if (!cols || cols.length === 0) return;
    const types = DcNode.dfd.ctypes(df);
    const numericCols = cols.filter((name: string, i: number) => types[i] === "float32" || types[i] === "int32");
    if (numericCols.length === 0) return; // nothing to mirror

    const opts = this.config.options;
    const xCol = this.pickAxis(cols, opts, numericCols);
    // defaults: right = LAST numeric, left = second-to-last numeric
    const leftCol = this.pickColumn(opts, "leftcol", cols, numericCols[Math.max(numericCols.length - 2, 0)]);
    const rightCol = this.pickColumn(opts, "rightcol", cols, numericCols[numericCols.length - 1]);
    if (leftCol === rightCol || xCol === leftCol || xCol === rightCol) {
      // a mirrored pyramid needs two different numeric columns beside the axis
      DcNode.print("Pyramid on " + this.id + ": left/right columns must differ from the axis, skipping draw");
      return;
    }

    const xIdx = cols.findIndex((name: string) => name == xCol);
    const X = (df.column(cols[xIdx]).values as any[]).map((v) => String(v));
    const leftVals = (df.column(leftCol).values as any[]).map((v) => -Math.abs(Number(v)));
    const rightVals = (df.column(rightCol).values as any[]).map((v) => Math.abs(Number(v)));
    // bottom-up category axis: the FIRST row lands on TOP (demo orientation)
    const rev = (arr: any[]) => [...arr].reverse();

    const option = {
      title: { text: i18n.global.t(tileConfig.titleKey), left: "center" },
      tooltip: {
        trigger: tileConfig.tooltip,
        axisPointer: { type: "shadow" },
      },
      legend: { bottom: 0, type: "scroll" },
      grid: { top: 80, bottom: 60, left: "5%", right: "5%", containLabel: true },
      xAxis: {
        type: "value",
        position: "top",
        axisLabel: { show: false },
        splitLine: { lineStyle: { type: "dashed" } },
      },
      yAxis: {
        type: "category",
        data: rev(X),
        axisLine: { show: false },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: { show: true, hideOverlap: true },
      },
      series: [
        {
          name: rightCol,
          type: tileConfig.series.type,
          stack: "total",
          label: { show: true, formatter: "{c}" },
          data: rev(rightVals),
        },
        {
          name: leftCol,
          type: tileConfig.series.type,
          stack: "total",
          label: { show: false },
          data: rev(leftVals),
        },
      ],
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
