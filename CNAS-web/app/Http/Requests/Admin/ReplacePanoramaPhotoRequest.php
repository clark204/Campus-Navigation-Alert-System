<?php

namespace App\Http\Requests\Admin;

/**
 * Replacing the photo of a 360° photo point (a sharper shot of the same spot): the same photo rules as an upload,
 * without the name. Its errors go in their own bag, so they don't open the upload dialog on the list.
 */
class ReplacePanoramaPhotoRequest extends StorePanoramaRequest
{
    /** @var string */
    protected $errorBag = 'replace';

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return ['photo' => parent::rules()['photo']];
    }
}
