{{-- The Accounts list, its "Showing … of …" line and the pages: the part the live search swaps in (accounts.js asks
     Admin\AccountController@index for it with the X-Accounts-Results header). Pages are plain links, so paging works
     without JavaScript; the bar is the site's pages view (pagination/pages). Needs $accounts (paginator), $search,
     $role, $trustedOnly. --}}
@php
    $joined = fn ($time) => $time === null ? 'Date unknown' : $time->timezone('Asia/Manila')->format($time->isCurrentYear() ? 'M j' : 'M j, Y');
    $clearSearchUrl = route('admin.accounts.index', array_filter(['role' => $role?->value, 'trusted' => $trustedOnly ? 1 : null]));
@endphp

@if ($accounts->isEmpty())
    <div class="px-5 py-12 text-center">
        <p class="font-semibold">{{ $search !== '' ? 'No one matches “'.$search.'”.' : 'No accounts here yet.' }}</p>
        <p class="mt-1 text-sm text-text-muted">
            @if ($search !== '')
                Check the spelling, or <a href="{{ $clearSearchUrl }}" data-clear-search class="font-semibold text-primary underline underline-offset-4">clear the search</a>.
            @elseif ($trustedOnly)
                Open a faculty or staff account and turn on “Can send emergency alerts”.
            @else
                Create one with the button above.
            @endif
        </p>
    </div>
@else
    <ul id="accounts-list" class="divide-y divide-border">
        @foreach ($accounts as $account)
            @include('admin.account-row', ['account' => $account, 'joined' => $joined])
        @endforeach
    </ul>
@endif

<div class="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-3">
    <p data-results-summary class="text-sm text-text-muted tabular-nums">
        @if ($accounts->total() === 0)
            0 accounts
        @else
            Showing {{ $accounts->firstItem() }} to {{ $accounts->lastItem() }} of {{ $accounts->total() }}
        @endif
    </p>

    {{ $accounts->links() }}
</div>
