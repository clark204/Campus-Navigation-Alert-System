<?php

namespace App\Services\Assistant;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;

/**
 * The only class that talks to the Repohive Cloud AI Gateway (POST /api/ai/chat) and the only one that reads the key
 * (config assistant.gateway.key = CLIENT_AI_API_KEY). Server side only: the key is never sent to a browser or the app,
 * never logged, and never part of an exception message.
 *
 * Request: {system_prompt, knowledge, message, messages?} where `messages` is the earlier conversation
 * ([{role: user|assistant, content}]). Response: {success, message, model, usage: {prompt_tokens, completion_tokens,
 * total_tokens, estimated_cost}}. We don't rely on the gateway's own tool calls or JSON mode: App\Services\Assistant
 * asks for JSON in the prompt and parses it itself.
 */
class AiGateway
{
    public function isConfigured(): bool
    {
        return filled(config('assistant.gateway.key')) && filled(config('assistant.gateway.url'));
    }

    /**
     * @param  list<array{role: 'user'|'assistant', content: string}>  $history
     *
     * @throws AiGatewayException
     */
    public function chat(string $systemPrompt, string $knowledge, string $message, array $history = []): AiReply
    {
        if (! $this->isConfigured()) {
            throw new AiGatewayException('not_configured');
        }

        $body = ['system_prompt' => $systemPrompt, 'knowledge' => $knowledge, 'message' => $message];
        if ($history !== []) {
            $body['messages'] = [...$history, ['role' => 'user', 'content' => $message]];
        }

        try {
            $response = Http::acceptJson()
                ->asJson()
                ->withToken((string) config('assistant.gateway.key'))
                ->timeout((int) config('assistant.gateway.timeout', 25))
                ->connectTimeout(10)
                ->post((string) config('assistant.gateway.url'), $body);
        } catch (ConnectionException $exception) {
            throw new AiGatewayException(str_contains(strtolower($exception->getMessage()), 'timed out') ? 'timeout' : 'unreachable');
        }

        if ($response->status() === 429) {
            throw new AiGatewayException('gateway_busy');
        }

        if (! $response->successful()) {
            throw new AiGatewayException('gateway_'.$response->status());
        }

        $text = $response->json('message');
        if ($response->json('success') !== true || ! is_string($text) || trim($text) === '') {
            throw new AiGatewayException('bad_response');
        }

        $usage = (array) $response->json('usage', []);

        return new AiReply(
            text: trim($text),
            model: is_string($response->json('model')) ? $response->json('model') : null,
            promptTokens: (int) ($usage['prompt_tokens'] ?? 0),
            completionTokens: (int) ($usage['completion_tokens'] ?? 0),
            totalTokens: (int) ($usage['total_tokens'] ?? 0),
            estimatedCost: (float) ($usage['estimated_cost'] ?? 0),
        );
    }
}
