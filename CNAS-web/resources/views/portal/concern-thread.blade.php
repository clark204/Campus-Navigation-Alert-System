{{-- One of the user's messages on Help & contact as a conversation: what they wrote on the right, the administrator's
     replies on the left, and how it stands. Needs $concern (with replies), $topicIcon and $icon.
     id: the bell's "The administrator replied" opens the page here. --}}
@php($when = fn ($time) => $time->timezone('Asia/Manila')->format('M j, Y, g:i A'))
<li id="concern-{{ $concern->id }}" class="help-thread grid scroll-mt-24 gap-3 px-5 py-5 sm:px-7">
    <div class="flex items-center gap-3">
        <span class="grid size-9 shrink-0 place-items-center rounded-full bg-secondary/15 text-primary">
            <svg class="size-4.5" viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $topicIcon }}" /></svg>
        </span>
        <h3 class="min-w-0 flex-1 text-sm font-semibold">{{ $concern->topic->label() }}</h3>
        <span @class([
            'inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold',
            'bg-safe-tint text-safe' => $concern->isResolved(),
            'bg-secondary/20 text-primary' => ! $concern->isResolved(),
        ])>
            <span @class(['size-1.5 rounded-full', 'bg-safe' => $concern->isResolved(), 'bg-secondary-hover' => ! $concern->isResolved()]) aria-hidden="true"></span>
            {{ $concern->isResolved() ? 'Resolved' : 'Open' }}
        </span>
    </div>

    <p class="justify-self-end -mb-1.5 text-xs text-text-muted">
        You sent this <time datetime="{{ $concern->created_at->toIso8601String() }}">{{ $when($concern->created_at) }}</time>
    </p>
    <div class="help-bubble help-bubble-mine">
        <p class="help-bubble-words">{{ $concern->message }}</p>
        {{-- Long ones are cut to a few lines (css/help.css) until this is opened; live updates keep it open by its id. --}}
        @if (mb_strlen($concern->message) > 280 || substr_count($concern->message, "\n") > 4)
            <details id="concern-{{ $concern->id }}-all">
                <summary><span>Show all</span><span>Show less</span></summary>
            </details>
        @endif
    </div>

    @foreach ($concern->replies as $reply)
        <p class="-mb-1.5 text-xs text-text-muted">
            The administrator replied <time datetime="{{ $reply->created_at->toIso8601String() }}">{{ $when($reply->created_at) }}</time>
        </p>
        <div data-live-key="{{ $reply->id }}" class="help-bubble help-bubble-reply">
            <p>{{ $reply->message }}</p>
        </div>
    @endforeach

    @if ($concern->replies->isEmpty() && ! $concern->isResolved())
        <p class="text-sm text-text-muted">Waiting for the administrator’s reply.</p>
    @endif
</li>
