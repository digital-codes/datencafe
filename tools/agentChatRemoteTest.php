<?php
declare(strict_types=1);

// ---------------------------------------------------------------------------
// REFERENCE COPY, NOT WIRED INTO THE RUNTIME (owner decision 2026-12-19,
// model eval session): this is the adapted agentChat.php that was live
// during the [REMOTE-TEST] mistral-5 evaluation and reverted afterwards —
// public/php/agentChat.php stays at the committed baseline. Name it
// agentChat.php in a deployment php dir to activate the tier.
//
// What it adds on top of the baseline (diff documented in
// docs/model-eval-remote-test-2026-12-19.md, "deployment findings"):
//   1. [REMOTE-TEST] tier: role "test" in the JWT routes to the
//      [REMOTE-TEST] config section (own url/model/key/timeout + section
//      model_alt chain); needs a users.csv row "name,bcrypt,test,*,*" or a
//      minted role-test token.
//   2. Temperature-3051 retry: mistral-5 reasoning models reject any
//      explicit temperature (sampling is reasoning_effort-controlled) —
//      one bounded retry without the field.
//   3. Content normalization: mistral-5 answers message.content as an
//      array of typed blocks; joined to the plain string the client
//      expects (text blocks only, thinking dropped).
//   4. Message-order sanitizer: drops orphaned tool results after history
//      trimming and appends synthetic "[skipped]" results for salvo call
//      ids the client caps away (mistral codes 3230); marks a trailing
//      plain assistant message "prefix": true (continuation prefill).
//   5. Tool-schema guard: php's json round-trip turns the client's
//      properties {} into []; mistral (code 3260) needs them rebuilt as
//      JSON objects; empty required lists dropped.
// Without 1-5 a [REMOTE-TEST] mistral run DEGRADES to the client's
// text-mode fallback (tool wires answer HTTP 400). deepinfra [REMOTE] is
// unaffected — quirks are gated on "mistral" in the url.
// ---------------------------------------------------------------------------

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

// deployment configuration via accessLib: basedir-first (basedir.txt),
// ./-dev copies for local access only; fail safe: "no config path" 500
require_once __DIR__ . '/accessLib.php';
$__FILES = accessFiles();
if (!accessConfigOk($__FILES)) {
    http_response_code(500);
    exit('no config path: provide basedir.txt + access.ini (JTI) + public.pem + users.csv in the basedir');
}
$CONFIG['jti_claim'] = $__FILES['jti'];
$CONFIG['public_pem'] = $__FILES['public'];

// agent configuration (config.ini.example; basedir copy wins when deployed,
// see accessLib accessConfigIniFile(); fail safe: 500)
if (!is_file(accessConfigIniFile())) {
    http_response_code(500);
    exit('Agent not configured: copy config.ini.example to config.ini');
}
$INI = parse_ini_file(accessConfigIniFile(), true, INI_SCANNER_TYPED);
$LOCAL = is_array($INI['LOCAL'] ?? null) ? $INI['LOCAL'] : null;
$REMOTE = is_array($INI['REMOTE'] ?? null) ? $INI['REMOTE'] : null;
$RTEST = is_array($INI['REMOTE-TEST'] ?? null) ? $INI['REMOTE-TEST'] : null;
$LIMITS = is_array($INI['LIMITS'] ?? null) ? $INI['LIMITS'] : [];
if (!$LOCAL || !$REMOTE) {
    http_response_code(500);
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
        http_response_code(401);
        exit('Unauthorized');
    }
    if (!$validator->validate($tok, new IdentifiedBy($jti_claim))) {
        http_response_code(401);
        exit('Unauthorized');
    }
    $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
    if (!$validator->validate($tok, new LooseValidAt($clock))) {
        http_response_code(401);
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
        http_response_code(401);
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
    http_response_code(401);
    exit('Unauthorized');
}
$claims = parseTokenFull(str_replace('Bearer ', '', $authHeader));
$user = $claims['user'];
$role = $claims['role'];
if ($user === '') {
    http_response_code(401);
    exit('Unauthorized');
}

// body
$data = json_decode(file_get_contents('php://input'), true);
if (!is_array($data)) {
    http_response_code(400);
    exit(json_encode(['status' => 'error', 'error' => 'Invalid JSON body']));
}

// limits (server-side hard caps; the client applies its own softer budget)
$maxMessages = (int) ($LIMITS['maxMessages'] ?? 32);
$maxChars = (int) ($LIMITS['maxChars'] ?? 120000);
$maxTools = (int) ($LIMITS['maxTools'] ?? 16);

$messages = $data['messages'] ?? null;
if (!is_array($messages) || count($messages) === 0 || count($messages) > $maxMessages) {
    http_response_code(400);
    exit(json_encode(['status' => 'error', 'error' => 'Invalid messages array']));
}
$totalChars = 0;
foreach ($messages as $m) {
    if (!is_array($m) || !isset($m['role'])) {
        http_response_code(400);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid message']));
    }
    // forward messages intact after a light structural check: assistant
    // messages may carry tool_calls, tool messages must carry tool_call_id
    $r = (string) $m['role'];
    if (!in_array($r, ['system', 'user', 'assistant', 'tool'], true)) {
        http_response_code(400);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid message role']));
    }
    // tool results arrive anchored (native tool_calls) or as labelled user
    // context (tagged-path results) — the relay forwards either as-is
    if (($r === 'system' || $r === 'user') && !is_string($m['content'] ?? null)) {
        http_response_code(400);
        exit(json_encode(['status' => 'error', 'error' => 'Message without content']));
    }
    $totalChars += strlen((string) ($m['content'] ?? ''));
    if (isset($m['tool_calls']) && is_array($m['tool_calls'])) {
        $totalChars += strlen(json_encode($m['tool_calls']));
    }
}
if ($totalChars > $maxChars) {
    http_response_code(413);
    exit(json_encode(['status' => 'error', 'error' => 'Conversation exceeds size cap']));
}

