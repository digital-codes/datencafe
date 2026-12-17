// minimal type shim for marked@4.3.0 (ships no declarations; upstream
// moved types into the package only from v5). The app uses exactly one
// surface: the sync parser for printable agent protocol text
// (designOps.agentProtocolHtml).
declare module "marked" {
  export interface MarkedOptions {
    async?: boolean;
    gfm?: boolean;
    breaks?: boolean;
  }
  export function parse(src: string, options?: MarkedOptions): string | Promise<string>;
  export const marked: {
    parse(src: string, options?: MarkedOptions): string | Promise<string>;
  };
  export default marked;
}
