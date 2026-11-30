{{-- "Ask TCC NAV" (docs/assistant.md): the floating button and the chat panel on every portal page, only while
     App\Services\Assistant\Assistant::availableTo() (ASSISTANT_ENABLED, a student, faculty or staff account). The
     conversation, cards and buttons are drawn by resources/js/assistant.js from the JSON of /assistant. Bottom right
     on wide screens (a non-modal <dialog>, the page stays usable), a full-screen sheet on phones (modal). Nothing is
     ever sent from here except questions: a concern draft goes to the existing concerns endpoint after "Send". --}}
@use('App\Enums\UserRole')
@php
    $user = request()->user();
    $pages = [
        'help' => route("{$role->value}.help"),
        'map' => route('navigate'),
        'settings' => route("{$role->value}.settings"),
        'schedule' => match ($user->role) {
            UserRole::Student => route('student.schedule.index'),
            UserRole::Faculty => route('faculty.classes.index'),
            default => route("{$role->value}.help"),
        },
    ];
@endphp
<div data-assistant
    data-state-url="{{ route('assistant.show') }}"
    data-ask-url="{{ route('assistant.messages.store') }}"
    data-clear-url="{{ route('assistant.history.destroy') }}"
    data-concern-url="{{ route('concerns.store') }}"
    data-navigate-url="{{ route('navigate') }}"
    data-pages='@json($pages)'>

    <button type="button" data-assistant-open aria-haspopup="dialog" aria-controls="assistant-panel"
        class="assistant-launcher fixed right-4 bottom-4 z-40 inline-flex min-h-12 items-center gap-2.5 rounded-full bg-primary py-2 pr-5 pl-2 text-sm font-semibold text-white shadow-lg shadow-primary/30 transition hover:bg-primary-hover focus-visible:outline-offset-4 sm:right-6 sm:bottom-6">
        <span class="grid size-8 place-items-center rounded-full bg-secondary text-primary" aria-hidden="true">
            @include('partials.assistant-mark', ['class' => 'size-5'])
        </span>
        Ask TCC NAV
    </button>

    <dialog id="assistant-panel" data-assistant-panel aria-labelledby="assistant-title"
        class="assistant-panel fixed inset-0 z-50 m-0 h-dvh max-h-none w-full max-w-none flex-col overflow-hidden bg-bg-light p-0 text-text-primary open:flex sm:inset-auto sm:right-6 sm:bottom-6 sm:h-[min(42rem,calc(100dvh-3rem))] sm:w-[26rem] sm:rounded-2xl sm:border sm:border-border sm:shadow-2xl sm:shadow-primary/20">

        <header class="flex shrink-0 items-center gap-3 bg-primary px-4 py-3 text-white">
            <span class="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-primary" aria-hidden="true">
                @include('partials.assistant-mark', ['class' => 'size-5'])
            </span>
            <div class="min-w-0 flex-1">
                <h2 id="assistant-title" class="text-base leading-tight font-semibold">Ask TCC NAV</h2>
                <p class="truncate text-xs text-white/75">Classes, places, alerts and the app</p>
            </div>
            <button type="button" data-assistant-clear
                class="min-h-11 rounded-lg px-3 text-xs font-semibold text-white/85 transition hover:bg-white/10 hover:text-white disabled:opacity-50">
                Clear
            </button>
            <button type="button" data-assistant-close aria-label="Close Ask TCC NAV"
                class="grid size-11 place-items-center rounded-lg text-white/85 transition hover:bg-white/10 hover:text-white">
                <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                </svg>
            </button>
        </header>

        {{-- The official alert, pinned while one is active (filled from the state and every cnas:alert poll). --}}
        <div data-assistant-alert class="shrink-0 border-b border-border bg-white px-4 py-3" hidden></div>

        <div data-assistant-scroll class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
            <div data-assistant-intro class="mb-4">
                <p class="text-sm text-text-muted">
                    Ask about your next class, where a place is, alerts, or how to use TCC NAV. Answers come from TCC NAV’s own data.
                </p>
                <div data-assistant-chips class="mt-3 flex flex-wrap gap-2"></div>
            </div>

            <ol data-assistant-thread class="assistant-thread relative space-y-4" role="log" aria-live="polite" aria-label="Conversation"></ol>
        </div>

        <form data-assistant-form class="shrink-0 border-t border-border bg-white px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]" novalidate>
            <label for="assistant-input" class="sr-only">Your question</label>
            <div class="flex items-end gap-2 rounded-xl border border-border bg-bg-light px-3 py-1.5 focus-within:border-secondary focus-within:ring-2 focus-within:ring-secondary/30">
                <textarea id="assistant-input" data-assistant-input rows="1" maxlength="500" enterkeyhint="send"
                    placeholder="Ask about TCC or the app…" aria-describedby="assistant-counter assistant-privacy"
                    class="max-h-32 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-sm outline-none placeholder:text-text-muted"></textarea>
                <button type="submit" data-assistant-send aria-label="Send question" disabled
                    class="mb-0.5 grid size-9 shrink-0 place-items-center rounded-lg bg-secondary text-primary transition hover:bg-secondary-hover disabled:cursor-not-allowed disabled:bg-border disabled:text-text-muted">
                    <svg class="size-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M5 12h14M13 6l6 6-6 6" />
                    </svg>
                </button>
            </div>
            <div class="mt-1.5 flex items-start justify-between gap-3 px-1 text-[11px] leading-snug text-text-muted">
                <p id="assistant-privacy">Your question goes to an AI service to be answered. TCC NAV doesn’t store it.</p>
                <p id="assistant-counter" data-assistant-counter class="shrink-0 tabular-nums" aria-live="polite"></p>
            </div>
        </form>
    </dialog>
</div>
