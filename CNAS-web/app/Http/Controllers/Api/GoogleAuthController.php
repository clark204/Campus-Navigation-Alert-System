<?php

namespace App\Http\Controllers\Api;

use App\Enums\LoginMethod;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\Google\GoogleIdTokenVerifier;
use App\Services\Google\GoogleSignIn;
use App\Services\Google\GoogleSignInException;
use App\Services\SignIns;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * The app's "Continue with Google" and Account → Google account. The app sends only the ID token Google gave it; the
 * server checks it (GoogleIdTokenVerifier) and decides everything else (GoogleSignIn), like the website. Refusals are
 * 422 on "id_token" with the message to show. docs/registration.md "Sign in with Google".
 */
class GoogleAuthController extends Controller
{
    /**
     * POST /api/auth/google {id_token, device_name}: the same answer as POST /api/login ({token, user}).
     */
    public function login(Request $request, GoogleIdTokenVerifier $verifier, GoogleSignIn $google, SignIns $signIns): JsonResponse
    {
        $validated = $this->validateToken($request, ['device_name' => ['required', 'string', 'max:255']]);

        $user = $this->refusedOn422(fn () => $google->findUser($verifier->verify($validated['id_token'])));

        return $signIns->issueToken($request, $user, trim($validated['device_name']), LoginMethod::Google);
    }

    /**
     * POST /api/account/google {id_token}: link this Google account to the signed-in user. Answers {message, user}.
     */
    public function link(Request $request, GoogleIdTokenVerifier $verifier, GoogleSignIn $google): JsonResponse
    {
        $validated = $this->validateToken($request);
        $user = $request->user();

        $this->refusedOn422(fn () => $google->link($user, $verifier->verify($validated['id_token'])));

        return $this->userAnswer($user, GoogleSignIn::LINKED_MESSAGE);
    }

    /**
     * DELETE /api/account/google. Answers {message, user}.
     */
    public function unlink(Request $request, GoogleSignIn $google): JsonResponse
    {
        $user = $request->user();

        $this->refusedOn422(fn () => $google->unlink($user));

        return $this->userAnswer($user, GoogleSignIn::UNLINKED_MESSAGE);
    }

    /**
     * @param  array<string, mixed>  $rules
     * @return array<string, string>
     */
    private function validateToken(Request $request, array $rules = []): array
    {
        abort_unless(GoogleSignIn::enabledInApp(), 404);

        return $request->validate(['id_token' => ['required', 'string', 'max:4096'], ...$rules], [
            'id_token.required' => 'Google didn’t send a sign-in. Please try again.',
        ]);
    }

    /**
     * @template T
     *
     * @param  callable(): T  $action
     * @return T
     */
    private function refusedOn422(callable $action): mixed
    {
        try {
            return $action();
        } catch (GoogleSignInException $exception) {
            throw ValidationException::withMessages(['id_token' => $exception->getMessage()]);
        }
    }

    private function userAnswer(User $user, string $message): JsonResponse
    {
        return response()->json(['message' => $message, 'user' => new UserResource($user->loadMissing(['college', 'program']))]);
    }
}
