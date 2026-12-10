<?php

// Router for PHP's built-in dev server (php -S). Real files and directories
// (including *.php scripts) are served by the built-in server; everything else
// falls through to the SPA entry point so vue-router deep links work.

$uri = urldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?? '/');
$file = __DIR__ . $uri;

if ($uri !== '/' && (is_file($file) || is_dir($file))) {
    return false;
}

header('Content-Type: text/html; charset=utf-8');
readfile(__DIR__ . '/index.html');
