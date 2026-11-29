<?php

namespace Tests\Feature;

use Illuminate\Pagination\LengthAwarePaginator;
use Tests\TestCase;

/**
 * The live site's CSS is built by the GitHub Action without vendor/ or compiled views, so the stylesheet must never
 * depend on them: what `npm run build` makes here is then what the server gets.
 */
class CssSourcesTest extends TestCase
{
    public function test_tailwind_never_scans_vendor_or_compiled_views(): void
    {
        $css = (string) file_get_contents(resource_path('css/app.css'));
        $this->assertStringContainsString("@import 'tailwindcss'", $css);

        preg_match_all('/@source\s+[\'"]([^\'"]+)[\'"]/', $css, $sources);
        foreach ($sources[1] as $source) {
            $this->assertStringNotContainsString('vendor/', $source);
            $this->assertStringNotContainsString('storage/', $source);
        }
    }

    public function test_laravels_own_pagination_views_draw_the_sites_pages_bar(): void
    {
        $paginator = new LengthAwarePaginator(range(1, 5), 15, 5, 2, ['path' => '/admin/panoramas']);

        foreach (['pagination::tailwind', 'pagination::simple-tailwind', null] as $view) {
            $this->assertStringContainsString('<nav aria-label="Pages"', (string) $paginator->links($view), (string) $view);
        }
    }
}
