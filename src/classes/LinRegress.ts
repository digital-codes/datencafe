// csv node class, extends DcNode

import { DcNode } from "./DcNode";
import { SigPort } from "./DcNode";
import { DataSpecs, pickNumericCol, normConfigValue } from "./DcNode";
import { NodeSpec } from "@/services/GlobalDefs";
// echarts adapter + tile config (scatter + trend line via config)
import { chart, ChartHandle, ChartTileConfig } from "@/services/echarts";
import i18n from "@/i18n";
import scatterTile from "@/assets/charts/scatter.json";

const tileConfig = scatterTile as unknown as ChartTileConfig;

export class LinRegress extends DcNode {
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
    super(id, "linregress", ports, edges);
    DcNode.print(LinRegress._type + " created"); // no access to super._id etc here
  }
  // getters/setters
  get type() {
    return LinRegress._type;
  }
  get display() {
    return LinRegress._display;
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
    if (cols.length < 2) {
      // regression needs an x and a y column
      DcNode.print("Not enough columns on " + this.id + ", skipping draw");
      return;
    }
    // check dataspecs
    const oldSpecs = this.specs;
    const specs: DataSpecs[] = [
      {
        port: "A",
        columns: cols,
        types: DcNode.dfd.ctypes(df) as string[],
      },
    ];
    if (oldSpecs.length == 0 || this.specsChanged(specs)) {
      this.specs = specs;

      // set new config, default pick first column as x
      // -------
      // set config from columns
      const storedOptions = this.config?.options as any[];
      const config = this.config
      config.pop = "mixed"
      config.options = [
        {
          id: "xaxis",
          type: "string",
          label: "Independent Var",
          select: true,
          value: cols,
          current: cols[cols.length - 1],
        },
        {
          id: "yaxis",
          type: "string",
          label: "Dependent Var",
          select: true,
          value: cols,
          current: cols[0],
        },
      ]
      // restore currents from a configuration loaded from the store
      this.restoreCurrents(storedOptions, config.options);
      this.config = config;
    }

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
    const target = await document.getElementById(divId);
    if (target === undefined || target == null) {
      throw new Error("Invalid ID: " + String(divId));
    }

    // visualization nodes stay empty until configured (popover or stored config)
    if (this.awaitConfiguration(target)) {
      return;
    }

    // new plot
    // Define layout and trace
    // check if we have the xaxis + yaxis configured
    const xConfig = this.config.options.find(
      (option: any) => option.id == "xaxis"
    );
    const yConfig = this.config.options.find(
      (option: any) => option.id == "yaxis"
    );

    const cols = df.columnNames();
    const ctypes = DcNode.dfd.ctypes(df);
    let xCol = cols[cols.length - 1]; // will become variable
    if (xConfig !== undefined && xConfig.current != "") {
      xCol = xConfig.current;
    }
    let yCol = cols[0]; // will become variable
    if (yConfig !== undefined && yConfig.current != "") {
      yCol = yConfig.current;
    }

    // regression needs numbers on both axes: fall back from text columns,
    // keeping x and y on different columns
    const selX = cols.findIndex((name: string) => name == xCol);
    const selY = cols.findIndex((name: string) => name == yCol);
    const xIdx = pickNumericCol(ctypes, selX);
    const yIdx = pickNumericCol(ctypes, selY, xIdx);
    // keep popover + axis labels on the actually rendered columns
    if ((xConfig !== undefined && selX !== xIdx) || (yConfig !== undefined && selY !== yIdx)) {
      const config = this.config;
      if (xConfig !== undefined && selX !== xIdx) xConfig.current = cols[xIdx];
      if (yConfig !== undefined && selY !== yIdx) yConfig.current = cols[yIdx];
      this.config = config;
    }
    const X = df.column(cols[xIdx]);
    const Y = df.column(cols[yIdx]);

    // ---------------------
    let slope = 0
    let intercept = 0
    try {
      const xMean = X.mean();
      const yMean = Y.mean();
      const numerator = X.sub(xMean).mul(Y.sub(yMean)).sum();
      const denominator = X.sub(xMean).pow(2).sum();
      slope = numerator / denominator;
      intercept = yMean - slope * xMean;
    } catch (e) {
      alert("Invalid column. Configure first!")
      return
    }

    // Format the equation of the regression line
    const equation = `y = ${slope.toFixed(2)}x + ${intercept.toFixed(2)}`;

    const prediction = X.mul(slope).add(intercept)

    // scatter of the sample points + trend line; the regression equation
    // goes into the title subtext (was a plotly annotation)
    const series = [
      {
        name: yCol,
        type: tileConfig.series.type,
        symbol: tileConfig.series.symbol,
        symbolSize: tileConfig.series.symbolSize,
        data: X.values.map((x: any, i: number) => [x, Y.values[i]]),
      },
      {
        name: "Trend",
        type: "line",
        showSymbol: false,
        lineStyle: { width: tileConfig.series.lineWidth ?? 2 },
        data: X.values.map((x: any, i: number) => [x, prediction.values[i]]),
      },
    ];

    const option = {
      title: {
        text: i18n.global.t("charts.scatter.title"),
        subtext: equation,
        left: "center",
      },
      tooltip: { trigger: tileConfig.tooltip },
      legend: { bottom: 0, type: "scroll" },
      grid: { left: "10%", right: "5%", top: "20%", bottom: "15%", containLabel: true },
      xAxis: {
        type: "value",
        name: xCol,
        nameLocation: "middle",
        nameGap: 30,
        axisLabel: { hideOverlap: true },
      },
      yAxis: { type: "value", name: yCol },
      series,
    };

    if (this.plot === null) {
      target.innerHTML = ""; // remove placeholder
    }
    this.plot = chart(target);
    this.plot.setOption(option);
    this.plot.resize();

    await this.messaging.emit(DcNode.signals.NODEANIMATE, this.id);
    //await super.messaging.emit(divId) // div used for signalling ..
    /*
    df.describe().print()
    df.print()
    */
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


