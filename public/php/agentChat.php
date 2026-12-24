<?php
declare(strict_types=1);

// AGENT chat proxy (phase 08): thin, stateless relay in front of
// OpenAI-compatible chat-completions endpoints. Adapted from
// digital-codes/rag_demo (public/php/llamaChat.php + remoteLlm.php and
// locking.php). Responsibilities — and nothing else:
//   - datencafe JWT check (same accessLib key/jti mechanics as
//     corsProxyExec2.php, extended to read the role claim)
//   - tier routing: user "any" / role "dummy" -> [LOCAL] (with locking),
//     role "user" -> [REMOTE] default or a named per-model entry
//   - forward the client's `messages` array (conversation history lives
//     client-side; the proxy is stateless) and optional `tools`/`tool_choice`
//   - provider body quirks (mistral: temperature only; deepinfra:
//     temperature+seed; ollama: stream=false) and server-side size caps
//   - mistral-5 reasoning adaptations, gated on "mistral" in the url
//     (deepinfra is lenient on all four and keeps the plain wire; see
//     docs/model-eval-remote-test-2026-12-19.md "deployment findings"):
//     message-order sanitizer (orphaned tool results dropped, un-answered
//     salvo call ids flushed as [skipped] results, trailing plain
//     assistant marked prefix=true), tool-schema guard (php's empty-map
//     round-trip {} -> [] rebuilt as {}), 3051 temperature retry safety
//     net (known mistral-5* model ids never receive temperature at all)
//     and typed-block content normalization
// The client owns the tool loop; the proxy never interprets tool semantics.

header("Access-Control-Allow-Headers: *");
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: POST, OPTIONS');

use Lcobucci\JWT\Token\Parser;
use Lcobucci\JWT\Validation\Validator;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Validation\Constraint\IdentifiedBy;
use Lcobucci\JWT\Validation\Constraint\LooseValidAt;
use Lcobucci\JWT\Encoding\CannotDecodeContent;
use Lcobucci\JWT\Token\InvalidTokenStructure;
use Lcobucci\JWT\Token\UnsupportedHeaderFound;
use Lcobucci\JWT\UnencryptedToken;
use Lcobucci\Clock\SystemClock;
use Lcobucci\JWT\Signer\Key\InMemory;
use Lcobucci\JWT\Signer\Rsa\Sha256;
use Lcobucci\JWT\Validation\Constraint\SignedWith;

require 'vendor/autoload.php';
require_once __DIR__ . '/generatedConstants.php';

// deployment configuration via accessLib: basedir-first (basedir.txt),
// ./-dev copies for local access only; fail safe: "no config path" 500
require_once __DIR__ . '/accessLib.php';
$__FILES = accessFiles();
if (!accessConfigOk($__FILES)) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit('no config path: provide basedir.txt + access.ini (JTI) + public.pem + users.csv in the basedir');
}
$CONFIG['jti_claim'] = $__FILES['jti'];
$CONFIG['public_pem'] = $__FILES['public'];

// agent configuration (config.ini.example; basedir copy wins when deployed,
// see accessLib accessConfigIniFile(); fail safe: 500)
if (!is_file(accessConfigIniFile())) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit('Agent not configured: copy config.ini.example to config.ini');
}
$INI = parse_ini_file(accessConfigIniFile(), true, INI_SCANNER_TYPED);
$LOCAL = is_array($INI['LOCAL'] ?? null) ? $INI['LOCAL'] : null;
$REMOTE = is_array($INI['REMOTE'] ?? null) ? $INI['REMOTE'] : null;
$LIMITS = is_array($INI['LIMITS'] ?? null) ? $INI['LIMITS'] : [];
if (!$LOCAL || !$REMOTE) {
    http_response_code(Shared::S_HTTP_SERVER_ERROR);
    exit('Agent config invalid: [LOCAL] and [REMOTE] sections required');
}

$jti_claim = $CONFIG['jti_claim'];

// public key for token verification — resolved by accessLib with the
// basedir-first rule (the old localhost hard-code __DIR__/public.pem is
// gone: a deployed basedir governs local runs too)
$public_file = $CONFIG['public_pem'] ?? '';
$publicKey = file_get_contents($public_file);

