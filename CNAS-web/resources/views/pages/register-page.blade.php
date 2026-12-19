@extends('layout.register-layout', ['step' => 1])

@section('title', 'TCC NAV · Create account')

@section('content.register')
    @if ($currentTerm === null)
        <p role="status" class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            {{ \App\Services\RegistrationService::CLOSED_MESSAGE }}
        </p>
    @else
        <p class="mt-4 text-sm text-text-muted">
            Upload your COR for <strong class="font-semibold text-text-primary">{{ $currentTerm->label() }}</strong>.
            Use the PDF you downloaded; we'll read your details from it.
        </p>

        <form method="POST" action="{{ route('register.cor') }}" enctype="multipart/form-data" class="mt-6 grid gap-4" data-submit-once novalidate>
            @csrf

            <div>
                <label for="cor" class="mb-1.5 block text-xs font-semibold text-text-primary">COR (PDF, up to 5 MB)</label>
                <input id="cor" name="cor" type="file" accept="application/pdf,.pdf" required
                    class="login-input file:mr-3 file:rounded-lg file:border-0 file:bg-primary/10 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-primary"
                    @error('cor') aria-invalid="true" aria-describedby="cor-error" @enderror>
                @error('cor')
                    <ul id="cor-error" class="mt-1 space-y-0.5 text-xs text-red-600">
                        @foreach ($errors->get('cor') as $corError)
                            <li>
                                {{ $corError }}
                                @if ($corError === \App\Services\RegistrationService::DUPLICATE_STUDENT_ID_MESSAGE)
                                    <a href="#contact" class="font-semibold underline underline-offset-2">See contact details</a>
                                @endif
                            </li>
                        @endforeach
                    </ul>
                @enderror
            </div>

            {{-- Ticking the box or clicking the link opens the notice below, and "I agree" ticks the box (resources/js/privacy-notice.js).
                 Without JavaScript the link goes to the full notice and the box is ticked by hand. --}}
            <div>
                <label class="flex items-start gap-2.5 text-xs text-text-muted">
                    <input type="checkbox" name="consent" value="1" @checked(old('consent')) class="mt-0.5 size-4 rounded accent-primary"
                        @error('consent') aria-invalid="true" aria-describedby="consent-error" @enderror>
                    <span>I have read the <a href="{{ route('privacy') }}" target="_blank" data-privacy-open class="font-semibold text-primary underline underline-offset-2">data privacy notice</a> and agree to my COR being used to verify my enrollment.</span>
                </label>
                @error('consent') <p id="consent-error" class="mt-1 text-xs text-red-600">{{ $message }}</p> @enderror
            </div>

            <button type="submit"
                class="mt-2 flex w-full items-center justify-center gap-4 rounded-xl bg-primary px-6 py-3.5 text-sm font-bold text-white shadow-lg transition hover:bg-primary-hover disabled:cursor-wait disabled:opacity-70">
                Upload and continue <span aria-hidden="true">→</span>
            </button>
        </form>

        {{-- Same look as the "Get the TCC NAV app" dialog (app-download in app.css). The words scroll, the buttons stay. --}}
        <dialog data-privacy-notice aria-labelledby="privacy-notice-title" closedby="any"
            class="app-download app-download--modal max-w-xl overscroll-contain text-text-primary backdrop:overflow-hidden backdrop:overscroll-contain">
            <div class="px-5 pt-5 pb-4 text-sm leading-6 text-text-muted sm:px-7 sm:pt-7">
                <h2 id="privacy-notice-title" tabindex="-1" autofocus class="mb-3 text-lg font-semibold tracking-tight text-primary focus:outline-none">Data privacy notice</h2>
                <p>
                    Under the Data Privacy Act of 2012 (RA 10173), your COR is used only to verify that you are enrolled at
                    Tagoloan Community College for this term. The file is deleted as soon as it has been read. We keep only
                    your student ID, name, college and email.
                </p>
                <p class="mt-3">
                    Your COR also lists your classes. On the next step you choose whether to save them (subject, section,
                    day, time and room) as your class schedule. Only you can see your schedule, and you can change or
                    delete it at any time.
                </p>
                <p class="mt-3">
                    Each time you sign in, we record the time, your IP address and your device (for example "Chrome on
                    Android") for security. These records are kept for {{ App\Models\LoginActivity::RETENTION_DAYS }} days.
                </p>
                <p class="mt-3">
                    If you use Sign in with Google, we receive your Google account ID, name and email from Google, only to
                    sign you in. We keep only the account ID, to recognise your Google account next time.
                </p>
                <p class="mt-3">
                    If you use Ask TCC NAV, the assistant in the portal, your question is sent to an AI service to answer
                    it. We don’t store your questions or the answers: the last few are kept, encrypted, for up to
                    {{ intdiv(config('assistant.history_minutes', 120), 60) }} hours so it can follow the conversation, and
                    “Clear” removes them. We only count how it is used (the kind of question, never the words) for
                    {{ App\Models\AssistantLog::RETENTION_DAYS }} days.
                </p>
                <p class="mt-3">
                    This is the short version.
                    <a href="{{ route('privacy') }}" target="_blank" class="font-semibold text-primary underline underline-offset-2">Read the full privacy notice<span class="sr-only"> (opens in a new tab)</span></a>.
                </p>
            </div>
            <form method="dialog" class="sticky bottom-0 grid grid-cols-[auto_1fr] gap-2 border-t border-border bg-surface px-5 py-4 sm:px-7">
                <button value="close" class="min-h-11 rounded-xl px-4 text-sm font-semibold text-text-muted transition hover:bg-bg-light hover:text-primary">Close</button>
                <button value="agree" class="min-h-11 rounded-xl bg-primary px-5 text-sm font-semibold text-white shadow-[inset_0_-3px_0_var(--color-secondary)] transition hover:bg-primary-hover">I agree</button>
            </form>
        </dialog>
    @endif
@endsection
