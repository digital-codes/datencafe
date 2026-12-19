// umlaut-safe decoding for text file loads: decode strictly as UTF-8 first;
// when the bytes are not valid UTF-8 (latin-1 / windows-1252 files with
// European umlauts) fall back to windows-1252, so the characters arrive in
// the pipeline as correct text instead of mojibake or U+FFFD artifacts

export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder("windows-1252").decode(bytes)
  }
}