function checkToken($token, $publicKey)
{
    global $jti_claim;
    $parser = new Parser(new JoseEncoder());
    $tok = $parser->parse($token);

    // Verify the signature with the public key (RS256) and the jti claim
    $check = InMemory::plainText($publicKey);
    $validator = new Validator();
    if (!$validator->validate($tok, new SignedWith(new Sha256(), $check))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    if (!$validator->validate($tok, new IdentifiedBy($jti_claim))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
    if (!$validator->validate($tok, new LooseValidAt($clock))) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
}

function parseTokenFull($token): array
{
    global $publicKey;
    $parser = new Parser(new JoseEncoder());
    try {
        $tok = $parser->parse($token);
    } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
        http_response_code(Shared::S_HTTP_UNAUTHORIZED);
        exit('Unauthorized');
    }
    assert($tok instanceof UnencryptedToken);
    checkToken($token, $publicKey);
    return [
        'user' => (string) $tok->claims()->get('uid', ''),
        'role' => (string) $tok->claims()->get('role', 'user'),
    ];
}

// OPTIONS preflight
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit();
}

// auth (Bearer token, same origin login as the cors proxy)
$authHeader = $_SERVER['HTTP_AUTHORIZATION']
    ?? (function_exists('apache_request_headers') ? (apache_request_headers()['Authorization'] ?? null) : null)
    ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? null;
if (!$authHeader) {
    http_response_code(Shared::S_HTTP_UNAUTHORIZED);
    exit('Unauthorized');
}
$claims = parseTokenFull(str_replace('Bearer ', '', $authHeader));
$user = $claims['user'];
$role = $claims['role'];
if ($user === '') {
    http_response_code(Shared::S_HTTP_UNAUTHORIZED);
    exit('Unauthorized');
}

// body
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) {
    http_response_code(Shared::S_HTTP_BAD_REQUEST);
    exit(json_encode(['status' => 'error', 'error' => 'Invalid JSON body']));
}

// limits (server-side hard caps; the client applies its own softer budget)
$maxMessages = (int) ($LIMITS['maxMessages'] ?? Shared::S_AGENT_MAX_MESSAGES);
$maxChars = (int) ($LIMITS['maxChars'] ?? Shared::S_AGENT_MAX_CHARS_TOTAL);
$maxTools = (int) ($LIMITS['maxTools'] ?? Shared::S_AGENT_MAX_TOOLS);

$messages = $data['messages'] ?? null;
if (!is_array($messages) || count($messages) === 0 || count($messages) > $maxMessages) {
    http_response_code(Shared::S_HTTP_BAD_REQUEST);
    exit(json_encode(['status' => 'error', 'error' => 'Invalid messages array']));
}
$totalChars = 0;
foreach ($messages as $m) {
    if (!is_array($m) || !isset($m['role'])) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid message']));
    }
    // forward messages intact after a light structural check: assistant
    // messages may carry tool_calls, tool messages must carry tool_call_id
    $r = (string) $m['role'];
    if (!in_array($r, ['system', 'user', 'assistant', 'tool'], true)) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid message role']));
    }
    // tool results arrive anchored (native tool_calls) or as labelled user
    // context (tagged-path results) — the relay forwards either as-is
    if (($r === 'system' || $r === 'user') && !is_string($m['content'] ?? null)) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Message without content']));
    }
    $totalChars += strlen((string) ($m['content'] ?? ''));
    if (isset($m['tool_calls']) && is_array($m['tool_calls'])) {
        $totalChars += strlen(json_encode($m['tool_calls']));
    }
}
if ($totalChars > $maxChars) {
    http_response_code(Shared::S_HTTP_PAYLOAD_TOO_LARGE);
    exit(json_encode(['status' => 'error', 'error' => 'Conversation exceeds size cap']));
}

$tools = $data['tools'] ?? null;
if ($tools !== null) {
    if (!is_array($tools) || count($tools) > $maxTools) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid tools array']));
    }
}
$toolChoice = $data['tool_choice'] ?? null;

$temperature = null;
if (isset($data['temperature'])) {
    $temperature = filter_var($data['temperature'], FILTER_VALIDATE_FLOAT);
    if ($temperature === false || $temperature < 0 || $temperature > 2) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid temperature']));
    }
}
$seed = null;
if (isset($data['seed']) && is_numeric($data['seed'])) {
    $seed = (int) $data['seed'];
}

