<?php

// session lock for the shared LOCAL model (serialized access); adapted from
// rag_demo/locking.php with the lock directory moved OUTSIDE the web root.

$globalLockHandles = [];

function getLockFilePath($name) {
    return sys_get_temp_dir() . '/agentLocks/' . preg_replace('/[^a-z0-9_\-]/i', '_', $name) . '.lock';
}

function acquireLock($name) {
    global $globalLockHandles;

    $filePath = getLockFilePath($name);
    if (!is_dir(dirname($filePath))) {
        mkdir(dirname($filePath), 0700, true);
    }

    $fp = fopen($filePath, 'c');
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
