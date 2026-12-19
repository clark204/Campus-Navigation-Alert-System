@extends('layout.index-layout')

@section('title', 'TCC NAV · Welcome to campus')

{{-- resources/css/landing.css gives this page its own look, the shared header and footer included (docs/landing.md). --}}
@section('body.class', 'landing')

@push('styles.index')
    @fonts(['overpass'])
    {{-- Asked for at once, so the campus is drawn as soon as its script is ready. --}}
    <link rel="preload" href="{{ route('api.map') }}" as="fetch" crossorigin="anonymous">
    @vite(['resources/css/landing.css', 'resources/js/landing/index.js'])
@endpush

@section('content.index')
    {{-- resources/js/landing fills this in from the live map. It sets data-failed when the map can't load; then, as
         without JavaScript, the links to /navigate still work. --}}
    <div data-landing data-map-url="{{ route('api.map') }}" data-navigate-url="{{ route('navigate') }}">
        <section class="landing-hero">
            <div class="landing-stage">
                <canvas data-campus role="img"
                    aria-label="Drawing of the Tagoloan Community College campus with the walking route to the chosen room"></canvas>
                <span class="landing-pin gate" data-gate-pin></span>
                <span class="landing-pin" data-room-pin data-room-name></span>
            </div>

            <div class="landing-side">
                <h1>Find your way around TCC</h1>

                <div class="landing-card">
                    <div class="landing-search" data-room-search>
                        <label for="landing-room">Where are you going?</label>
                        <input id="landing-room" type="text" role="combobox" aria-expanded="false" aria-controls="landing-rooms"
                            aria-autocomplete="list" autocomplete="off" spellcheck="false" placeholder="Room, lab or office">
                        <ul id="landing-rooms" role="listbox" aria-label="Rooms" hidden></ul>
                    </div>
                    <div class="landing-popular" data-popular role="group" aria-label="Popular places"></div>
                    <div class="landing-trip">
                        <strong data-room-name aria-live="polite">Campus map</strong>
                        <span data-trip-info>Directions to every room</span>
                        <a href="{{ route('navigate') }}" class="landing-button" data-directions>Directions</a>
                    </div>
                </div>

                <div class="landing-note">
                    <p>Directions are open to everyone, no account needed. <span class="landing-drag">Drag the campus to turn it.</span></p>
                    @include('partials.app-download-link', ['class' => 'landing-link'])
                </div>
            </div>
        </section>

        <section class="landing-walk">
            <div class="landing-wrap">
                <div>
                    <h2>Every turn, right to the door</h2>
                    <p class="landing-lead">From the Entrance Gate to <b data-room-name>your room</b>. Directions use the names people say on campus, stairs included.</p>
                    <ol data-steps></ol>
                </div>
                <figure data-photo>
                    <canvas tabindex="0" role="img"
                        aria-label="360 degree photo taken on the TCC campus. Drag or use the arrow keys to look around."></canvas>
                    <figcaption>Real 360° campus photos<span>Drag to look around</span></figcaption>
                </figure>
            </div>
        </section>

        <section class="landing-safe">
            <div class="landing-wrap">
                <div class="landing-safe-text">
                    <h2>In an emergency, it shows the way out</h2>
                    <p>For fires, earthquakes and other emergencies, TCC NAV sounds an alarm and draws a route around the danger to safety. Answer “I'm safe” or “I need help” with one tap.</p>
                    @include('partials.push-alerts', ['variant' => 'hero'])
                </div>
                <div class="landing-exit" data-exit>
                    <canvas data-exit-campus role="img" aria-label="Example route from a danger area to the evacuation area"></canvas>
                    <span class="landing-pin danger" data-danger-pin></span>
                    <span class="landing-pin safe" data-exit-pin>Evacuation area</span>
                </div>
            </div>
        </section>

        <section class="landing-student">
            <div class="landing-wrap">
                <div>
                    <h2>Your class schedule, with directions</h2>
                    <ol>
                        <li><span>Create your account with your Certificate of Registration (PDF).</span></li>
                        <li><span>TCC NAV reads your classes from it, then deletes the file.</span></li>
                        <li><span>Open your next class and follow the route to its door.</span></li>
                    </ol>
                    <div class="landing-actions">
                        <a href="{{ route('register') }}" class="landing-button">Create your account</a>
                        <a href="{{ route('login') }}" class="landing-link">Sign in</a>
                    </div>
                </div>

                {{-- A made-up day. The rooms are real: the script adds how far each is and links it to its directions. --}}
                <div class="landing-day">
                    <h3>Tuesday <span>Sample schedule</span></h3>
                    @foreach ([['8:00 am', 'Programming', 'ComLab 2'], ['10:30 am', 'Communication', 'NEE 302'], ['1:00 pm', 'Networking', 'ComLab 4']] as [$time, $subject, $room])
                        <a href="{{ route('navigate') }}" data-class-room="{{ $room }}">
                            <span>{{ $time }}</span>
                            <b>{{ $subject }}</b>
                            <strong data-class-meters></strong>
                            <span data-class-place>{{ $room }}</span>
                        </a>
                    @endforeach
                </div>
            </div>
        </section>
    </div>
@endsection
