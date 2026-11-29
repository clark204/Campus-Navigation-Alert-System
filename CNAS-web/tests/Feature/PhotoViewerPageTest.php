<?php

namespace Tests\Feature;

use Tests\TestCase;

/**
 * /app/photo-viewer is the bare 360° viewer the mobile app shows in a WebView: open to everyone (the photos are
 * already public through /api/map), no site header, kept out of search engines. It loads the photos itself from
 * /api/map, by a link without the host: a phone reaching a dev PC by its LAN address can't reach APP_URL's localhost.
 */
class PhotoViewerPageTest extends TestCase
{
    public function test_the_app_never_gets_an_old_copy_of_the_page_from_its_cache(): void
    {
        $response = $this->get(route('app.photo-viewer'))->assertOk();

        $this->assertStringContainsString('no-store', (string) $response->headers->get('Cache-Control'));
    }

    public function test_guests_get_the_bare_viewer_page(): void
    {
        $this->get(route('app.photo-viewer'))
            ->assertOk()
            ->assertSee('data-photo-viewer', false)
            ->assertSee('data-map-url="/api/map"', false)
            ->assertSee('<meta name="robots" content="noindex">', false)
            ->assertSee('photo-viewer-embed', false)
            ->assertDontSee('class="header-button"', false)
            ->assertDontSee('class="header-cta"', false);
    }
}
