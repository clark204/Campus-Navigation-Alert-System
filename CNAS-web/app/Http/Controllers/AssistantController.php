<?php

namespace App\Http\Controllers;

use App\Http\Requests\Assistant\AskAssistantRequest;
use App\Models\User;
use App\Services\Assistant\AiGatewayException;
use App\Services\Assistant\Assistant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * "Ask TCC NAV" for the web panel (session) and the app's Ask tab (Sanctum): the same JSON for both
 * (docs/assistant.md). Only the signed-in user's own conversation. Never sends anything: a concern draft is posted
 * by the client to the existing concerns endpoint after the user taps Send.
 */
class AssistantController extends Controller
{
    /** Shown as chips before the first question. */
    public const SUGGESTIONS = ['Where’s my next class?', 'Where is the Registrar?', 'Is there an alert?', 'Report a problem'];

    public function __construct(private Assistant $assistant) {}

    public function show(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return $this->noStore(response()->json(['data' => [
            'suggestions' => self::SUGGESTIONS,
            'history' => $this->assistant->history($user),
            'alert' => Assistant::activeAlert(),
            'max_length' => (int) config('assistant.max_length', 500),
        ]]));
    }

    public function store(AskAssistantRequest $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        try {
            $answer = $this->assistant->ask($user, $request->validated('message'));
        } catch (AiGatewayException $exception) {
            return $this->noStore(response()->json(['message' => $exception->getMessage()], 503));
        }

        return $this->noStore(response()->json(['data' => $answer]));
    }

    public function destroy(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $this->assistant->forget($user);

        return $this->noStore(response()->json(['message' => 'Conversation cleared.']));
    }

    private function noStore(JsonResponse $response): JsonResponse
    {
        return $response->header('Cache-Control', 'no-store, private');
    }
}