// model selection: LOCAL tier ignores the requested model; REMOTE resolves
// the id against named entries (id.url/id.model/id.key/id.tier), failing on
// unknown ids or tiers that do not include the caller
$useLocal = ($user === 'any' || $role === 'dummy');
$provider = $useLocal ? 'local' : 'remote';
if ($useLocal) {
    // the LOCAL tier has exactly one model: an explicit model request
    // outside it is refused, never silently downgraded
    $requestModel = isset($data['model']) ? (string) $data['model'] : '';
    if ($requestModel !== '' && $requestModel !== (string) ($LOCAL['model'] ?? '')) {
        http_response_code(Shared::S_HTTP_BAD_REQUEST);
        exit(json_encode(['status' => 'error', 'error' => 'Model not available for this tier']));
    }
    $cfg = ['url' => (string) ($LOCAL['url'] ?? ''), 'model' => (string) ($LOCAL['model'] ?? ''), 'key' => (string) ($LOCAL['key'] ?? '')];
    if ($cfg['url'] === '' || $cfg['model'] === '') {
        http_response_code(Shared::S_HTTP_SERVER_ERROR);
        exit(json_encode(['status' => 'error', 'error' => 'LOCAL model not configured']));
    }
} else {
    $requestModel = isset($data['model']) ? (string) $data['model'] : '';
    if ($requestModel === '' || $requestModel === (string) ($REMOTE['model'] ?? '')) {
        $cfg = ['url' => (string) ($REMOTE['url'] ?? ''), 'model' => (string) ($REMOTE['model'] ?? ''), 'key' => (string) ($REMOTE['key'] ?? '')];
        if ($cfg['url'] === '' || $cfg['model'] === '') {
            http_response_code(Shared::S_HTTP_SERVER_ERROR);
            exit(json_encode(['status' => 'error', 'error' => 'REMOTE model not configured']));
        }
    } else {
        if (!preg_match('/^[A-Za-z0-9._-]{1,' . Shared::S_AGENT_MODEL_ID_PATTERN_MAX_LEN . '}$/', $requestModel)) {
            http_response_code(Shared::S_HTTP_BAD_REQUEST);
            exit(json_encode(['status' => 'error', 'error' => 'Invalid model id']));
        }
        $entryUrl = $REMOTE[$requestModel . '.url'] ?? null;
        $entryModel = $REMOTE[$requestModel . '.model'] ?? null;
        $entryKey = $REMOTE[$requestModel . '.key'] ?? '';
        $entryTier = (string) ($REMOTE[$requestModel . '.tier'] ?? 'user');
        if ($entryUrl === null || $entryModel === null || !in_array($entryTier, ['any', 'user'], true) || $entryTier !== 'user') {
            http_response_code(Shared::S_HTTP_BAD_REQUEST);
            exit(json_encode(['status' => 'error', 'error' => 'Model not available for this tier']));
        }
        $cfg = ['url' => (string) $entryUrl, 'model' => (string) $entryModel, 'key' => (string) $entryKey];
    }
}

// provider body quirks (kept from rag_demo's remoteQuery)
$url = $cfg['url'];
$body = [
    'model' => $cfg['model'],
    'messages' => $messages,
];
$isMistralUrl = stripos($url, 'mistral') !== false;
// mistral-5 reasoning models refuse an explicit temperature (3051:
// "temperature is controlled by reasoning_effort") — known mistral-5*
// ids never get the field, otherwise a cold request burns one guaranteed
// 3051 round-trip per call before the bounded retry fires (agent.log:
// one retry per request, 222 by 2026-12-24). Non-reasoning mistral
// models and deepinfra keep temperature; a config model chain can still
// land on an unknown reasoning id, so the 3051 retry in the model loop
// stays as the safety net.
if ($temperature !== null
    && ($isMistralUrl || stripos($url, 'deepinfra') !== false)
    && !($isMistralUrl && strpos((string) $cfg['model'], 'mistral-5') === 0)) {
    $body['temperature'] = $temperature;
}
if (stripos($url, 'deepinfra') !== false && $seed !== null) {
    $body['seed'] = $seed;
    $body['random_seed'] = $seed;
}
if (stripos($url, 'ollama') !== false) {
    $body['stream'] = false;
}
if (is_array($tools) && count($tools) > 0) {
    $body['tools'] = $tools;
    if ($toolChoice !== null) {
        $body['tool_choice'] = $toolChoice;
    }
}
$isMistral = $isMistralUrl;
if ($isMistral) {
    $body['messages'] = mistralSanitizeMessages($body['messages']);
    if (isset($body['tools']) && is_array($body['tools'])) {
        $body['tools'] = mistralFixToolSchemas($body['tools']);
    }
}
// reasoning_effort knob (improve-agent-mistral-loop-english-prompts):
// an optional per-section config value forwarded ONLY to reasoning-model
// (mistral) endpoints — deepinfra and other providers never see the field
// and an out-of-enum value fails safe (omitted). Cuts reasoning-model
// latency (observed >180 s hangs) when the deployment sets e.g. "low".
$REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
$reasoningEffort = strtolower(trim((string) ($REMOTE['reasoning_effort'] ?? '')));
if ($isMistral && !$useLocal && in_array($reasoningEffort, $REASONING_EFFORTS, true)) {
    $body['reasoning_effort'] = $reasoningEffort;
}

