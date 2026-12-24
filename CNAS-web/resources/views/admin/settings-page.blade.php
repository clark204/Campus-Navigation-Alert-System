{{-- Admin "Settings" (SettingsController, css/admin-settings.css): the list of settings, each with how it is now, and
     beside it the one that is open with what people will see. Every setting is a tab: the server opens $activeTab
     (?tab=, Contact details by default) and hides the others; js/settings-tabs.js switches without a reload, and
     js/admin-settings.js does the rest (Undo, previews, moving contacts). On a phone the setting takes the place of the
     list, so only an address with ?tab= opens one there. Each section saves on its own, with its own message
     (admin/settings-message) and its own error bag, so an error shows only on its form. --}}
@extends('layout.admin-layout')

@section('title', 'Settings')
@section('heading', 'Settings')

@php
    // A form's previous input only after that form failed validation: several forms share field names (email, phone).
    $value = fn (string $bag, string $field, ?string $saved) => $errors->getBag($bag)->any() ? old($field, $saved) : $saved;
    $user = request()->user();
    $open = request()->query('tab') === $activeTab;

    $shownContacts = $emergencyContacts->filter->isShown();
    $problems = collect($checks)->reject->ok;
    $assistantState = match (true) {
        ! $assistantUsage['enabled'] => 'Off',
        ! $assistantUsage['configured'] => 'On, but the key is missing',
        default => 'On, '.Str::plural('question', $assistantUsage['today']['messages'], prependCount: true).' today',
    };

    // The list: [icon, how it is now, whether that needs the admin].
    $groups = [
        'Shown to people' => [
            'contact-details' => ['M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 6.5 12 13l8.5-6.5', $contact['email']],
            'emergency-contacts' => ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2', $emergencyContacts->isEmpty() ? 'None yet' : "{$shownContacts->count()} of {$emergencyContacts->count()} shown"],
            'mobile-app' => ['M8 3h8a1.5 1.5 0 0 1 1.5 1.5v15A1.5 1.5 0 0 1 16 21H8a1.5 1.5 0 0 1-1.5-1.5v-15A1.5 1.5 0 0 1 8 3zm3 15h2', $mobileApp['enabled'] && filled($mobileApp['url']) ? 'Offered'.(filled($mobileApp['version']) ? ", version {$mobileApp['version']}" : '') : 'Not offered'],
            'directions' => ['M12 3 20 20l-8-4-8 4z', $betaNoteShown ? 'Beta note is on' : 'Beta note is off'],
        ],
        'The school' => [
            'academic-term' => ['M5 5h14v15H5zM5 9.5h14M9 3v4m6-4v4', $currentTerm?->label() ?? 'None, so registration is closed', ! $currentTerm],
        ],
        'The system' => [
            'assistant' => ['M4 5h16v11H11l-4 4v-4H4zM8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01', $assistantState, $assistantUsage['enabled'] && ! $assistantUsage['configured']],
            'system-status' => ['M3 12h4l2.5-6 4 12 2.5-6h5', $problems->isEmpty() ? 'Everything works' : "{$problems->count()} to fix, ".(count($checks) - $problems->count()).' working', $problems->isNotEmpty()],
        ],
        'You' => [
            'my-account' => ['M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2 4.5 4.5 0 0 1 1.3 3.2zm-1.3 3.2L20 19.5M17.5 17l2-2', $user->hasVerifiedEmail() ? $user->email : 'Email not verified', ! $user->hasVerifiedEmail()],
        ],
    ];
