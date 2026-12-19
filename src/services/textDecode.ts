// umlaut-safe decoding for text file loads: decode strictly as UTF-8 first;
// when the bytes are not valid UTF-8 (latin-1 / windows-1252 files with
// European umlauts) fall back to windows-1252, so the characters arrive in
// the pipeline as correct text instead of mojibake or U+FFFD artifacts.
// A leading UTF-8 byte-order mark is stripped by the decoder default
// (ignoreBOM: false), so BOM-prefixed files decode to the bare text.

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}

// normalize the fetch result payload to bytes for decodeText (TestFetch
// returns ArrayBuffer for the byte types; a string survives from callers
// or proxies that already decoded — encode it back so the umlaut-safe
// fallback can still run on the characters)
export function toBytes(data: ArrayBuffer | Uint8Array | string): Uint8Array {
  if (typeof data === "string") return new TextEncoder().encode(data)
  if (data instanceof Uint8Array) return data
  return new Uint8Array(data)
}
