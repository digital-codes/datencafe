<?php
declare(strict_types=1);

// GENERATED FILE — do not edit. Source: tools/constants/sharedConstants.json
// Regenerate with `npm run constants:gen` (named-constants rule).

ini_set('display_errors', '0');

final class Shared {
    // agent
    public const S_AGENT_MAX_MESSAGES = 32;
    public const S_AGENT_MAX_CHARS_TOTAL = 120000;
    public const S_AGENT_MAX_TOOLS = 16;
    public const S_AGENT_DEFAULT_TIMEOUT = 180;
    public const S_AGENT_LOCAL_TIMEOUT = 300;
    public const S_AGENT_ATTEMPT_MIN_BUDGET = 25;
    public const S_AGENT_CONNECT_TIMEOUT = 10;
    public const S_AGENT_UPSTREAM_ERROR_DETAIL_CUT = 400;
    public const S_AGENT_DEBUG_DETAIL_CUT = 400;
    public const S_AGENT_DEBUG_SUMMARY_CUT = 200;
    public const S_AGENT_FALLBACK_PAUSE_SECONDS = 3;
    public const S_AGENT_MODEL_ID_PATTERN_MAX_LEN = 64;

    // runLoop
    public const S_RUN_LOOP_STATE_ANCHOR_SLICE = 40;
    public const S_RUN_LOOP_STATE_ANCHOR_MAX_CHARS = 700;
    public const S_RUN_LOOP_SAME_READ_REPEAT_CAP = 3;
    public const S_RUN_LOOP_REPAIR_CAP = 2;
    public const S_RUN_LOOP_CONSECUTIVE_TOOL_ERROR_CAP = 3;
    public const S_RUN_LOOP_HISTORY_WINDOW_PAD = 4;

    // catalog
    public const S_CATALOG_ANCHOR_CAP = 6000;
    public const S_CATALOG_INFO_BOUND = 300;
    public const S_CATALOG_FUNCTION_BOUND = 420;
    public const S_CATALOG_BRIEF_BOUND = 110;
    public const S_CATALOG_DETAIL_LINE_BOUND = 800;

    // dataset
    public const S_DATASET_RESOURCE_TITLE_CUT = 120;
    public const S_DATASET_RESOURCE_NAME_CUT = 100;
    public const S_DATASET_GENESIS_CONTENT_CUT = 140;
    public const S_DATASET_LOADGEO_FEATURE_MAX = 1000;
    public const S_DATASET_NOTES_CUT = 200;
    public const S_DATASET_PAGE_DEFAULT = 25;
    public const S_DATASET_PAGE_HARD_CAP = 200;
    public const S_DATASET_SEARCH_ANON_ROWS_CAP = 25;
    public const S_DATASET_SEARCH_EMB_HOURLY_CAP = 100;
    public const S_DATASET_STANDALONE_FETCH_ROWS = 60;
    public const S_DATASET_STANDALONE_LIST_ROWS = 20;
    public const S_DATASET_STANDALONE_INFO_RESOURCES = 8;
    public const S_DATASET_STRUCTURED_SEARCH_KINDS = 'csv,json,geojson,xlsx,shapezip,wfs';

    // provenance
    public const S_PROVENANCE_NOTE_DEPTH_MAX = 3;
    public const S_PROVENANCE_NOTE_LIST_CUT = 50;

    // misc
    public const S_MISC_PLAN_DETAIL_CUT = 80;
    public const S_MISC_TRACE_LABEL_CUT = 60;
    public const S_MISC_BACKEND_FAILURE_PEEK = 400;
    public const S_MISC_LIVE_SEARCH_TITLE_CUT = 120;

    // http
    public const S_HTTP_OK = 200;
    public const S_HTTP_BAD_REQUEST = 400;
    public const S_HTTP_UNAUTHORIZED = 401;
    public const S_HTTP_FORBIDDEN = 403;
    public const S_HTTP_PAYLOAD_TOO_LARGE = 413;
    public const S_HTTP_UNPROCESSABLE = 422;
    public const S_HTTP_TOO_MANY_REQUESTS = 429;
    public const S_HTTP_SERVER_ERROR = 500;
    public const S_HTTP_BAD_GATEWAY = 502;
    public const S_HTTP_UNAVAILABLE = 503;

