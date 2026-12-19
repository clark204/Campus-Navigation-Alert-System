{{-- Moving background: a student walks on the campus map, stops halfway, reads "Continue walking" and goes on
     (resources/js/campus-walk, look in resources/css/campus-walk.css). Put it first in a `relative isolate` section, and
     mark the words beside the card with data-walk-words and the card with data-walk-card, so the map stays clear of them. --}}
<div class="campus-walk" data-campus-walk data-map-url="{{ route('api.map') }}">
    <div class="walk-world" data-walk-world aria-hidden="true">
        <svg class="walk-map" data-walk-map></svg>
        <div class="walk-pin" data-walk-pin>
            <svg viewBox="0 0 28 36"><path d="M14 36C10 28 1 23 1 14a13 13 0 0 1 26 0c0 9-9 14-13 22Z" fill="#F0B429" /><circle cx="14" cy="14" r="5" fill="#581825" /></svg>
        </div>
        {{-- Faces right, feet at 0,0. The script turns the parts marked data-part. --}}
        <div class="walk-student" data-walk-student>
            <svg viewBox="-32 -104 64 106" fill="none" stroke-linecap="round" stroke-linejoin="round">
                <ellipse cx="0" cy="0" rx="17" ry="5" fill="#2A0810" opacity=".4" />
                <g data-part="body">
                    <g data-part="back-arm" stroke="#C98F69" stroke-width="6">
                        <path d="M0-76V-61" stroke="#D9D3CE" stroke-width="8" />
                        <path data-part="back-hand" d="M0-61V-48" />
                    </g>
                    <g data-part="back-thigh">
                        <path d="M0-46V-24" stroke="#1B2036" stroke-width="10" />
                        <g data-part="back-shin"><path d="M0-24V-6" stroke="#1B2036" stroke-width="8.5" /><path d="M-1-3H7" stroke="#0E0E12" stroke-width="6" /></g>
                    </g>
                    <rect x="-18" y="-79" width="13" height="27" rx="5" fill="#F0B429" /><path d="M-14-66H-9" stroke="#A6801C" stroke-width="2" />
                    <g data-part="front-thigh">
                        <path d="M0-46V-24" stroke="#262C48" stroke-width="10.5" />
                        <g data-part="front-shin"><path d="M0-24V-6" stroke="#262C48" stroke-width="9" /><path d="M-1-3H8" stroke="#17171D" stroke-width="6" /></g>
                    </g>
                    <path d="M-7-80H5Q9-80 9-75L8-45H-8L-9-75Q-9-80-7-80Z" fill="#FFFDF8" />
                    <path d="M-5-80Q-9-66-5-54" stroke="#C59B27" stroke-width="3" />
                    <g data-part="head">
                        <path d="M1-86V-80" stroke="#C98F69" stroke-width="7" />
                        <circle cx="1.5" cy="-92" r="9.5" fill="#DDA57F" />
                        <path d="M11-92Q11-104 0-104Q-11-103-10-91Q-9-85-5-85Q-5-92 0-95Q7-94 11-97Z" fill="#1A1214" />
                        <circle cx="7.5" cy="-91" r="1.2" fill="#1A1214" />
                    </g>
                    <g data-part="front-arm">
                        <g data-part="front-hand">
                            <path d="M0-61V-48" stroke="#DDA57F" stroke-width="6" />
                            <rect x="-3" y="-50" width="10" height="5" rx="1.5" fill="#14141A" />
                        </g>
                        <path d="M0-76V-62" stroke="#EFEAE4" stroke-width="8.5" />
                    </g>
                </g>
            </svg>
        </div>
        <div class="walk-message" data-walk-message></div>
    </div>

    <label class="absolute bottom-0 left-2 grid size-11 cursor-pointer place-items-center rounded-full text-white/70 hover:text-white has-focus-visible:outline-2 has-focus-visible:outline-secondary motion-reduce:hidden sm:bottom-3 sm:left-3">
        <input type="checkbox" data-walk-pause class="peer sr-only" aria-label="Pause the moving background">
        <svg class="size-5 peer-checked:hidden" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4h3v12H6zM11 4h3v12h-3z" /></svg>
        <svg class="hidden size-5 peer-checked:block" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M6 4l10 6-10 6z" /></svg>
    </label>
</div>
