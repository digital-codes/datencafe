<?php

declare(strict_types=1);

header("Access-Control-Allow-Headers: *");
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');

use Lcobucci\JWT\Encoding\ChainedFormatter;
use Lcobucci\JWT\Encoding\JoseEncoder;
use Lcobucci\JWT\Signer\Key\InMemory;
//use Lcobucci\JWT\Signer\Hmac\Sha256;
use Lcobucci\JWT\Signer\Rsa\Sha256;
use Lcobucci\JWT\Token\Builder;

// for validation
use Lcobucci\JWT\Token\Parser;
use Lcobucci\JWT\Validation\Validator;
use Lcobucci\JWT\Validation\Constraint\SignedWith;
use Lcobucci\JWT\Validation\Constraint\IdentifiedBy;
use Lcobucci\JWT\Validation\Constraint\LooseValidAt;
use Lcobucci\JWT\Encoding\CannotDecodeContent;
use Lcobucci\JWT\Token\InvalidTokenStructure;
use Lcobucci\JWT\Token\UnsupportedHeaderFound;
use Lcobucci\JWT\UnencryptedToken;
use Lcobucci\Clock\SystemClock;
//

require 'vendor/autoload.php';

// upgrade to public key

// cors proxy login — auth resolution via accessLib.php (phase 08: rag_demo
// style basedir.txt + access.ini + users.csv; config.php remains the
// fallback for existing deployments). Fail safe: 500.
require_once __DIR__ . '/accessLib.php';
if (!is_file(accessFiles()['access']) && !is_file(__DIR__ . '/config.php')) {
    http_response_code(500);
    exit('Proxy not configured: provide access.ini (basedir) or config.php');
}
$__FILES = accessFiles();
$csv_file = $__FILES['csv'];
$public_file = $__FILES['public'];
$private_file = $__FILES['private'];

// Define the jti claim for JWT
$jti_claim = $__FILES['jti'];


function sanitizeUsername($username) {
  $username = filter_var($username, FILTER_SANITIZE_STRING);
  $username = trim($username);
  return $username;
}

function sanitizePassword($password) {
  $password = filter_var($password, FILTER_SANITIZE_STRING);
  $password = trim($password);
  return $password;
}

function extractUsernameAndPassword() {
    $username = '';
    $password = '';
  
    // Check if the request method is POST
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
      // Get the raw POST data
      $postData = file_get_contents('php://input');
      $params = json_decode($postData, true);

      // Extract the username and password from the parameters
      if (isset($params['username']) && isset($params['password'])) {
        $username = $params['username'];
        $password = $params['password'];
      }
    }
  
    return array('username' => $username, 'password' => $password);
  }

function parseToken($token) {
  checkToken($token);
  $parser = new Parser(new JoseEncoder());

  try {
      $tok = $parser->parse($token);
  } catch (CannotDecodeContent | InvalidTokenStructure | UnsupportedHeaderFound $e) {
      http_response_code(401);
      echo json_encode(array("error" => "Invalid username or password"));
      die();
  }
  assert($tok instanceof UnencryptedToken);
  $user = $tok->claims()->get('uid'); 
  //echo("User: " . $user . PHP_EOL);
  return $user;
  
}

function checkToken($token,$publicKey) {
  global $jti_claim;
  $parser = new Parser(new JoseEncoder());
  $tok = $parser->parse($token);

  // Create a key object from the public key
  $check = InMemory::plainText($publicKey);

  // Verify the signature using the SHA-256 algorithm and the public key
  $validator = new Validator();
  $algorithm    = new Sha256();

  if (! $validator->validate($tok,  new SignedWith($algorithm,$check))) {
      http_response_code(401);
      echo json_encode(array("error" => "Invalid username or password"));
      die();
  }

  $clock = new SystemClock(new DateTimeZone(date_default_timezone_get()));
  if (! $validator->validate($tok, new LooseValidAt($clock))) {
      http_response_code(401);
      echo json_encode(array("error" => "Invalid username or password"));
      die();
  }
}

