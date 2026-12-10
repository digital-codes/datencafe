declare module "danfojs/dist/danfojs-browser/src" {
  export * from "danfojs";
}

declare module "danfojs/dist/danfojs-base/io/browser" {
  import type * as danfojs from "danfojs";
  export const readCSVBrowser: typeof danfojs.readCSV;
  export const streamCSVBrowser: typeof danfojs.streamCSV;
  export const toCSVBrowser: typeof danfojs.toCSV;
  export const readJSONBrowser: typeof danfojs.readJSON;
  export const toJSONBrowser: typeof danfojs.toJSON;
  export const readExcelBrowser: typeof danfojs.readExcel;
  export const toExcelBrowser: typeof danfojs.toExcel;
}

declare module "danfojs/dist/danfojs-base/shared/types" {
  export type JsonInputOptionsBrowser = {
    method?: string;
    headers?: unknown;
    frameConfig?: {
      type?: number;
      index?: Array<string | number>;
      columns?: string[];
      dtypes?: string[];
    };
  };
  export type CsvInputOptionsBrowser = {
    frameConfig?: unknown;
    [key: string]: unknown;
  };
}
