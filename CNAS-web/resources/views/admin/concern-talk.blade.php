{{-- One conversation, beside the list of Concerns (admin/concerns-page): what it is about and who sent it, their message,
     the administrators' replies in order, and the reply box ("Mark resolved too" ticked by default; errors in the bag
     reply{id}). Live: the head and the messages; the reply box is never swapped, so a reply being written is kept. --}}
@php
    $campusTime = fn ($time) => $time->timezone('Asia/Manila')->format('M j, Y, g:i A');
    $sender = $concern->user;
    $senderName = $sender?->full_name ?? 'Visitor';
    $replyErrors = $errors->getBag('reply'.$concern->id);
    $resolved = $concern->isResolved();
@endphp
<header id="concern-toolbar" class="talk-head" data-live-region>
    <a href="{{ $concerns->url($concerns->currentPage()) }}" class="bldg-back talk-back" data-desk-link="close"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>{{ $resolved ? 'Resolved concerns' : 'Open concerns' }}</a>
    <div class="talk-who">
        @include('admin.face', ['person' => $sender])
        <div>
            <h2>{{ $concern->topic->label() }}</h2>
            <p>
                <b>{{ $senderName }}</b>
                <span>{{ $sender ? implode(', ', array_filter([$sender->role->label(), $sender->school_id])) : 'Visitor, no account' }}</span>
                @if ($sender)<a href="{{ route('admin.accounts.show', $sender) }}">Open account</a>@endif
            </p>
        </div>
    </div>
    <form method="POST" action="{{ route($resolved ? 'admin.concerns.reopen' : 'admin.concerns.resolve', $concern) }}">
        @csrf
        @method('PATCH')
        <button class="bldg-act">{{ $resolved ? 'Reopen' : 'Mark resolved' }}</button>
    </form>
</header>

<ol id="concern-thread" class="talk" tabindex="0" aria-label="The conversation" data-live-region data-live-toast="new reply|new replies" data-desk-end>
    <li class="said-by">
        @include('admin.face', ['person' => $sender, 'showOnline' => false])
        <div>
            <p>{{ $concern->message }}</p>
            <small>{{ $senderName }}, <time datetime="{{ $concern->created_at->toIso8601String() }}">{{ $campusTime($concern->created_at) }}</time></small>
        </div>
    </li>
    @foreach ($concern->replies as $reply)
        <li class="said-by" data-live-key="{{ $reply->id }}" data-mine @if ($loop->last && session('replied')) data-fresh @endif>
            <span class="face" data-role="admin" aria-hidden="true">{{ $reply->author?->initials ?? 'A' }}</span>
            <div>
                <p>{{ $reply->message }}</p>
                <small>{{ $reply->author?->is(auth()->user()) ? 'You' : ($reply->author?->full_name ?? 'An administrator') }}, <time datetime="{{ $reply->created_at->toIso8601String() }}">{{ $campusTime($reply->created_at) }}</time></small>
            </div>
        </li>
    @endforeach
    @if ($resolved)
        <li class="talk-end">Resolved {{ $concern->resolved_at->timezone('Asia/Manila')->format('M j') }}</li>
    @endif
</ol>

<form id="reply" class="answer" method="POST" action="{{ route('admin.concerns.reply', $concern) }}" novalidate data-submit-once data-desk-typed="sent your reply">
    @csrf
    <label for="reply-message" class="sr-only">Your reply to {{ $sender?->first_name ?? $concern->email }}</label>
    <textarea id="reply-message" name="message" rows="2" maxlength="{{ \App\Services\ConcernInbox::REPLY_MAX }}" required placeholder="Write your reply"
        @if ($replyErrors->has('message')) aria-invalid="true" aria-describedby="reply-error" autofocus @endif>{{ $replyErrors->any() ? old('message') : '' }}</textarea>
    @if ($replyErrors->has('message'))
        <p id="reply-error" class="answer-error">{{ $replyErrors->first('message') }}</p>
    @endif
    <div>
        <button class="btn btn-primary" type="submit" data-loading-text="Sending…">
            <span data-submit-spinner hidden class="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" aria-hidden="true"></span>
            <span data-submit-label>Send</span>
        </button>
        @unless ($resolved)
            <input type="hidden" name="resolve" value="0">
            <label class="tick"><input type="checkbox" name="resolve" value="1" @checked($replyErrors->any() ? old('resolve') : true)>Mark resolved too</label>
        @endunless
        <small>Goes to <b>{{ $concern->email }}</b>{{ $sender ? ' and their portal' : '' }}</small>
    </div>
</form>
