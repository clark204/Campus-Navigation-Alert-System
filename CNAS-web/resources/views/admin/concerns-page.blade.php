{{-- Admin "Concerns" (Admin\ConcernController): one sheet with the list on the left and, beside it, the conversation that
     is open ($concern, admin/concern-talk) or how many people wait for an answer. On a phone the conversation takes the
     place of the list. Every row is a link to the conversation's own address; js/desk.js opens it without a reload.
     $unreadIds: concerns this admin hasn't opened yet. Times are campus time. Live (LiveUpdates): the folders, the list,
     the conversation and the letter box update on their own, new rows highlighted. --}}
@extends('layout.admin-layout')

@php
    $now = now()->timezone('Asia/Manila');
    $local = fn ($time) => $time->timezone('Asia/Manila');
    $listTime = fn ($time) => match (true) {
        $local($time)->isSameDay($now) => $local($time)->format('g:i A'),
        $local($time)->isSameYear($now) => $local($time)->format('M j'),
        default => $local($time)->format('n/j/y'),
    };
    // The headings in the list: the day of the open ones, the month of the resolved ones.
    $dayOf = fn ($time) => match (true) {
        $showResolved => $local($time)->format($local($time)->isSameYear($now) ? 'F' : 'F Y'),
        $local($time)->isSameDay($now) => 'Today',
        $local($time)->isSameDay($now->copy()->subDay()) => 'Yesterday',
        default => 'Earlier',
    };
    $listed = fn ($each) => $showResolved ? $each->resolved_at : $each->created_at;
    $folders = ['open' => ['Open', $openCount, []], 'resolved' => ['Resolved', $resolvedCount, ['status' => 'resolved']]];
    if ($concern) {
        $breadcrumbs = [['label' => $concern->topic->label()]];
    }
@endphp

@section('title', $concern ? $concern->topic->label().' · Concerns' : 'Concerns')
@section('heading', 'Concerns')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        @include('portal.page-title', ['title' => 'Concerns', 'lead' => 'Messages from Help & contact and the site footer. Your reply is emailed to them and shows in their portal.'])

        <div class="bldg-fit">
            <div class="desk post" data-desk @if ($concern) data-open @endif>
                <section class="desk-side" aria-label="Messages">
                    <nav id="concern-folders" class="folders" aria-label="Folders" data-live-region data-desk-part>
                        @foreach ($folders as $folder => [$name, $count, $query])
                            <a href="{{ route('admin.concerns.index', $query) }}" data-desk-link="list" @if ($showResolved === ($folder === 'resolved')) aria-current="page" @endif>{{ $name }}<span>{{ $count }}</span></a>
                        @endforeach
                    </nav>

                    <div id="concern-list" class="desk-list" data-live-region data-live-toast="new concern|new concerns" data-desk-part>
                        @forelse ($concerns->groupBy(fn ($each) => $dayOf($listed($each))) as $day => $found)
                            <h3>{{ $day }}</h3>
                            <ul>
                                @foreach ($found as $each)
                                    @php
                                        $unread = in_array($each->id, $unreadIds, true);
                                        $messages = 1 + $each->replies_count;
                                    @endphp
                                    <li data-live-key="{{ $each->id }}">
                                        <a href="{{ route('admin.concerns.show', $each) }}" class="mail" data-desk-link @if ($each->is($concern)) aria-current="true" @endif @if ($unread) data-unread @endif>
                                            @include('admin.face', ['person' => $each->user, 'showOnline' => false])
                                            <span class="mail-who">
                                                <b>@if ($unread)<span class="sr-only">Unread: </span>@endif{{ $each->user?->full_name ?? 'Visitor' }}</b>
                                                <time datetime="{{ $listed($each)->toIso8601String() }}">{{ $listTime($listed($each)) }}</time>
                                            </span>
                                            <span class="mail-topic">
                                                {{ $each->topic->label() }}
                                                @if ($messages > 1)
                                                    <i role="img" title="Answered" aria-label="{{ $messages }} messages"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg></i>
                                                @endif
                                            </span>
                                            <span class="mail-line">{{ \Illuminate\Support\Str::limit(preg_replace('/\s+/', ' ', $each->message), 140) }}</span>
                                        </a>
                                    </li>
                                @endforeach
                            </ul>
                        @empty
                            <p class="desk-none">{{ $showResolved ? 'Messages you mark resolved are kept here.' : 'No open messages.' }}</p>
                        @endforelse
                        @if ($concerns->hasPages())
                            <div class="desk-pages">{{ $concerns->links() }}</div>
                        @endif
                    </div>
                </section>

                <section id="concern-main" class="desk-main" aria-label="The message" tabindex="-1" data-desk-part data-desk-main>
                    @includeWhen($concern, 'admin.concern-talk')
                    @includeUnless($concern, 'admin.concern-idle')
                </section>
            </div>
        </div>
    </div>
@endsection