// LOCAL tier is serialized by a file lock (one shared model instance);
// logging goes to the server error log, never into the web root.
function agentLog(string $msg): void
{
    error_log("[agentChat] " . $msg);
}

// --- mistral-5 reasoning adaptations (mistral urls only) -------------------

// one tool response per call id (mistral codes 3230): drop tool results
// orphaned by client history trimming (no assistant tool_calls before
// them) and flush un-answered salvo call ids the client capped away with
// synthetic [skipped] results; a trailing plain assistant message gets
// mistral's prefix=true continuation flag (last role must be User, Tool
// or Assistant-with-prefix for serving)
function mistralCallAnnounced(array $messages, int $pos, $callId): bool
{
    for ($j = $pos - 1; $j >= 0; $j--) {
        $p = $messages[$j];
        if (($p['role'] ?? '') === 'assistant'
            && isset($p['tool_calls']) && is_array($p['tool_calls'])) {
            foreach ($p['tool_calls'] as $tc) {
                if (is_array($tc) && ($tc['id'] ?? null) === $callId) return true;
            }
        }
    }
    return false;
}

function mistralSanitizeMessages(array $messages): array
{
    $n = count($messages);
    $out = [];
    $pending = [];
    $flush = function () use (&$out, &$pending): void {
        foreach ($pending as $synth) $out[] = $synth;
        $pending = [];
    };
    for ($i = 0; $i < $n; $i++) {
        $m = $messages[$i];
        if (($m['role'] ?? '') === 'tool'
            && !mistralCallAnnounced($messages, $i, $m['tool_call_id'] ?? null)) {
            continue; // orphaned result: its assistant call was trimmed away
        }
        if (($m['role'] ?? '') !== 'tool') $flush();
        $out[] = $m;
        if (($m['role'] ?? '') === 'assistant'
            && isset($m['tool_calls']) && is_array($m['tool_calls'])) {
            $ids = [];
            foreach ($m['tool_calls'] as $tc) {
                if (is_array($tc) && isset($tc['id'])) $ids[$tc['id']] = $tc;
            }
            $answered = [];
            $j = $i + 1;
            while ($j < $n && ($messages[$j]['role'] ?? '') === 'tool') {
                $answered[(string) ($messages[$j]['tool_call_id'] ?? '')] = true;
                $j++;
            }
            foreach ($ids as $id => $tc) {
                if (isset($answered[$id])) continue;
                $pending[] = [
                    'role' => 'tool',
                    'tool_call_id' => $id,
                    'name' => (string) ($tc['function']['name'] ?? ''),
                    'content' => '[skipped]',
                ];
            }
        }
    }
    $flush();
    $last = count($out) - 1;
    if ($last >= 0 && ($out[$last]['role'] ?? '') === 'assistant'
        && !isset($out[$last]['tool_calls'])) {
        $out[$last]['prefix'] = true;
    }
    return $out;
}

// php's json round-trip turns the client's empty maps into lists, so
// {"type":"object","properties":{}} ships as properties [] — mistral
// code 3260 ("[] is not of type 'object'"); rebuild the schema
// dictionaries and drop empty required lists
function mistralFixSchemaRec($node)
{
    if (!is_array($node)) return $node;
    $out = [];
    foreach ($node as $k => $v) {
        if ($k === 'required' && is_array($v) && count($v) === 0) continue;
        $out[$k] = mistralFixSchemaRec($v);
    }
    return count($out) === 0 ? new stdClass() : $out;
}

