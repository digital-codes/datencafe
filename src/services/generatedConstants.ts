// GENERATED FILE — do not edit. Source: tools/constants/sharedConstants.json
// Regenerate with `npm run constants:gen` (named-constants rule).

// agent
export const AGENT_MAX_MESSAGES = 32;
export const AGENT_MAX_CHARS_TOTAL = 120000;
export const AGENT_MAX_TOOLS = 16;
export const AGENT_DEFAULT_TIMEOUT = 180;
export const AGENT_LOCAL_TIMEOUT = 300;
export const AGENT_ATTEMPT_MIN_BUDGET = 25;
export const AGENT_CONNECT_TIMEOUT = 10;
export const AGENT_UPSTREAM_ERROR_DETAIL_CUT = 400;
export const AGENT_DEBUG_DETAIL_CUT = 400;
export const AGENT_DEBUG_SUMMARY_CUT = 200;
export const AGENT_FALLBACK_PAUSE_SECONDS = 3;
export const AGENT_MODEL_ID_PATTERN_MAX_LEN = 64;

// runLoop
export const RUN_LOOP_STATE_ANCHOR_SLICE = 40;
export const RUN_LOOP_STATE_ANCHOR_MAX_CHARS = 700;
export const RUN_LOOP_SAME_READ_REPEAT_CAP = 3;
export const RUN_LOOP_REPAIR_CAP = 2;
export const RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP = 3;
export const RUN_LOOP_HISTORY_WINDOW_PAD = 4;

// catalog
export const CATALOG_ANCHOR_CAP = 6000;
export const CATALOG_INFO_BOUND = 300;
export const CATALOG_FUNCTION_BOUND = 420;
export const CATALOG_BRIEF_BOUND = 110;
export const CATALOG_DETAIL_LINE_BOUND = 800;

// dataset
export const DATASET_RESOURCE_TITLE_CUT = 120;
export const DATASET_RESOURCE_NAME_CUT = 100;
export const DATASET_GENESIS_CONTENT_CUT = 140;
export const DATASET_LOADGEO_FEATURE_MAX = 1000;
export const DATASET_NOTES_CUT = 200;
export const DATASET_PAGE_DEFAULT = 25;
export const DATASET_PAGE_HARD_CAP = 200;
export const DATASET_SEARCH_ANON_ROWS_CAP = 25;
export const DATASET_SEARCH_EMB_HOURLY_CAP = 100;
export const DATASET_STANDALONE_FETCH_ROWS = 60;
export const DATASET_STANDALONE_LIST_ROWS = 20;
export const DATASET_STANDALONE_INFO_RESOURCES = 8;
export const DATASET_STRUCTURED_SEARCH_KINDS = "csv,json,geojson,xlsx,shapezip,wfs";

// provenance
export const PROVENANCE_NOTE_DEPTH_MAX = 3;
export const PROVENANCE_NOTE_LIST_CUT = 50;

// misc
export const MISC_PLAN_DETAIL_CUT = 80;
export const MISC_TRACE_LABEL_CUT = 60;
export const MISC_BACKEND_FAILURE_PEEK = 400;
export const MISC_LIVE_SEARCH_TITLE_CUT = 120;

// http
export const HTTP_OK = 200;
export const HTTP_BAD_REQUEST = 400;
export const HTTP_UNAUTHORIZED = 401;
export const HTTP_FORBIDDEN = 403;
export const HTTP_PAYLOAD_TOO_LARGE = 413;
export const HTTP_UNPROCESSABLE = 422;
export const HTTP_TOO_MANY_REQUESTS = 429;
export const HTTP_SERVER_ERROR = 500;
export const HTTP_BAD_GATEWAY = 502;
export const HTTP_UNAVAILABLE = 503;

// genesis
export const GENESIS_MEMORY_FLOOR_MB = 1024;
export const GENESIS_PAUSE_MICROS = 250000;
export const GENESIS_RECORD_CAP = 250000;
export const GENESIS_VALUE_LIMIT = 40000;
export const GENESIS_CODE_KEINE_OBJEKTE = 104;
export const GENESIS_CODE_ZU_GROSS = 98;

// ui
export const UI_DELAY_TIMER_MS = 1000;
export const UI_RESIZE_DEBOUNCE_MS = 250;
export const UI_WORD_CLOUD_MIN_PX = 120;
export const UI_WORD_CLOUD_MAX_FONT_PX = 18;
export const UI_WORD_CLOUD_FONT_DIVISOR = 3.2;
export const UI_WORD_CLOUD_ABORT_THRESHOLD = 3000;
export const UI_WORD_CLOUD_FALLBACK_TEXT = "#333333";
export const UI_REALTIME_START_DELAY_MS = 200;
export const UI_REALTIME_DEVICE_DEFAULT = "12345678";
export const UI_IFRAME_CLOSE_WAIT_MS = 1000;
export const UI_PAN_STEP = 100;
export const UI_PAN_TRANSLATE_MIN = 100;
export const UI_PAN_TRANSLATE_MAX_X = 2000;
export const UI_PAN_TRANSLATE_MAX_Y = 1000;
export const UI_VIEWPORT_FALLBACK_W = 800;
export const UI_VIEWPORT_FALLBACK_H = 400;
export const UI_WAIT_MS = 100;
export const UI_WAIT_MS2 = 200;
export const UI_WAIT_MS3 = 350;
export const UI_WAIT_MS5 = 500;
export const UI_SHELL_BREAKPOINT = 996;

// runtime
export const RUNTIME_HTTP_OK = 200;

// data
export const DATA_DFMATH_PREVIEW_ROWS = 20;
export const DATA_DFMATH_UPDATE_DELAY_MS = 50;
export const DATA_RANDOM_MAX_VALUE = 100;
export const DATA_AGENT_TASKS_BOUND = 50;
export const DATA_AGENT_TASK_CUT = 500;
export const DATA_AGENT_REPLY_CUT = 4000;
export const DATA_SEARCH_KEYS_PREVIEW = 12;
export const DATA_SNIFF_PEEK_BYTES = 4000;
export const DATA_SEARCH_RELATED_ROWS = 6;
export const DATA_SEARCH_ROWS_DEFAULT = 50;
export const DATA_SEARCH_FACET_ROWS = 25;
export const DATA_BBOX_PAGES_MAX = 10;
export const DATA_BBOX_PAGES_DEFAULT = 5;
export const DATA_SEARCH_HISTORY_CAP = 512;
export const DATA_SEARCH_QUERY_CUT = 200;

// crawl
export const CRAWL_CRAWLER_USER_AGENT = "datencafe-ckanharvester/1.0 (+https://daten.cafe)";
export const CRAWL_BROWSER_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
export const CRAWL_BROWSER_ACCEPT = "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8";
export const CRAWL_BROWSER_ACCEPT_LANGUAGE = "de-DE,de;q=0.9,en;q=0.8";
export const CRAWL_ROWS_PER_PAGE = 1000;
export const CRAWL_STREAM_BATCH = 2000;
export const CRAWL_RETRY_DELAY_SECONDS = 2;
export const CRAWL_FETCH_ATTEMPTS = 3;
export const CRAWL_UA_PROFILE_CRAWLER = "crawler";
export const CRAWL_UA_PROFILE_BROWSER = "browser";

// preview
export const PREVIEW_NODE_ITEMS = 10;
export const PREVIEW_ROWS = 5;
export const PREVIEW_GEO_ROWS = 5;
export const PREVIEW_COLUMNS = 12;

// geo
export const GEO_WFS_CAP_TIMEOUT = 20;
export const GEO_WFS_FEATURE_TIMEOUT = 60;

