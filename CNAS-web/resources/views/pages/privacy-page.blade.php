{{-- /privacy: the full privacy notice (RA 10173), open to everyone. Also the privacy policy URL on Google's consent
     screen. Keep it true: when a feature stores something new, or a retention period changes, change this page, the
     date below and the short notice on the register page (web and app). Periods come from the code that deletes. --}}
@extends('layout.index-layout')

@use('App\Models\AssistantLog')
@use('App\Models\DevicePushToken')
@use('App\Models\LoginActivity')
@use('App\Models\SafetyCheck')
@use('App\Services\EmailCodes')
@use('App\Services\RecentPlaces')
@use('App\Services\RegistrationService')

@section('title', 'Privacy · TCC NAV')
@section('description', 'What TCC NAV collects, why, who can see it, how long it is kept, and how to ask for your data to be corrected or deleted.')

@php
    $updated = 'December 19, 2026';
    $assistantHours = intdiv((int) config('assistant.history_minutes', 120), 60);

    $sections = [
        'keep' => 'How long we keep it',
        'account' => 'Your account',
        'location' => 'Your location',
        'emergencies' => 'Emergencies',
        'messages' => 'Messages and Ask TCC NAV',
        'device' => 'On your device',
        'sharing' => 'Services we use',
        'rights' => 'Your rights',
        'contact-us' => 'Contact us',
    ];

    // The bars are drawn to scale: the longest automatic period (90 days) fills the track.
    $periods = [
        ['Your COR file', 'Deleted as soon as it has been read', 0],
        ['Codes we email you', EmailCodes::TTL_MINUTES.' minutes', 0],
        ['A sign-up you didn’t finish', RegistrationService::DRAFT_TTL_MINUTES.' minutes', 0],
        ['Your Ask TCC NAV conversation', 'Up to '.$assistantHours.' hours', 0],
        ['“I’m safe” and “I need help” answers', SafetyCheck::RETENTION_DAYS.' days after the alert ends', SafetyCheck::RETENTION_DAYS],
        ['App phones with no account', DevicePushToken::GUEST_PRUNE_DAYS.' days after the app was last opened', DevicePushToken::GUEST_PRUNE_DAYS],
        ['Sign-in history', LoginActivity::RETENTION_DAYS.' days', LoginActivity::RETENTION_DAYS],
        ['Counts of how Ask TCC NAV is used', AssistantLog::RETENTION_DAYS.' days', AssistantLog::RETENTION_DAYS],
        ['Notifications in your bell', '90 days', 90],
    ];
    $longest = max(array_column($periods, 2));
@endphp

