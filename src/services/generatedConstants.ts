// GENERATED FILE — do not edit. Source: tools/constants/sharedConstants.json
// Regenerate with `npm run constants:gen` (named-constants rule).

// agent
export const MAX_MESSAGES = 32;
export const MAX_CHARS_TOTAL = 120000;
export const MAX_TOOLS = 16;
export const DEFAULT_TIMEOUT = 180;
export const LOCAL_TIMEOUT = 300;
export const ATTEMPT_MIN_BUDGET = 25;
export const CONNECT_TIMEOUT = 10;
export const UPSTREAM_ERROR_DETAIL_CUT = 400;
export const DEBUG_DETAIL_CUT = 400;
export const DEBUG_SUMMARY_CUT = 200;
export const FALLBACK_PAUSE_SECONDS = 3;
export const MODEL_ID_PATTERN_MAX_LEN = 64;

// runLoop
export const STATE_ANCHOR_SLICE = 40;
export const STATE_ANCHOR_MAX_CHARS = 700;
export const SAME_READ_REPEAT_CAP = 3;
export const REPAIR_CAP = 2;
export const CONSECUTIVE_TOOL_ERROR_CAP = 3;
export const HISTORY_WINDOW_PAD = 4;

// catalog
export const ANCHOR_CAP = 6000;
export const INFO_BOUND = 300;
export const FUNCTION_BOUND = 420;
export const BRIEF_BOUND = 110;
export const DETAIL_LINE_BOUND = 800;

// dataset
export const RESOURCE_TITLE_CUT = 120;
export const RESOURCE_NAME_CUT = 100;
export const GENESIS_CONTENT_CUT = 140;
export const LOADGEO_FEATURE_MAX = 1000;
export const NOTES_CUT = 200;
export const DATASET_PAGE_DEFAULT = 25;
export const DATASET_PAGE_HARD_CAP = 200;

// provenance
export const NOTE_DEPTH_MAX = 3;
export const NOTE_LIST_CUT = 50;

// misc
export const PLAN_DETAIL_CUT = 80;
export const TRACE_LABEL_CUT = 60;
export const BACKEND_FAILURE_PEEK = 400;
export const LIVE_SEARCH_TITLE_CUT = 120;

// http
export const OK = 200;
export const BAD_REQUEST = 400;
export const UNAUTHORIZED = 401;
export const FORBIDDEN = 403;
export const PAYLOAD_TOO_LARGE = 413;
export const UNPROCESSABLE = 422;
export const TOO_MANY_REQUESTS = 429;
export const SERVER_ERROR = 500;
export const BAD_GATEWAY = 502;
export const UNAVAILABLE = 503;

// genesis
export const MEMORY_FLOOR_MB = 1024;
export const PAUSE_MICROS = 250000;
export const RECORD_CAP = 250000;
export const VALUE_LIMIT = 40000;
export const CODE_KEINE_OBJEKTE = 104;
export const CODE_ZU_GROSS = 98;

// ui
export const DELAY_TIMER_MS = 1000;
export const RESIZE_DEBOUNCE_MS = 250;
export const WORD_CLOUD_MIN_PX = 120;
export const WORD_CLOUD_MAX_FONT_PX = 18;
export const WORD_CLOUD_FONT_DIVISOR = 3.2;
export const WORD_CLOUD_ABORT_THRESHOLD = 3000;
export const WORD_CLOUD_FALLBACK_TEXT = "#333333";
export const REALTIME_START_DELAY_MS = 200;
export const REALTIME_DEVICE_DEFAULT = "12345678";
export const UI_DELAY_MS = 100;
export const UI_DELAY_MS200 = 200;
export const UI_DELAY_MS350 = 350;
export const UI_DELAY_MS500 = 500;
export const SMALL_SCREEN_BREAKPOINT = 996;
export const IFRAME_CLOSE_WAIT_MS = 1000;
export const PAN_STEP = 100;
export const PAN_TRANSLATE_MIN = 100;
export const PAN_TRANSLATE_MAX_X = 2000;
export const PAN_TRANSLATE_MAX_Y = 1000;
export const VIEWPORT_FALLBACK_W = 800;
export const VIEWPORT_FALLBACK_H = 400;

// runtime
export const HTTP_OK = 200;

// data
export const DFMATH_PREVIEW_ROWS = 20;
export const DFMATH_UPDATE_DELAY_MS = 50;
export const RANDOM_MAX_VALUE = 100;
export const AGENT_TASKS_BOUND = 50;
export const AGENT_TASK_CUT = 500;
export const AGENT_REPLY_CUT = 4000;
export const SEARCH_KEYS_PREVIEW = 12;
export const SNIFF_PEEK_BYTES = 4000;
export const SEARCH_RELATED_ROWS = 6;
export const SEARCH_ROWS_DEFAULT = 50;
export const SEARCH_FACET_ROWS = 25;
export const BBOX_PAGES_MAX = 10;
export const BBOX_PAGES_DEFAULT = 5;
export const SEARCH_HISTORY_CAP = 512;
export const SEARCH_QUERY_CUT = 200;

// preview
export const PREVIEW_NODE_ITEMS = 10;
export const PREVIEW_ROWS = 5;
export const PREVIEW_GEO_ROWS = 5;
export const PREVIEW_COLUMNS = 12;

