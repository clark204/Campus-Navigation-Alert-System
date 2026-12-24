<?php

namespace App\Http\Requests\Admin;

use App\Http\Controllers\Admin\PanoramaController;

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

    /** The list opens again with this photo, so the error is about what is on the screen. */
    protected function getRedirectUrl(): string
    {
        return PanoramaController::toPhoto($this->route('panorama'))->getTargetUrl();
    }
}
