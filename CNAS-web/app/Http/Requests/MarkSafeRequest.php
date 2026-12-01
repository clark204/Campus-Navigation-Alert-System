<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

/**
 * "I'm safe" (SafetyCheckController). A guest's browser also sends where it is, to check they are on campus
 * (SafetyAnswerer::offCampusRefusal); accounts send nothing.
 */
class MarkSafeRequest extends FormRequest
{
    /**
     * Guests too, on the website (SafetyAnswerer); the app's API route is behind Sanctum.
     */
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return NeedHelpRequest::locationRules();
    }

    /**
     * @return array{latitude: float, longitude: float, accuracy: float|null}|null
     */
    public function location(): ?array
    {
        return NeedHelpRequest::locationFrom($this->validated());
    }
}
