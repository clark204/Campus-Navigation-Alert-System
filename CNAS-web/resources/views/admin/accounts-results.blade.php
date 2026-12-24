{{-- The Accounts list by the month people joined, its "Showing … of …" line and the pages: the part the live search swaps
     in (accounts.js asks Admin\AccountController for it with the X-Accounts-Results header). Rows and pages are plain links,
     so all of it works without JavaScript. Needs $accounts (paginator), $account (the open one, or null), $filters (the
     query the links keep), $search, $trustedOnly. --}}
@php
    // Without filters an account's own address already opens the page it is on.
    $keep = $filters && $accounts->currentPage() > 1 ? [...$filters, 'page' => $accounts->currentPage()] : $filters;
    $joined = fn ($person) => $person->created_at === null ? 'Join date unknown' : 'Joined in '.$person->created_at->timezone('Asia/Manila')->format('F Y');
@endphp

@if ($accounts->isEmpty())
    <div class="bldg-none">
        <p>{{ $search !== '' ? 'No one matches “'.$search.'”.' : 'No accounts here yet.' }}</p>
        @if ($search !== '')
            <a href="{{ route('admin.accounts.index', array_diff_key($filters, ['q' => ''])) }}" data-clear-search>Clear the search</a>
        @elseif ($trustedOnly)
            <p>Open a faculty or staff account and turn on “Can send emergency alerts”.</p>
        @endif
    </div>
@else
    @foreach ($accounts->groupBy($joined) as $month => $people)
        <h3>{{ $month }}</h3>
        <ul>
            @foreach ($people as $person)
                <li data-live-key="{{ $person->id }}">
                    <a href="{{ route('admin.accounts.show', [$person, ...$keep]) }}" class="person" data-desk-link @if ($person->is($account)) aria-current="true" @endif>
                        @include('admin.face')
                        <span class="person-name"><b title="{{ $person->full_name }}">{{ $person->full_name }}</b><small>{{ $person->email }}</small></span>
                        <span class="person-role"><b>{{ $person->role->label() }}</b><small>{{ $person->program?->name ?? $person->school_id }}</small></span>
                        @if ($person->isTrustedForAlerts())
                            <i class="person-sends" title="Can send emergency alerts"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6zm-3 9 2 2 4-4"/></svg><span class="sr-only">Can send emergency alerts</span></i>
                        @endif
                    </a>
                </li>
            @endforeach
        </ul>
    @endforeach
@endif

<div class="desk-pages">
    @if ($accounts->total() > 0)
        <p data-results-summary>Showing {{ $accounts->firstItem() }} to {{ $accounts->lastItem() }} of {{ number_format($accounts->total()) }}</p>
    @endif
    {{ $accounts->links() }}
</div>
