<?php

namespace App\Services\Google;

use RuntimeException;

/**
 * Google sign-in or linking was refused. The message is ready to show (a toast on the web, 422 on the API).
 */
class GoogleSignInException extends RuntimeException {}