    // genesis
    public const S_GENESIS_MEMORY_FLOOR_MB = 1024;
    public const S_GENESIS_PAUSE_MICROS = 250000;
    public const S_GENESIS_RECORD_CAP = 250000;
    public const S_GENESIS_VALUE_LIMIT = 40000;
    public const S_GENESIS_CODE_KEINE_OBJEKTE = 104;
    public const S_GENESIS_CODE_ZU_GROSS = 98;

    // ui
    public const S_UI_DELAY_TIMER_MS = 1000;
    public const S_UI_RESIZE_DEBOUNCE_MS = 250;
    public const S_UI_WORD_CLOUD_MIN_PX = 120;
    public const S_UI_WORD_CLOUD_MAX_FONT_PX = 18;
    public const S_UI_WORD_CLOUD_FONT_DIVISOR = 3.2;
    public const S_UI_WORD_CLOUD_ABORT_THRESHOLD = 3000;
    public const S_UI_WORD_CLOUD_FALLBACK_TEXT = '#333333';
    public const S_UI_REALTIME_START_DELAY_MS = 200;
    public const S_UI_REALTIME_DEVICE_DEFAULT = '12345678';
    public const S_UI_IFRAME_CLOSE_WAIT_MS = 1000;
    public const S_UI_PAN_STEP = 100;
    public const S_UI_PAN_TRANSLATE_MIN = 100;
    public const S_UI_PAN_TRANSLATE_MAX_X = 2000;
    public const S_UI_PAN_TRANSLATE_MAX_Y = 1000;
    public const S_UI_VIEWPORT_FALLBACK_W = 800;
    public const S_UI_VIEWPORT_FALLBACK_H = 400;
    public const S_UI_WAIT_MS = 100;
    public const S_UI_WAIT_MS2 = 200;
    public const S_UI_WAIT_MS3 = 350;
    public const S_UI_WAIT_MS5 = 500;
    public const S_UI_SHELL_BREAKPOINT = 996;

    // runtime
    public const S_RUNTIME_HTTP_OK = 200;

    // data
    public const S_DATA_DFMATH_PREVIEW_ROWS = 20;
    public const S_DATA_DFMATH_UPDATE_DELAY_MS = 50;
    public const S_DATA_RANDOM_MAX_VALUE = 100;
    public const S_DATA_AGENT_TASKS_BOUND = 50;
    public const S_DATA_AGENT_TASK_CUT = 500;
    public const S_DATA_AGENT_REPLY_CUT = 4000;
    public const S_DATA_SEARCH_KEYS_PREVIEW = 12;
    public const S_DATA_SNIFF_PEEK_BYTES = 4000;
    public const S_DATA_SEARCH_RELATED_ROWS = 6;
    public const S_DATA_SEARCH_ROWS_DEFAULT = 50;
    public const S_DATA_SEARCH_FACET_ROWS = 25;
    public const S_DATA_BBOX_PAGES_MAX = 10;
    public const S_DATA_BBOX_PAGES_DEFAULT = 5;
    public const S_DATA_SEARCH_HISTORY_CAP = 512;
    public const S_DATA_SEARCH_QUERY_CUT = 200;

    // crawl
    public const S_CRAWL_CRAWLER_USER_AGENT = 'datencafe-ckanharvester/1.0 (+https://daten.cafe)';
    public const S_CRAWL_BROWSER_USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36';
    public const S_CRAWL_BROWSER_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
    public const S_CRAWL_BROWSER_ACCEPT_LANGUAGE = 'de-DE,de;q=0.9,en;q=0.8';
    public const S_CRAWL_ROWS_PER_PAGE = 1000;
    public const S_CRAWL_STREAM_BATCH = 2000;
    public const S_CRAWL_RETRY_DELAY_SECONDS = 2;
    public const S_CRAWL_FETCH_ATTEMPTS = 3;
    public const S_CRAWL_UA_PROFILE_CRAWLER = 'crawler';
    public const S_CRAWL_UA_PROFILE_BROWSER = 'browser';

    // preview
    public const S_PREVIEW_NODE_ITEMS = 10;
    public const S_PREVIEW_ROWS = 5;
    public const S_PREVIEW_GEO_ROWS = 5;
    public const S_PREVIEW_COLUMNS = 12;

    // geo
    public const S_GEO_WFS_CAP_TIMEOUT = 20;
    public const S_GEO_WFS_FEATURE_TIMEOUT = 60;

}
