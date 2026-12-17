// string utils

import stringSimilarity from 'string-similarity';

export class StringUtils {
    // properties
    static _debug = true
    static print(x: string) {
        if (StringUtils.debug) {
            console.log(x)
        }
    }
    static bestMatch(a: string, b: string[]) {
        StringUtils.print("Bestmatch of " + a + " " + JSON.stringify(b))
        return stringSimilarity.findBestMatch(a,b)
    }
    static compare(a: string, b: string) {
        StringUtils.print("Compare " + a + " " + b)
        return stringSimilarity.compareTwoStrings(a,b)
    }
    // get/set
    static get debug() {return StringUtils._debug} 
    static set debug(x) {StringUtils._debug = x} 
}

// story metadata scalars: the story editor's VaSelect stores the WHOLE option
// object ({text, value}) unless value-by is set — those objects used to leak
// into story.category/tags, the exported design JSON and the print, which
// showed "Category: [object Object]" (evidence: tmp/datencafe-story.json,
// owner PDF 2026-12-17). Flatten any option-object to its scalar; exported
// for tests.
export function storyScalar(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v.trim();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const val = o.value ?? o.text;
    return val === null || val === undefined ? "" : String(val).trim();
  }
  return String(v).trim();
}

// tags list: normalise each entry, drop empties
export function storyScalarList(v: unknown): string[] {
  const list = Array.isArray(v) ? v : [];
  return list.map(storyScalar).filter((s) => s !== "");
}
