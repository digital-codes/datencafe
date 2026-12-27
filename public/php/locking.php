<?php

// session lock for the shared LOCAL model (serialized access); adapted from
// rag_demo/locking.php with the lock directory moved OUTSIDE the web root.

$globalLockHandles = [];

// lock dir/files must be USABLE ACROSS the accounts that run the php
// layer (relay web user AND cli crawls): group permissions allowed
// (0775 dir / 0664 files) — an existing too-strict dir/file is relaxed
// best-effort (owner report: the first creator locked the other user out)
function ensureGroupWritableDir($dir): void
{
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    if (is_dir($dir)) {
        $perms = fileperms($dir) & 0o777;
        if (($perms & 0o030) !== 0o030) { // group rw(x) missing
            @chmod($dir, 0775);
        }
    }
}

function getLockFilePath($name) {
    return sys_get_temp_dir() . '/agentLocks/' . preg_replace('/[^a-z0-9_\-]/i', '_', $name) . '.lock';
}

function acquireLock($name) {
    global $globalLockHandles;

    $filePath = getLockFilePath($name);
    ensureGroupWritableDir(dirname($filePath));

    $fp = fopen($filePath, 'c');
    if (is_file($filePath) && ((fileperms($filePath) & 0o060) !== 0o060)) { // group rw missing
        @chmod($filePath, 0664);
    }
    if (!$fp) {
        return false;
    }

    // blocking lock: waits until available (bounded by PHP max execution)
    if (!flock($fp, LOCK_EX)) {
        fclose($fp);
        return false;
    }

    ftruncate($fp, 0);
    fwrite($fp, getmypid() . "\n");
    $globalLockHandles[$name] = $fp;
    return true;
}

function releaseLock($name) {
    global $globalLockHandles;

    if (!isset($globalLockHandles[$name])) {
        return false;
    }
    $fp = $globalLockHandles[$name];
    flock($fp, LOCK_UN);
    fclose($fp);
    unset($globalLockHandles[$name]);
    return true;
}
