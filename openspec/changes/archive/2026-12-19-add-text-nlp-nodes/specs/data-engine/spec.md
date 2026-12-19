# Spec Delta — data-engine

## ADDED Requirements

### Requirement: Text file loader node
The data engine SHALL provide a text file loader node that loads a plain-text
file from a URL (using the standard load strategy incl. proxy and manual
bridge) or from a local file upload, and publishes a DataFrame with a single
string column `line` holding one row per non-empty file line, in file order.
Line boundaries are `\n`, `\r\n` and `\r`; empty lines (no visible content)
are discarded, so the frame holds the file's content lines only.

#### Scenario: UTF-8 upload
- **WHEN** a UTF-8 `.txt` file is uploaded to a text loader node
- **THEN** the published DataFrame has exactly one string column `line` with one row per non-empty file line and the exact line contents

#### Scenario: Empty lines discarded
- **WHEN** the file contains blank lines or lines with only whitespace between content lines
- **THEN** those lines produce no rows; only lines with visible content appear, in file order

#### Scenario: URL load
- **WHEN** a text loader node is configured with a text file URL
- **THEN** the file is fetched through the standard load strategy (direct, proxy, or manual bridge) and the resulting frame equals the upload result for the same bytes

#### Scenario: Line boundaries
- **WHEN** a text file mixes `\n`, `\r\n` and `\r` endings
- **THEN** every non-empty physical line produces exactly one row and no line-ending characters remain in the values

### Requirement: Text loader encoding fallback
The text loader SHALL decode file bytes as UTF-8 first; when the bytes are not
valid UTF-8 it SHALL re-decode them as windows-1252 (latin-1 compatible), so
non-UTF-8 files with European umlauts convert to correct characters. It MUST
NOT produce replacement-character artifacts for such files.

#### Scenario: Windows-1252 umlauts
- **WHEN** a windows-1252 / latin-1 encoded file containing `ä`, `ö`, `ü`, `ß`, `é` is loaded
- **THEN** the `line` values contain those exact characters (as UTF-8 text downstream), not `Ã¤`-style mojibake or U+FFFD replacement characters

#### Scenario: UTF-8 file unaffected
- **WHEN** a valid UTF-8 file containing umlauts or other multi-byte characters is loaded
- **THEN** every character is decoded as-is via the UTF-8 path (fallback never applied)

#### Scenario: Validity check only on failure
- **WHEN** the bytes decode as UTF-8
- **THEN** the fallback path is not used, even if the file also has characters that happen to exist in windows-1252

### Requirement: Bag of words node
The data engine SHALL provide a bag-of-words processing node that takes a
DataFrame input, joins all values of the configured text column (default: the
first column) into one corpus text and publishes a DataFrame with columns
`word` and `count`. Counting is corpus-wide — a word occurring on many lines is
counted once in total across the whole corpus.

#### Scenario: Corpus-wide counting
- **WHEN** the input column holds lines where the word `Salz` occurs 3 times on line 2 and 1 time on line 7
- **THEN** the output contains exactly one row `word=Salz, count=4`

#### Scenario: Output shape and order
- **WHEN** the bag of words is computed
- **THEN** the output has the columns `word` (string) and `count` (integer), one row per distinct word, sorted by descending count (ties: first occurrence)

#### Scenario: Tokenisation rules
- **WHEN** the corpus is tokenized
- **THEN** tokens are case-insensitive and word characters run together: surrounding punctuation and commas split tokens, and letters with diacritics (ä, ö, ü, ß, é, …) are kept in the token; digits inside a letter sequence stay part of the token

#### Scenario: Empty or non-text input
- **WHEN** the input frame is empty or the selected column holds no text values
- **THEN** the node publishes an empty word/count frame instead of failing

#### Scenario: Column selection
- **WHEN** the input frame has more than one column
- **THEN** the configuration selects which column feeds the corpus, defaulting to the first column

### Requirement: Optional bag-of-words stopword input
The bag-of-words node SHALL accept an OPTIONAL second input supplying
stopwords: one stopword per row of its first column. Tokens matching a
stopword (case-insensitively, after the same normalization as corpus tokens)
SHALL be excluded from the output; without the stopword input the full bag is
published. Re-computation SHALL run when either input republishes.

#### Scenario: Stopword input removes tokens
- **WHEN** a stopword table with one stopword per row (e.g. `The`, `and`) is connected to the optional second input
- **THEN** tokens matching those stopwords case-insensitively disappear from the output and the remaining rows keep their counts

#### Scenario: Umlaut stopwords match
- **WHEN** the stopword column contains `Köln` (or other diacritic words)
- **THEN** the corpus tokens `köln`, `KÖLN`, `Köln` are all excluded (same letter rule as corpus tokens)

#### Scenario: Stopword input is optional
- **WHEN** no stopword input is connected
- **THEN** the output is the full bag of words

#### Scenario: Re-run on stopword republish
- **WHEN** the stopword input publishes or changes after the bag was computed
- **THEN** the node recomputes and publishes the filtered bag without any new user action