function mistralFixToolSchemas(array $tools): array
{
    foreach ($tools as $i => $t) {
        if (!is_array($t) || !is_array($t['function'] ?? null)) continue;
        if (array_key_exists('parameters', $t['function'])) {
            $t['function']['parameters'] = mistralFixSchemaRec($t['function']['parameters']);
        }
        $tools[$i] = $t;
    }
    return $tools;
}

function remoteQuery(array $cfg, array $body, int $timeoutSec): array
{
    $payload = json_encode($body);
    $ch = curl_init($cfg['url']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
    curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, Shared::S_AGENT_CONNECT_TIMEOUT);
    curl_setopt($ch, CURLOPT_TIMEOUT, $timeoutSec);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Content-Type: application/json',
        'Authorization: Bearer ' . $cfg['key'],
    ]);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
    $response = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($response === false || $httpCode !== 200) {
        return [
            'status' => 'error',
            'error' => 'Upstream error (' . $httpCode . ')',
            'detail' => $curlErr !== '' ? $curlErr : substr((string) $response, 0, Shared::S_AGENT_UPSTREAM_ERROR_DETAIL_CUT),
        ];
    }
    $result = json_decode((string) $response, true);
    if (!is_array($result) || !isset($result['choices'][0]['message'])) {
        return ['status' => 'error', 'error' => 'Upstream returned no message'];
    }
    $message = $result['choices'][0]['message'];
    // mistral-5 reasoning models answer content as an ARRAY of typed
    // blocks ([{type:"thinking",...},{type:"text",...}]) — the client
    // contract is a plain string everywhere (plan parsing, trace, chip
    // display): join the text blocks, drop the thinking blocks
    if (isset($message['content']) && is_array($message['content'])) {
        $texts = [];
        foreach ($message['content'] as $block) {
            if (is_array($block)
                && ($block['type'] ?? '') === 'text'
                && is_string($block['text'] ?? null)) {
                $texts[] = $block['text'];
            }
        }
        $message['content'] = implode("\n", $texts);
    }
    // forward the full message object (content + optional tool_calls) as-is
    return ['status' => 'ok', 'message' => $message];
}

// transient upstream busy/timeout markers (hosted serverless models cap
// at e.g. 90 s and sometimes answer HTTP-200 with the failure wrapped in
// the assistant message instead of an error status)
function isTransientUpstream(string $text): bool
{
    $t = strtolower($text);
    foreach (['timed out', 'after all retries', 'returned none', 'overloaded', 'rate limit', 'agent failed', 'api failed'] as $needle) {
        if (strpos($t, $needle) !== false) return true;
    }
    return false;
}

