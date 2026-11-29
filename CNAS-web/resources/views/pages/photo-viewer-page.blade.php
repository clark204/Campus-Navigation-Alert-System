{{-- The 360° viewer the mobile app shows in a WebView: only the photo. The app draws its own title, close button and
     directions on top, and tells this page what to show (resources/js/photo-viewer-bridge.js). --}}
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <meta name="robots" content="noindex">
    <title>360° photo</title>
    <style>
        html, body { margin: 0; height: 100%; background: #0a0a0a; overflow: hidden; }
        [data-photo-viewer] { position: fixed; inset: 0; }
    </style>
    @vite('resources/js/photo-viewer-embed.js')
</head>
<body>
    <div data-photo-viewer data-map-url="{{ route('api.map', absolute: false) }}"></div>
</body>
</html>