@section('content.index')
    <section class="bg-primary text-white">
        <div class="mx-auto w-full max-w-7xl px-5 py-12 sm:px-8 sm:py-16 lg:px-12">
            @include('partials.breadcrumbs', ['items' => [
                ['label' => 'Home', 'url' => route('landing')],
                ['label' => 'Privacy'],
            ]])
            <h1 class="max-w-3xl text-4xl leading-[1.08] font-semibold tracking-[-.035em] text-balance sm:mt-8 sm:text-6xl">What TCC NAV knows about you</h1>
            <p class="mt-6 max-w-2xl text-base leading-7 text-white/80 sm:text-lg sm:leading-8">
                You can find your way around campus and get emergency alerts without an account. If you make one, we keep
                what it needs to work and nothing to sell: there are no ads and no tracking services here.
            </p>
            <p class="mt-6 text-sm text-white/65">
                This notice follows the Data Privacy Act of 2012 (RA 10173). Last updated {{ $updated }}.
            </p>
        </div>
    </section>

    <div class="mx-auto grid w-full max-w-7xl gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16 lg:px-12">
        <nav aria-label="On this page" class="max-lg:hidden">
            <ul class="sticky top-8 grid border-l border-border text-sm">
                @foreach ($sections as $id => $label)
                    <li>
                        <a href="#{{ $id }}" class="-ml-px block border-l-2 border-transparent py-2 pl-4 text-text-primary/75 transition hover:border-secondary hover:text-primary">{{ $label }}</a>
                    </li>
                @endforeach
            </ul>
        </nav>

        <div class="privacy-notice min-w-0">
            <section id="keep" aria-labelledby="keep-heading">
                <h2 id="keep-heading">How long we keep it</h2>
                <p>Most of what TCC NAV stores deletes itself. A longer bar means we keep it longer; the longest is {{ $longest }} days.</p>

                <dl class="mt-8 grid gap-5 rounded-2xl border border-border bg-surface p-5 sm:p-8">
                    @foreach ($periods as [$what, $period, $days])
                        <div class="grid gap-x-6 gap-y-1 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] sm:items-center">
                            <dt class="text-sm font-semibold text-text-primary">{{ $what }}</dt>
                            <dd class="text-sm text-text-primary/80">
                                {{ $period }}
                                <span aria-hidden="true" class="mt-1.5 block h-2 rounded-full bg-primary/8">
                                    <span class="privacy-bar block h-2 min-w-2 rounded-full {{ $days === 0 ? 'bg-safe' : 'bg-secondary' }}"
                                        style="width: {{ round($days / $longest * 100, 1) }}%"></span>
                                </span>
                            </dd>
                        </div>
                    @endforeach
                </dl>

                <h3>Kept until someone deletes it</h3>
                <ul>
                    <li><strong>Your account, class schedule and saved places</strong> stay until you remove them or your account is deleted.</li>
                    <li>
                        <strong>Messages to the administrator</strong> have no end date yet. They stay, with the email you
                        wrote, even after your account is deleted. Ask us and we will remove them.
                    </li>
                    <li>
                        <strong>The record of an alert</strong> shows who sent it and who handled each help request, and
                        names the person who was helped. It has no end date yet.
                    </li>
                </ul>
            </section>

            <section id="account" aria-labelledby="account-heading">
                <h2 id="account-heading">Your account</h2>
                <h3>When you sign up</h3>
                <p>
                    Students upload their Certificate of Registration (COR). We read it once to check that you are enrolled
                    at Tagoloan Community College this term, then delete the file. From it we keep your student ID, name and
                    program. You add an email and a password. The password is stored scrambled (hashed), so nobody can read it.
                </p>
                <p>
                    Faculty and staff accounts are made by the administrator, who enters the name, email, and the ID and
                    program if there are any.
                </p>

                <h3>Your class schedule</h3>
                <p>
                    Your COR also lists your classes. We save them only if you choose to: subject, section, day, time and
                    room. Other people can’t see your schedule in TCC NAV, and you can change or delete it at any time.
                </p>

                <h3>Sign in with Google</h3>
                <p>
                    If you use it, Google sends us your Google account ID, name and email. We use them only to find your TCC
                    NAV account and sign you in. We keep only the account ID. We never see your Google password, and we don’t
                    ask for your contacts, files or mail. You can unlink Google in Settings.
                </p>

                <h3>Each time you sign in</h3>
                <p>
                    We record the time, your IP address and your device (for example “Chrome on Android”), and when you were
                    last active. The administrator can see this, to spot a sign-in that isn’t yours.
                </p>

                <h3>Places</h3>
                <p>
                    We store the places you save and the last {{ RecentPlaces::KEEP }} you started walking to, so you can
                    open them again. You can clear both.
                </p>
            </section>

            <section id="location" aria-labelledby="location-heading">
                <h2 id="location-heading">Your location</h2>
                <p>
                    When you use directions, your position is worked out and used on your own phone or computer. It is not
                    sent to us, and we keep no history of where you walked.
                </p>
                <p>
                    Your location reaches us only during an emergency, when you answer an alert, as described next. The app
                    asks for your location only while you are using it, never in the background.
                </p>
            </section>

            <section id="emergencies" aria-labelledby="emergencies-heading">
                <h2 id="emergencies-heading">Emergencies</h2>
                <h3>“I’m safe”</h3>
                <p>
                    We store your answer and the time. If you have no account, your browser also asks for your location: we
                    use it to check that you are on campus and show it to the administrators. You can say no and still answer.
                </p>

                <h3>“I need help”</h3>
                <p>
                    We store your answer and the note you write. If “Share my location with the responders” is ticked, we also
                    receive your position about every 15 seconds while the page or app is open. Each position replaces the one
                    before, and sharing stops when you are marked as helped, say you are safe, or the alert ends.
                </p>
                <p>
                    Only the administrators see these answers. Visitors with no account appear as “Guest 1”, “Guest 2” and so
                    on, not by name.
                </p>

                <h3>Alerts on your phone or browser</h3>
                <p>
                    If you turn on alerts, we store the address that your phone or browser gives us for notifications, and for
                    the app, the phone’s type and name. You can turn alerts off at any time. If your account is deleted, your
                    phone still gets emergency alerts, no longer linked to you, until you turn them off.
                </p>
            </section>

            <section id="messages" aria-labelledby="messages-heading">
                <h2 id="messages-heading">Messages and Ask TCC NAV</h2>
                <h3>Concerns and feedback</h3>
                <p>
                    When you write to the administrator, we store your email, the topic, your message and the replies, and we
                    email the reply to you.
                </p>

                <h3>Ask TCC NAV</h3>
                <p>
                    Your question, the last few messages and the campus facts needed to answer go to an AI service. If you ask
                    about your next class, those facts include that class. We don’t add your name, email or student ID, so
                    please don’t type private details. The conversation is kept encrypted for up to {{ $assistantHours }}
                    hours, and “Clear” removes it. After that we keep only counts, such as the kind of question, never the words.
                </p>
            </section>

            <section id="device" aria-labelledby="device-heading">
                <h2 id="device-heading">On your device</h2>
                <p>
                    The website uses cookies only to keep you signed in and to protect its forms. Your browser or phone also
                    remembers your choices, such as voice directions, and keeps campus photos so they load faster. You can
                    clear all of it in your browser or phone settings.
                </p>
                <p>The app uses your camera only to read the QR codes around campus. It doesn’t save or send pictures.</p>
            </section>

            <section id="sharing" aria-labelledby="sharing-heading">
                <h2 id="sharing-heading">Services we use</h2>
                <p>We don’t sell your data. These companies handle some of it so that TCC NAV can work, and they may do so outside the Philippines:</p>
                <ul>
                    <li><strong>Repohive Cloud, on Hostinger</strong> hosts the website and its database, and passes Ask TCC NAV questions to the AI service.</li>
                    <li><strong>Google</strong> handles Sign in with Google, delivers app notifications, and sends our emails through Gmail.</li>
                    <li><strong>Expo</strong> passes app notifications on to your phone.</li>
                    <li><strong>Your browser’s maker</strong> (such as Google, Mozilla or Apple) delivers website notifications, if you turn them on.</li>
                </ul>
                <p>
                    An administrator’s notification about a help request includes the person’s name and note, so it passes
                    through these services too. We would also share data if the law requires it.
                </p>
            </section>

            <section id="rights" aria-labelledby="rights-heading">
                <h2 id="rights-heading">Your rights</h2>
                <p>Under the Data Privacy Act you can ask us to:</p>
                <ul>
                    <li>tell you what we have about you, and give you a copy;</li>
                    <li>correct anything that is wrong;</li>
                    <li>delete your account and your data, or stop using some of it;</li>
                    <li>explain how your data is used, if anything here is unclear.</li>
                </ul>
                <p>
                    You can change your email, password, schedule and saved places yourself. For anything else, including
                    deleting your account, write to the administrator. We may check who you are first, so nobody else can ask
                    for your data.
                </p>
                <p>
                    If you are not happy with our answer, you can complain to the
                    <a href="https://privacy.gov.ph" target="_blank" rel="noopener noreferrer">National Privacy Commission<span class="sr-only"> (opens in a new tab)</span></a>.
                    The law also gives you the right to claim damages if your data was misused.
                </p>
            </section>

            <section id="contact-us" aria-labelledby="contact-us-heading">
                <h2 id="contact-us-heading">Contact us</h2>
                <p>
                    TCC NAV is a student capstone project made for Tagoloan Community College. For any question about your
                    data, reach the TCC NAV administrator:
                </p>
                <div class="mt-6 rounded-2xl border border-border bg-surface p-5 sm:p-6">
                    @include('partials.contact-details')
                </div>
                <p>If this notice changes, we will update this page and the date at the top.</p>
            </section>
        </div>
    </div>
@endsection
