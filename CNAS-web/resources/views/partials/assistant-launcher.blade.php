{{-- Opens "Ask TCC NAV" (partials/assistant, docs/assistant.md) from the top bar, so it never covers the page. Only the
     mark on phones. resources/js/assistant.js sets aria-expanded; a second click closes the panel beside the page. --}}
<button type="button" data-assistant-open aria-haspopup="dialog" aria-controls="assistant-panel" aria-expanded="false" aria-label="Ask TCC NAV"
    class="inline-flex size-11 shrink-0 items-center justify-center gap-2 rounded-xl text-sm font-semibold text-primary transition hover:bg-secondary/10 focus-visible:ring-4 focus-visible:ring-secondary/40 focus-visible:outline-none aria-expanded:bg-secondary/20 sm:w-auto sm:border sm:border-border sm:pr-3.5 sm:pl-3 sm:hover:border-secondary sm:aria-expanded:border-secondary">
    @include('partials.assistant-mark', ['class' => 'size-6 sm:size-5'])
    <span class="max-sm:hidden">Ask TCC NAV</span>
</button>