@endphp

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', ['title' => 'Settings', 'lead' => 'What people see, the school term, how the system is doing, and your own account.'])

        <div class="bldg-fit">
            <div class="desk sets" data-admin-settings data-list-url="{{ route('admin.settings') }}" @if ($open) data-open @endif>
                <div class="desk-side sets-nav" role="tablist" aria-label="Settings" aria-orientation="vertical" data-settings-tabs>
                    @foreach ($groups as $group => $items)
                        <p aria-hidden="true">{{ $group }}</p>
                        @foreach ($items as $id => $item)
                            <a id="tab-{{ $id }}" role="tab" href="{{ route('admin.settings', ['tab' => $id]) }}" aria-controls="{{ $id }}"
                                aria-selected="{{ $id === $activeTab ? 'true' : 'false' }}" class="setting" @if ($item[2] ?? false) data-tone="fix" @endif>
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="{{ $item[0] }}" /></svg>
                                <span>
                                    <b data-tab-label>{{ $tabs[$id] }}</b>
                                    <small data-tab-state>{{ $item[1] }}</small>
                                    <small data-tab-dirty hidden>Not saved yet</small>
                                </span>
                            </a>
                        @endforeach
                    @endforeach
                </div>

                <div class="desk-main" data-settings-main tabindex="-1">
                    <a href="{{ route('admin.settings') }}" class="bldg-back sets-back" data-settings-close><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>All settings</a>

                    <section id="contact-details" role="tabpanel" aria-labelledby="tab-contact-details" @if ($activeTab !== 'contact-details') hidden @endif class="sets-two">
                        <form method="POST" action="{{ route('admin.settings.contact.update') }}" novalidate data-submit-once data-settings-form>
                            @csrf
                            @method('PUT')
                            <header>
                                <h2>Contact details</h2>
                                <p>How people reach you when they need help.</p>
                                @include('admin.settings-message', ['section' => 'contact', 'class' => 'mt-4'])
                            </header>
                            @foreach ([
                                ['email', 'Email', ['type' => 'email', 'maxlength' => 255, 'autocapitalize' => 'none', 'spellcheck' => 'false']],
                                ['phone', 'Phone', ['type' => 'tel', 'maxlength' => 30, 'inputmode' => 'tel', 'placeholder' => 'e.g. +63 912-345-6789']],
                                ['facebook', 'Facebook page', ['type' => 'url', 'maxlength' => 255, 'inputmode' => 'url', 'autocapitalize' => 'none', 'spellcheck' => 'false', 'placeholder' => 'https://www.facebook.com/…']],
                                ['address', 'Address', ['type' => 'text', 'maxlength' => 200]],
                            ] as [$field, $name, $attributes])
                                <div class="f">
                                    <label for="contact-{{ $field }}">{{ $name }}</label>
                                    <input id="contact-{{ $field }}" name="{{ $field }}" required autocomplete="off" class="login-input" data-shows="{{ $field }}"
                                        value="{{ $value('contact', $field, $contact[$field]) }}"
                                        {{ new \Illuminate\View\ComponentAttributeBag($attributes) }}
                                        @error($field, 'contact') aria-invalid="true" aria-describedby="contact-{{ $field }}-error" @enderror>
                                    @error($field, 'contact') <p id="contact-{{ $field }}-error" class="f-wrong">{{ $message }}</p> @enderror
                                </div>
                            @endforeach
                            @include('admin.settings-save', ['label' => 'Save contact details'])
                        </form>

                        {{-- The site footer in small (partials/contact-details). The line of the field that is typed in lights up. --}}
                        <aside class="seen" aria-labelledby="seen-contact">
                            <h3 id="seen-contact">What people see</h3>
                            <div class="foot">
                                <b>Contact the TCC NAV administrator</b>
                                <ul>
                                    <li data-line="email"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 6.5 12 13l8.5-6.5"/></svg><span>{{ $contact['email'] }}</span></li>
                                    <li data-line="phone"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg><span>{{ $contact['phone'] }}</span></li>
                                    <li data-line="facebook"><svg viewBox="0 0 24 24" data-full aria-hidden="true"><path d="M14 8.5V7c0-.8.2-1.3 1.4-1.3H17V2.6A21 21 0 0 0 14.6 2.5C12.2 2.5 10.6 4 10.6 6.6v1.9H8v3.4h2.6V21.5H14v-9.6h2.6l.4-3.4z"/></svg><span>Tagoloan Community College on Facebook</span></li>
                                    <li data-line="address"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z"/></svg><span>{{ $contact['address'] }}</span></li>
                                </ul>
                            </div>
                            <p>The site footer. Help &amp; contact in the portals shows the same four.</p>
                        </aside>
                    </section>

                    <section id="emergency-contacts" role="tabpanel" aria-labelledby="tab-emergency-contacts" @if ($activeTab !== 'emergency-contacts') hidden @endif class="sets-two">
                        @include('admin.settings-contacts')
                    </section>

                    {{-- Mobile app (MobileAppController): the APK link behind "Get the TCC NAV app". --}}
                    <section id="mobile-app" role="tabpanel" aria-labelledby="tab-mobile-app" @if ($activeTab !== 'mobile-app') hidden @endif class="sets-two">
                        @php($appErrors = $errors->getBag('mobileApp'))
                        <div>
                            <form method="POST" action="{{ route('admin.settings.mobile-app.update') }}" novalidate data-submit-once data-settings-form>
                                @csrf
                                @method('PUT')
                                <header>
                                    <h2>Mobile app</h2>
                                    <p>The Android app people can download.</p>
                                    @include('admin.settings-message', ['section' => 'mobile-app', 'class' => 'mt-4'])
                                </header>
                                <label class="set">
                                    <span><b>Offer the app</b><small>Never on iPhone, in the installed web app, or during an emergency alert.</small></span>
                                    <input type="hidden" name="enabled" value="0">
                                    <input type="checkbox" role="switch" name="enabled" value="1" class="flip" data-app-on @checked($appErrors->any() ? (bool) old('enabled') : $mobileApp['enabled'])>
                                </label>
                                <div class="f">
                                    <label for="mobile-app-url">APK download link</label>
                                    <input id="mobile-app-url" name="url" type="url" maxlength="2048" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" class="login-input"
                                        value="{{ $value('mobileApp', 'url', $mobileApp['url']) }}" placeholder="https://…/cnas.apk"
                                        aria-describedby="mobile-app-url-hint{{ $appErrors->has('url') ? ' mobile-app-url-error' : '' }}" @if ($appErrors->has('url')) aria-invalid="true" @endif>
                                    @if ($appErrors->has('url')) <p id="mobile-app-url-error" class="f-wrong">{{ $appErrors->first('url') }}</p> @endif
                                    <small id="mobile-app-url-hint">The full https:// link to the .apk file.</small>
                                </div>
                                <div class="f f-short">
                                    <label for="mobile-app-version">Version</label>
                                    <input id="mobile-app-version" name="version" type="text" maxlength="20" autocomplete="off" spellcheck="false" class="login-input"
                                        value="{{ $value('mobileApp', 'version', $mobileApp['version']) }}" placeholder="1.0.0"
                                        @if ($appErrors->has('version')) aria-invalid="true" aria-describedby="mobile-app-version-error" @endif>
                                    @if ($appErrors->has('version')) <p id="mobile-app-version-error" class="f-wrong">{{ $appErrors->first('version') }}</p> @endif
                                </div>
                                @include('admin.settings-save', ['label' => 'Save mobile app'])
                            </form>
                            @if ($mobileApp['enabled'] && filled($mobileApp['url']))
                                <details class="more mt-6">
                                    <summary>Get the app on your own phone</summary>
                                    <div>@include('partials.app-download-card')</div>
                                </details>
                            @endif
                        </div>
                        <aside class="seen" aria-labelledby="seen-app">
                            <h3 id="seen-app">What people see</h3>
                            <div class="offer">
                                <img src="{{ asset('logo/nav-logo.svg') }}" alt="" width="52" height="52">
                                <b>Get the TCC NAV app</b>
                                <span data-app-version>{{ filled($mobileApp['version']) ? "For Android, version {$mobileApp['version']}" : 'For Android' }}</span>
                                <p>Directions and emergency alerts even when your phone is locked.</p>
                                <i>Download APK</i>
                            </div>
                            <p data-offered>On the first page, on the campus map and in the portals.</p>
                            <p data-not-offered>Nothing: the app is not offered.</p>
                        </aside>
                    </section>

                    {{-- Directions: the beta note on /navigate and the app's navigation screen (DirectionsBetaNote). --}}
                    <section id="directions" role="tabpanel" aria-labelledby="tab-directions" @if ($activeTab !== 'directions') hidden @endif class="sets-two">
                        <form method="POST" action="{{ route('admin.settings.directions.update') }}" novalidate data-submit-once data-settings-form>
                            @csrf
                            @method('PUT')
                            <header>
                                <h2>Directions</h2>
                                <p>GPS can be 10 to 30 m off under the trees and roofs of the campus.</p>
                            </header>
                            <label class="set">
                                <span><b>Show the beta note</b><small>Turn it off once directions have been checked on campus. The app picks it up the next time it loads the map.</small></span>
                                <input type="hidden" name="beta_note" value="0">
                                <input type="checkbox" role="switch" name="beta_note" value="1" class="flip" data-beta-on @checked($betaNoteShown)>
                            </label>
                            @include('admin.settings-save', ['label' => 'Save directions'])
                        </form>
                        <aside class="seen" aria-labelledby="seen-directions">
                            <h3 id="seen-directions">What people see</h3>
                            <div class="ways">
                                <p><b>Beta</b> {{ Str::after(App\Services\DirectionsBetaNote::TEXT, 'Beta: ') }}</p>
                                <span>Main Gate</span>
                                <span>Registrar</span>
                                <i>Start walking</i>
                            </div>
                            <p>On the campus map and in the app, above the search fields.</p>
                        </aside>
                    </section>

                    <section id="academic-term" role="tabpanel" aria-labelledby="tab-academic-term" @if ($activeTab !== 'academic-term') hidden @endif class="sets-two">
                        @include('admin.settings-term')
                    </section>

                    <section id="assistant" role="tabpanel" aria-labelledby="tab-assistant" @if ($activeTab !== 'assistant') hidden @endif>
                        @include('admin.settings-assistant', ['usage' => $assistantUsage])
                    </section>

                    <section id="system-status" role="tabpanel" aria-labelledby="tab-system-status" @if ($activeTab !== 'system-status') hidden @endif>
                        @include('admin.settings-status')
                    </section>

                    <section id="my-account" role="tabpanel" aria-labelledby="tab-my-account" @if ($activeTab !== 'my-account') hidden @endif>
                        @include('admin.settings-account')
                    </section>
                </div>
            </div>
        </div>
    </div>
@endsection
