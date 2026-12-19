import { defineConfig } from 'vite';
import laravel from 'laravel-vite-plugin';
import { bunny, google } from 'laravel-vite-plugin/fonts';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
    plugins: [
        laravel({
            input: ['resources/css/app.css', 'resources/js/app.js', 'resources/js/alerts/index.js', 'resources/js/navigation/main.js', 'resources/js/app-download.js', 'resources/js/photo-viewer-embed.js', 'resources/css/landing.css', 'resources/js/landing/index.js'],
            refresh: true,
            fonts: [
                bunny('Instrument Sans', {
                    weights: [400, 500, 600],
                }),
                // The landing page only (@fonts in pages/land-page). From Google because it comes as one small variable file;
                // Bunny's comes as a .woff2 and a .woff per weight, and browsers download both.
                google('Overpass', {
                    weights: [400, 700, 800, 900],
                }),
            ],
        }),
        tailwindcss(),
    ],
    server: {
        watch: {
            ignored: ['**/storage/framework/views/**'],
        },
    },
});
