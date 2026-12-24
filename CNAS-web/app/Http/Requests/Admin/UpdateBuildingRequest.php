<?php

namespace App\Http\Requests\Admin;

use App\Models\Building;
use Illuminate\Foundation\Http\FormRequest;

/**
 * Editing a building's name and landmark name. Everything else about a building comes from the other app.
 */
class UpdateBuildingRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->isAdmin() ?? false;
    }

    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:'.Building::NAME_MAX],
            'landmark_name' => ['nullable', 'string', 'max:'.Building::LANDMARK_MAX],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'name.required' => 'Enter the name students see.',
            'name.max' => 'Keep the name to '.Building::NAME_MAX.' characters or fewer.',
            'landmark_name.max' => 'Keep the name in directions to '.Building::LANDMARK_MAX.' characters or fewer.',
        ];
    }
}