$tools = $data['tools'] ?? null;
if ($tools !== null) {
    if (!is_array($tools) || count($tools) > $maxTools) {
        http_response_code(400);
        exit(json_encode(['status' => 'error', 'error' => 'Invalid tools array']));
    }
}
$toolChoice = $data['tool_choice'] ?? null;

$temperature = null;
if (isset($data['temperature'])) {
    $temperature = filter_var($data['temperature'], FILTER_VALIDATE_FLOAT);
    if ($temperature === false || $temperature < 0 || $temperature > 2) {
        http_response_code(400);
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
        http_response_code(400);
        exit(json_encode(['status' => 'error', 'error' => 'Model not available for this tier']));
    }
    $cfg = ['url' => (string) ($LOCAL['url'] ?? ''), 'model' => (string) ($LOCAL['model'] ?? ''), 'key' => (string) ($LOCAL['key'] ?? '')];
    if ($cfg['url'] === '' || $cfg['model'] === '') {
        http_response_code(500);
        exit(json_encode(['status' => 'error', 'error' => 'LOCAL model not configured']));
    }
} else {
    $requestModel = isset($data['model']) ? (string) $data['model'] : '';
    if ($requestModel === '' || $requestModel === (string) ($REMOTE['model'] ?? '')) {
        $cfg = ['url' => (string) ($REMOTE['url'] ?? ''), 'model' => (string) ($REMOTE['model'] ?? ''), 'key' => (string) ($REMOTE['key'] ?? '')];
        if ($cfg['url'] === '' || $cfg['model'] === '') {
            http_response_code(500);
            exit(json_encode(['status' => 'error', 'error' => 'REMOTE model not configured']));
        }
    } else {
        if (!preg_match('/^[A-Za-z0-9._-]{1,64}$/', $requestModel)) {
            http_response_code(400);
            exit(json_encode(['status' => 'error', 'error' => 'Invalid model id']));
        }
        $entryUrl = $REMOTE[$requestModel . '.url'] ?? null;
        $entryModel = $REMOTE[$requestModel . '.model'] ?? null;
        $entryKey = $REMOTE[$requestModel . '.key'] ?? '';
        $entryTier = (string) ($REMOTE[$requestModel . '.tier'] ?? 'user');
        if ($entryUrl === null || $entryModel === null || !in_array($entryTier, ['any', 'user'], true) || $entryTier !== 'user') {
            http_response_code(400);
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
if ($temperature !== null && (stripos($url, 'mistral') !== false || stripos($url, 'deepinfra') !== false)) {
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

// LOCAL tier is serialized by a file lock (one shared model instance);
// logging goes to the server error log, never into the web root.
function agentLog(string $msg): void
{
    error_log("[agentChat] " . $msg);
}

function remoteQuery(array $cfg, array $body, int $timeoutSec): array
{
    $payload = json_encode($body);
    $ch = curl_init($cfg['url']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
    curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTP | CURLPROTO_HTTPS);
    curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 10);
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
            'detail' => $curlErr !== '' ? $curlErr : substr((string) $response, 0, 400),
        ];
    }
    $result = json_decode((string) $response, true);
    if (!is_array($result) || !isset($result['choices'][0]['message'])) {
        return ['status' => 'error', 'error' => 'Upstream returned no message'];
    }
    // forward the full message object (content + optional tool_calls) as-is
    return ['status' => 'ok', 'message' => $result['choices'][0]['message']];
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

$timeoutSec = (int) ($useLocal ? ($LOCAL['timeout'] ?? 180) : ($REMOTE['timeout'] ?? 180));
if ($useLocal) {
    require __DIR__ . '/locking.php';
    $lock = acquireLock('agent');
    if (!$lock) {
        http_response_code(503);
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
        sleep(3);
    }
    $attempt = remoteQuery($cfg, $body, max(25, min($timeoutSec, $remaining)));
    $transient = $attempt['status'] === 'error'
        ? isTransientUpstream(($attempt['error'] ?? '') . ' ' . ($attempt['detail'] ?? ''))
        : isTransientUpstream((string) ($attempt['message']['content'] ?? ''));
    if ($attempt['status'] === 'ok' && !$transient) {
        $cfg['model'] = $attemptModel; // the badge shows what really answered
        $response = $attempt;
        break;
    }
    $err = $attempt['status'] === 'error' ? ($attempt['error'] ?? '') . ' ' . ($attempt['detail'] ?? '') : (string) ($attempt['message']['content'] ?? '');
    debugLog("upstream failed on model={$attemptModel}: " . substr($err, 0, 200));
    $response = $attempt;
}

if ($useLocal) {
    releaseLock('agent');
}
if ($response['status'] === 'ok') {
    debugLog("response model=" . $cfg['model'] . ' message=' . json_encode($response['message']));
} else {
    debugLog("response FAILED: " . ($response['error'] ?? '') . ' ' . substr((string) ($response['detail'] ?? ''), 0, 400));
}

if ($response['status'] !== 'ok') {
    agentLog('upstream failure: ' . ($response['error'] ?? '?') . ' ' . ($response['detail'] ?? ''));
    http_response_code(502);
    exit(json_encode(['status' => 'error', 'error' => $response['error'] ?? 'Upstream error']));
}

echo json_encode([
    'status' => 'ok',
    'message' => $response['message'],
    'model' => $cfg['model'],
    'provider' => $provider,
], JSON_UNESCAPED_UNICODE);
