<?php
declare(strict_types=1);


// Generate a new RSA key pair
$key = openssl_pkey_new([
    'digest_alg' => 'sha256',
    'private_key_bits' => 2048,
    'private_key_type' => OPENSSL_KEYTYPE_RSA,
]);

// Extract the private and public keys in PEM format
openssl_pkey_export($key, $privateKey);
$publicKey = openssl_pkey_get_details($key)['key'];
echo( "Public:" . $publicKey . PHP_EOL);
echo( "Private:" . $privateKey . PHP_EOL);

// keys are printed to stdout only — redirect/pipe them into a location
// OUTSIDE the web root and point config.php at those paths
echo("Store the keys outside the served tree, then configure config.php" . PHP_EOL);


?>

