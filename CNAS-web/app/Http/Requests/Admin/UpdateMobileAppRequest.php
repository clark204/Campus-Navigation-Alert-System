<?php

namespace App\Http\Requests\Admin;

use App\Http\Controllers\Admin\SettingsController;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Settings → Mobile app: the APK download link (https only), its version label and whether "Get the TCC NAV app" shows.
 * Errors go to their own bag ("mobileApp") so they show only on this tab.
 */
class UpdateMobileAppRequest extends FormRequest
{
    /** @var string */
    protected $errorBag = 'mobileApp';

    public function authorize(): bool
    {
        return $this->user()?->isAdmin() ?? false;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'url' => is_string($this->url) ? trim($this->url) : $this->url,
            'version' => is_string($this->version) ? trim($this->version) : $this->version,
            'enabled' => $this->boolean('enabled'),
        ]);
    }

    /**
     * @return array<string, list<mixed>>
     */
    public function rules(): array
    {
        return [
            'url' => ['nullable', 'required_if:enabled,true', 'string', 'max:2048', 'url:https'],
            'version' => ['nullable', 'string', 'max:20', 'regex:/^[0-9A-Za-z][0-9A-Za-z.\-+ ]*$/'],
            'enabled' => ['boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'url.required_if' => 'Add the download link before turning this on.',
            'url.url' => 'Enter the full download link starting with https://.',
            'url.max' => 'Keep the link to 2048 characters or fewer.',
            'version.max' => 'Keep the version to 20 characters or fewer, like 1.0.0.',
            'version.regex' => 'Use letters, numbers and dots for the version, like 1.0.0.',
        ];
    }

    /**
     * @return array{url: ?string, version: ?string, enabled: bool}
     */
    public function settings(): array
    {
        return [
            'url' => $this->validated('url'),
            'version' => $this->validated('version'),
            'enabled' => (bool) $this->validated('enabled'),
        ];
    }

    protected function getRedirectUrl(): string
    {
        return SettingsController::tabUrl('mobile-app');
    }
}
