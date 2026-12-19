// create nodes

import { RandomGen } from "@/classes/RandomGen";
import { LinePlot } from "@/classes/LinePlot";
import { DataInfo } from "@/classes/DataInfo";
import { BarPlot } from "@/classes/BarPlot";
import { TablePlot } from "@/classes/TablePlot";
import { WordCloud } from "@/classes/WordCloud";
import { ScatterPlot } from "@/classes/ScatterPlot";
import { HistoPlot } from "@/classes/HistoPlot";
import { KmeansCluster } from "@/classes/KmeansCluster";
import { LinRegress } from "@/classes/LinRegress";
import { LoadText } from "@/classes/LoadText";
import { LoadExcel } from "@/classes/LoadExcel";
import { LoadCsv } from "@/classes/LoadCsv";
import { LoadJson } from "@/classes/LoadJson";
import { LoadGeo } from "@/classes/LoadGeo";
import { SelCell } from "@/classes/SelCell";
import { SelCols } from "@/classes/SelCols";
import { SelRows } from "@/classes/SelRows";
import { SelValues } from "@/classes/SelValues";
import { JoinData } from "@/classes/JoinData";
import { ScalarMath } from "@/classes/ScalarMath";
import { DfOps } from "@/classes/DfMath";
import { AddRows } from "@/classes/AddRows";
import { AddCols } from "@/classes/AddCols";
import { RenameCols } from "@/classes/RenameCols";
import { GrpItems } from "@/classes/GrpItems";
import { AggValues } from "@/classes/AggValues";
import { BagOfWords } from "@/classes/BagOfWords";
import { PointMap } from "@/classes/PointMap";
import { GeoCreate } from "@/classes/GeoCreate";
import { GpCopy } from "@/classes/GpCopy";
import { GpMerge } from "@/classes/GpMerge";
import { RealTime } from "@/classes/RealTime";

// instance generator
export const nodeFactory = async (id: string, type: any) => {
  switch (type.name) {
    case "realtime":
      return await new RealTime(id, type);
    case "randomgen":
      return await new RandomGen(id, type);
    case "datainfo":
      return await new DataInfo(id, type);
    case "lineplot":
      return await new LinePlot(id, type);
    case "barplot":
      return await new BarPlot(id, type);
    case "tableplot":
      return await new TablePlot(id, type);
    case "wordcloud":
      return await new WordCloud(id, type);
    case "scatterplot":
      return await new ScatterPlot(id, type);
    case "histoplot":
      return await new HistoPlot(id, type);
    case "kmeanscluster":
      return await new KmeansCluster(id, type);
    case "pointmap":
      return await new PointMap(id, type);
    case "geocreate":
      return await new GeoCreate(id, type);
    case "gpcopy":
      return await new GpCopy(id, type);
    case "gpmerge":
      return await new GpMerge(id, type);
    case "linregress":
      return await new LinRegress(id, type);
    case "addrows":
      return await new AddRows(id, type);
    case "addcols":
      return await new AddCols(id, type);
    case "renamecols":
      return await new RenameCols(id, type);
    case "joindata":
      return await new JoinData(id, type);
    case "grpitems":
      return await new GrpItems(id, type);
    case "aggvalues":
      return await new AggValues(id, type);
    case "bagofwords":
      return await new BagOfWords(id, type);
    case "selcell":
      return await new SelCell(id, type);
    case "selcols":
      return await new SelCols(id, type);
    case "selrows":
      return await new SelRows(id, type);
    case "selvalues":
      return await new SelValues(id, type);
    case "scalarmath":
      return await new ScalarMath(id, type);
    case "dfmath":
      return await new DfOps(id, type);
    case "loadcsv":
      return await new LoadCsv(id, type);
    case "loadjson":
      return await new LoadJson(id, type);
    case "loadgeo":
      return await new LoadGeo(id, type);
    case "loadtext":
      return await new LoadText(id, type);
    case "loadexcel":
      return await new LoadExcel(id, type);

    /*
case "scatter":
return await new LinePlot(id)
case "treemap":
return await new LinePlot(id)
case "histo":
return await new LinePlot(id)
case "geomap":
return await new LinePlot(id)
case "choromap":
return await new LinePlot(id)
case "join":
return await new LinePlot(id)
case "dfmath":
return await new LinePlot(id)
case "save":
return await new LinePlot(id)
case "pool":
return await new LinePlot(id)
*/
    default:
      throw new Error("Invalid class type: " + String(type.name));
  }
};
