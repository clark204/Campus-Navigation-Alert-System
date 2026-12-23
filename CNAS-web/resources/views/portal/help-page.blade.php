{{-- Portal "Help & contact" (Portal\HelpController) for students and faculty: the concern form (to Admin > Concerns,
     ConcernController; the reply goes to the account's email) beside a suggestion box, the user's own recent messages as
     conversations (portal/concern-thread), and the administrator's contact details and emergency numbers.
     js/help.js shows the message on the note, sends it without a reload and drops it in the box (css/help.css); without
     it the form posts as usual. ?topic= preselects a topic (Settings → Profile links here with topic=account).
     Small screens: form, box, contact, your messages. Large screens: the box beside the form, contact beside your messages. --}}
@extends('layout.portal-layout')
@use('App\Enums\ConcernTopic')
@use('App\Enums\UserRole')
@use('App\Http\Requests\StoreConcernRequest')

@section('title', 'Help & contact')
@section('heading', 'Help & contact')

@php
    $concernErrors = $errors->getBag('concern');
    $chosenTopic = old('topic', ConcernTopic::tryFrom((string) request()->query('topic'))?->value);
    // ?message= starts the message (the 360° viewer's "Report a problem with this photo").
    $startMessage = old('message', mb_substr((string) request()->query('message'), 0, StoreConcernRequest::MESSAGE_MAX));
    $fieldError = 'mt-2 text-sm font-medium text-red-700';

    // Staff have no classes, so they aren't asked about a class schedule.
    $hasSchedule = $user->role !== UserRole::Staff;
    $classes = $user->role === UserRole::Student ? ['My schedule', route('student.schedule.index')] : ['My classes', route('faculty.classes.index')];
    // Topic => icon (24×24 stroke path), an example for the empty message, what helps the administrator or a quicker way,
    // and the page for it.
    $topics = [
        'account' => ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0', 'For example: My middle name is wrong. It should be Reyes.', 'You can change your email and password yourself.', ['Settings', route("{$role->value}.settings", ['tab' => 'my-account'])]],
        'schedule' => ['M7 3v3m10-3v3M4 9h16M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z', 'For example: My Tuesday class shows the wrong room. It is in ComLab 3.', 'You can add or fix a class yourself.', $classes],
        'map' => ['M9 4 3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zm0 0v13.5m6-11V20', 'For example: ComLab 3 is in the wrong place on the map.', 'Say which building or room, and where it really is.', ['Campus map', route('navigate')]],
        'alerts' => ['M6 9a6 6 0 1 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9zM10 20a2.2 2.2 0 0 0 4 0', 'For example: I did not get the alert during the last drill.', 'Not getting any? Check that they are on for this device.', ['Alert settings', route("{$role->value}.settings", ['tab' => 'alerts'])]],
        'suggestion' => ['M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.8 10.6c.8.7 1.3 1.5 1.3 2.4h5c0-.9.5-1.7 1.3-2.4A6 6 0 0 0 12 3z', 'For example: Please show the canteen’s opening hours on the map.', 'Say what you would change, and when it would help you.', null],
        'other' => ['M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z', 'For example: I lost my ID. Who do I talk to?', 'Say what happened and what you need.', null],
    ];
    if (! $hasSchedule) {
        unset($topics['schedule']);
        $chosenTopic = isset($topics[$chosenTopic ?? '']) ? $chosenTopic : null;
    }
    $icon = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
@endphp

@section('content.portal')
    <div data-help class="flex flex-col gap-6">
        @include('portal.page-title', [
            'title' => 'Help & contact',
            'lead' => 'A problem with your account'.($hasSchedule ? ', your schedule' : '').' or the campus map? Tell the TCC NAV administrator here.',
        ])

        <section aria-labelledby="concern-heading" class="grid overflow-hidden rounded-2xl border border-border bg-surface lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <form method="POST" action="{{ route('concerns.store') }}" novalidate data-submit-once data-help-form
                data-words="{{ json_encode((new StoreConcernRequest)->messages()) }}" class="help-form @container grid min-w-0 content-start gap-5 p-5 sm:p-7">
                @csrf
                <div>
                    <h2 id="concern-heading" class="text-lg font-semibold">Send a concern or suggestion</h2>
                    <p class="mt-0.5 text-sm text-text-muted">The administrator replies to <span class="font-medium break-words text-text-primary">{{ $user->email }}</span>.</p>
                </div>

                <fieldset class="min-w-0" @if ($concernErrors->has('topic')) aria-describedby="concern-topic-error" @endif>
                    <legend class="mb-2 text-sm font-semibold">What is it about?</legend>
                    <div class="help-topics relative grid grid-cols-2 gap-2 @lg:grid-cols-3">
                        @foreach (array_map(ConcernTopic::from(...), array_keys($topics)) as $topic)
                            <label class="relative">
                                <input type="radio" name="topic" value="{{ $topic->value }}" required class="peer sr-only" @checked($chosenTopic === $topic->value)
                                    data-example="{{ $topics[$topic->value][1] }}">
                                <span class="flex h-full min-h-14 cursor-pointer items-center gap-2.5 rounded-xl border border-border px-3 py-2 text-sm leading-tight font-medium transition-colors duration-300 peer-focus-visible:ring-4 peer-focus-visible:ring-secondary/40 hover:border-secondary-hover">
                                    <svg class="size-5 shrink-0 text-primary transition-colors duration-300" viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $topics[$topic->value][0] }}" /></svg>
                                    <span class="min-w-0" data-topic-label>{{ $topic->label() }}</span>
                                </span>
                            </label>
                        @endforeach
                    </div>
                    <p id="concern-topic-error" data-help-error="topic" class="{{ $fieldError }}" @unless ($concernErrors->has('topic')) hidden @endunless>{{ $concernErrors->first('topic') }}</p>

                    {{-- The chosen topic's tip (css/help.css shows one, with :has). --}}
                    <div class="help-tips">
                        <div class="min-h-0 overflow-hidden">
                            @foreach ($topics as $value => [, , $tip, $page])
                                <p data-help-tip="{{ $value }}" class="mt-3 border-l-2 border-secondary pl-3 text-sm text-text-muted">
                                    {{ $tip }}
                                    @if ($page)
                                        <a href="{{ $page[1] }}" class="font-semibold whitespace-nowrap text-primary underline decoration-secondary underline-offset-4 hover:decoration-primary">Open {{ $page[0] }}</a>
                                    @endif
                                </p>
                            @endforeach
                        </div>
                    </div>
                </fieldset>

                <div>
                    <div class="mb-2 flex items-baseline justify-between gap-3">
                        <label for="concern-message" class="text-sm font-semibold">Message</label>
                        <span data-help-left class="text-xs text-text-muted tabular-nums" aria-hidden="true"></span>
                    </div>
                    <textarea id="concern-message" name="message" rows="6" required minlength="10" maxlength="{{ StoreConcernRequest::MESSAGE_MAX }}"
                        placeholder="{{ $topics[$chosenTopic][1] ?? 'For example: I can’t sign in on my phone, or ComLab 3 is in the wrong place on the map.' }}"
                        class="help-paper"
                        @if ($concernErrors->has('message')) aria-invalid="true" aria-describedby="concern-message-error" @endif>{{ $startMessage }}</textarea>
                    <p id="concern-message-error" data-help-error="message" class="{{ $fieldError }}" @unless ($concernErrors->has('message')) hidden @endunless>{{ $concernErrors->first('message') }}</p>
                </div>

                <div class="flex flex-wrap items-center gap-x-4 gap-y-3">
                    <button type="submit"
                        class="btn btn-primary max-sm:w-full">
                        <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"
                            aria-hidden="true">
                            <path d="M21 3 10 14M21 3l-7 18-4-7-7-4z" />
                        </svg>
                        Send message
                    </button>
                    <p role="status" data-help-sent class="min-w-0 text-sm font-medium text-safe empty:hidden">{{ session('concern_status') }}</p>
                    <p role="alert" data-help-failed class="min-w-0 text-sm font-medium text-red-700 empty:hidden"></p>
                </div>
            </form>

            @include('portal.suggestion-box')
        </section>

        <div class="grid items-start gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <aside aria-label="Contact details" class="flex min-w-0 flex-col gap-6 lg:col-start-2 lg:row-start-1">
                <section aria-labelledby="contact-heading" class="rounded-2xl border border-border bg-surface">
                    <div class="px-5 pt-5 sm:px-6">
                        <h2 id="contact-heading" class="text-lg font-semibold">Contact the administrator</h2>
                        <p class="mt-0.5 text-sm text-text-muted">For something urgent, or if you can't sign in.</p>
                    </div>
                    @include('portal.contact-list')
                </section>

                {{-- The visible ones with a number (set on /admin/settings). None: no block. --}}
                @includeWhen($emergencyContacts->isNotEmpty(), 'portal.emergency-numbers', ['headingSize' => 'text-lg'])
            </aside>

            {{-- Live (LiveUpdates): the administrator's replies and the status show without a reload. --}}
            <section id="your-messages" data-live-region data-live-toast="new reply|new replies" aria-labelledby="messages-heading"
                class="min-w-0 rounded-2xl border border-border bg-surface lg:col-start-1 lg:row-start-1">
                <div class="px-5 pt-5 pb-4 sm:px-7">
                    <h2 id="messages-heading" class="text-lg font-semibold">Your messages</h2>
                    <p class="mt-0.5 text-sm text-text-muted">The last {{ \App\Http\Controllers\Portal\HelpController::RECENT_CONCERNS }} you sent. The administrator’s replies show here and are emailed to you.</p>
                </div>
                @if ($concerns->isEmpty())
                    <div class="flex items-center gap-4 border-t border-border px-5 py-6 sm:px-7">
                        <span class="grid size-11 shrink-0 place-items-center rounded-full bg-secondary/15 text-primary">
                            <svg class="size-5" viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $topics['other'][0] }}" /></svg>
                        </span>
                        <p class="text-sm text-text-muted">Nothing sent yet. Messages you send show up here with their status.</p>
                    </div>
                @else
                    <ul class="divide-y divide-border border-t border-border">
                        @foreach ($concerns as $concern)
                            @include('portal.concern-thread', ['topicIcon' => $topics[$concern->topic->value][0]])
                        @endforeach
                    </ul>
                @endif
            </section>
        </div>
    </div>
@endsection