$timeoutSec = (int) ($useLocal ? ($LOCAL['timeout'] ?? Shared::S_AGENT_LOCAL_TIMEOUT) : ($REMOTE['timeout'] ?? Shared::S_AGENT_DEFAULT_TIMEOUT));
if ($useLocal) {
    require __DIR__ . '/locking.php';
    $lock = acquireLock('agent');
    if (!$lock) {
        http_response_code(Shared::S_HTTP_UNAVAILABLE);
        exit(json_encode(['status' => 'error', 'error' => 'Server busy, try again later']));
    }
}
// model fallback chain (owner decision 2026-12-15): model_alt1/model_alt2
// in the SAME section (same url/key) are tried in order when the primary
// model errors or times out; with no alts configured the historic
// bounded same-model retry is kept. Named model entries (client-picked
// id.url/id.model) keep the same-model retry — their section alts may
// belong to a different provider. The whole chain shares timeoutSec.
$models = [(string) $cfg['model']];
if ($requestModel === '' || $requestModel === (string) ($REMOTE['model'] ?? '')) {
    $sectionCfg = $useLocal ? $LOCAL : $REMOTE;
    foreach (['alt1', 'alt2', 'alt3'] as $k) {
        $m = trim((string) ($sectionCfg['model_' . $k] ?? ''));
        if ($m !== '' && !in_array($m, $models, true)) $models[] = $m;
    }
}
if (count($models) === 1) $models[] = $models[0]; // historic same-model retry
agentLog("user=$user role=$role provider=$provider model=" . $cfg['model'] . ' messages=' . count($messages));
if (isset($data['debugStatus'])) {
    // design status BEFORE the call (nodes/edges/configs — no data rows)
    debugLog("status user=$user design=" . json_encode($data['debugStatus']));
}
debugLog("request user=$user provider=$provider model=" . $cfg['model'] . ' messages=' . json_encode($messages));
// the failure can arrive as an HTTP error OR as HTTP-200 with the error
// text inside the message content — both shapes count as a failed attempt
$attempt = null;
$response = null;
$startedAt = microtime(true);
for ($mi = 0; $mi < count($models); $mi++) {
    $attemptModel = $models[$mi];
    $remaining = $timeoutSec - (int) (microtime(true) - $startedAt);
    if ($mi > 0 && $remaining < 25) {
        debugLog("model chain -> budget spent, stopping after {$mi} attempt(s) (remaining {$remaining}s)");
        break;
    }
    if ($mi > 0) {
        debugLog("model fallback: {$models[$mi - 1]} failed -> trying {$attemptModel} (remaining {$remaining}s)");
        $body['model'] = $attemptModel;
        sleep(Shared::S_AGENT_FALLBACK_PAUSE_SECONDS);
    }
    $attempt = remoteQuery($cfg, $body, max(Shared::S_AGENT_ATTEMPT_MIN_BUDGET, min($timeoutSec, $remaining)));
    // mistral-5 reasoning models reject any explicit temperature (3051:
    // "temperature is controlled by reasoning_effort") — one bounded
    // retry without the field; afterwards the whole chain stays
    // temperature-free
    $errText = '';
    if ($attempt['status'] === 'error') {
        $errText = ($attempt['error'] ?? '') . ' ' . ($attempt['detail'] ?? '');
        if (isset($body['temperature'])
            && (strpos($errText, '3051') !== false
                || strpos($errText, 'temperature is controlled') !== false)) {
            unset($body['temperature']);
            debugLog('mistral 3051: retry without temperature');
            $attempt = remoteQuery($cfg, $body, max(Shared::S_AGENT_ATTEMPT_MIN_BUDGET, min($timeoutSec, $remaining)));
        }
    }
    $transient = $attempt['status'] === 'error'
        ? isTransientUpstream(($attempt['error'] ?? '') . ' ' . ($attempt['detail'] ?? ''))
        : isTransientUpstream((string) ($attempt['message']['content'] ?? ''));
    if ($attempt['status'] === 'ok' && !$transient) {
        $cfg['model'] = $attemptModel; // the badge shows what really answered
        $response = $attempt;
        break;
    }
    $err = $attempt['status'] === 'error' ? ($attempt['error'] ?? '') . ' ' . ($attempt['detail'] ?? '') : (string) ($attempt['message']['content'] ?? '');
    debugLog("upstream failed on model={$attemptModel}: " . substr($err, 0, Shared::S_AGENT_DEBUG_SUMMARY_CUT));
    $response = $attempt;
}

if ($useLocal) {
    releaseLock('agent');
}
if ($response['status'] === 'ok') {
    debugLog("response model=" . $cfg['model'] . ' message=' . json_encode($response['message']));
} else {
    debugLog("response FAILED: " . ($response['error'] ?? '') . ' ' . substr((string) ($response['detail'] ?? ''), 0, Shared::S_AGENT_DEBUG_DETAIL_CUT));
}

if ($response['status'] !== 'ok') {
    agentLog('upstream failure: ' . ($response['error'] ?? '?') . ' ' . ($response['detail'] ?? ''));
    http_response_code(Shared::S_HTTP_BAD_GATEWAY);
    exit(json_encode(['status' => 'error', 'error' => $response['error'] ?? 'Upstream error']));
}

// DEBUG flag echo (improve-agent-mistral-loop-english-prompts, cap-debug):
// [DEBUG] debug=true tells the CLIENT to surface every capped/truncated
// surface in the pane (cap-alert with site + clip settings) — the flag is
// public metadata (off by default), never keys or endpoints
$DEBUGFLAG = !empty($INI['DEBUG']['debug']);

echo json_encode([
    'status' => 'ok',
    'message' => $response['message'],
    'model' => $cfg['model'],
    'provider' => $provider,
    'debug' => $DEBUGFLAG,
], JSON_UNESCAPED_UNICODE);