// https://lcobucci-jwt.readthedocs.io/en/4.3.0/issuing-tokens/  
function makeToken($username, $role = "user", $durationMinutes = 240) {
  global $public_file, $private_file, $jti_claim;

  //echo("Files: " . $public_file . PHP_EOL);
  // read public and private key
  $publicKey = file_get_contents($public_file);
  $privateKey = file_get_contents($private_file);

  //echo( "Public:" . $publicKey . PHP_EOL);
  //echo( "Private:" . $privateKey . PHP_EOL);
  
  $tokenBuilder = (new Builder(new JoseEncoder(), ChainedFormatter::default()));
  $verifyKey = InMemory::plainText($privateKey); // 
  $algorithm    = new Sha256();
  
  $now   = new DateTimeImmutable();
  $token = $tokenBuilder
      // Configures the issuer (iss claim)
      ->issuedBy('https://daten.cafe')
      // Configures the audience (aud claim)
      ->permittedFor('https://daten.cafe')
      // Configures the id (jti claim)
      ->identifiedBy($jti_claim)
      // Configures the time that the token was issue (iat claim)
      ->issuedAt($now)
      // Configures the time that the token can be used (nbf claim)
      ->canOnlyBeUsedAfter($now->modify('-1 hour'))  // client should use UTC but not guaranteed
      // Configures the expiration time of the token (exp claim)
      ->expiresAt($now->modify("+{$durationMinutes} minutes"))
      // Configures a new claim, called "uid"
      ->withClaim('uid', $username)
      // user tier (phase 05): "user" for real accounts, "dummy" for the
      // demo/test account and forced localhost logins — lets the app and
      // later phases distinguish limited users from full users
      ->withClaim('role', $role)
      // Configures a new header, called "foo"
      //->withHeader('foo', 'bar')
      // Builds a new token
      ->getToken($algorithm, $verifyKey);

      return $token->toString();
}

function login() {
    global $csv_file, $public_file, $private_file, $token_exp_time;
    // check if we are running on localhost. forced login then
    //echo("Server:" . ($_SERVER === null)?"null":"x" . PHP_EOL);
    if (($_SERVER === null) || ($_SERVER['SERVER_NAME'] === 'localhost') || ($_SERVER['REMOTE_ADDR'] === '127.0.0.1')) {
      // forced demo session only when FORCECHECK is not set (accessLib)
      if (!empty(accessIni()['FORCECHECK'])) {
        http_response_code(401);
        exit(json_encode(array("error" => "FORCECheck: localhost demo login disabled")));
      }
      $csv_file = accessFiles()['csv'];
      $public_file = accessFiles()['public'];
      $private_file = accessFiles()['private'];
      $token = makeToken("LOCALHOST", "dummy"); // forced localhost login is a demo session

      $publicKey = file_get_contents($public_file);
      checkToken($token,$publicKey); // throws on error here 
      echo json_encode(array("token" => $token,"key" => $publicKey));
      return;
    }

    // Extract the username and password from the request
    $params = extractUsernameAndPassword();
    $username = $params['username'];
    $password = $params['password'];
    
    // Check if the username and password are provided
    if (empty($username) || empty($password)) {
        http_response_code(400);
        echo json_encode(array("error" => "Missing username or password"));
        return;
    }
    
    // Sanitize the inputs
    $username = sanitizeUsername($username);
    $password = sanitizePassword($password);
    
    // Check if the CSV file exists
    if (!file_exists($csv_file)) {
        http_response_code(500);
        echo json_encode(array("error" => "Internal server error"));
        return;
    }
    
    // Open the CSV file for reading
    if (($handle = fopen($csv_file, "r")) !== FALSE) {
        // Loop through the CSV rows
        while (($data = fgetcsv($handle, 1000, ",")) !== FALSE) {
        // Check if the username and password match
        // password must behashed like so:
        // $hashed_pwd = ( password_hash($the_password, PASSWORD_DEFAULT ));
        // and verified like so
        // password_verify(user_input,$hashed_pwd);
        // true if OK
        if ($data[0] === $username && password_verify($password, $data[1])) {
            // third column (optional) carries the user tier; default "user"
            $role = isset($data[2]) && $data[2] !== "" ? trim($data[2]) : "user";
            $duration = 240; // default token life: 4 hours (phase 05 window)
            if (isset($data[3]) && $data[3] !== '' && (int) $data[3] > 0) {
              $duration = min((int) $data[3], 1440); // cap 24 hours
            }
            $token = makeToken($username, $role, $duration);
            $publicKey = file_get_contents($public_file);
            checkToken($token,$publicKey); // throws on error here 
            echo json_encode(array("token" => $token,"key" => $publicKey));
            return;
        }
        }
        fclose($handle);
    }
    
    // If we reach this point, the username or password is invalid
    http_response_code(401);
    echo json_encode(array("error" => "Invalid username or password"));
    }

    login();


?>



