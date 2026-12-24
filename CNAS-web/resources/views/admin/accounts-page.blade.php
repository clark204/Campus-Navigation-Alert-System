{{-- Admin "Accounts" (Admin\AccountController): one sheet with everyone on the left and, beside it, the account that is
     open ($account, admin/account-open) or who is online now (admin/accounts-now). On a phone the account takes the place
     of the list. The people themselves are the filter: one figure for each account, tinted by role (with many accounts one
     figure stands for several people; the numbers are always exact). ?q= searches on the server, so people's details never
     go to the browser in bulk; ?trusted=1 lists who can send alerts. Every row is a link to the account's own address;
     js/desk.js opens it without a reload and js/accounts.js searches as you type (without JavaScript, Enter does). Live
     (LiveUpdates): the figures, the list and who is online; never the open account. --}}
@extends('layout.admin-layout')
@use('App\Enums\UserRole')

@php
    $crowd = [[UserRole::Student, 'Students'], [UserRole::Faculty, 'Faculty'], [UserRole::Staff, 'Staff'], [UserRole::Admin, 'Admins']];
    $total = $countsByRole->sum();
    $each = collect([1, 2, 5, 10, 20, 50, 100, 200, 500])->first(fn ($size) => $total / $size <= 48, 1000);
    // Pressing the filter that is on shows everyone again.
    $only = fn (array $filter, bool $on) => route('admin.accounts.index', array_filter([...($on ? [] : $filter), 'q' => $search]));
    if ($account) {
        $breadcrumbs = [['label' => $account->full_name]];
    }
@endphp

@section('title', $account ? $account->full_name : 'Accounts')
@section('heading', 'Accounts')

@section('content.admin')
    <div class="flex min-w-0 flex-col gap-6">
        <div class="flex flex-wrap items-start justify-between gap-4">
            @include('portal.page-title', ['title' => 'Accounts', 'lead' => 'Students register with their COR. Faculty and staff accounts are made here.'])
            <a href="{{ route('admin.accounts.create') }}" class="btn btn-primary">Create account</a>
        </div>

        <div class="bldg-fit">
            <div class="desk folk" data-desk @if ($account) data-open @endif>
                <section class="desk-side" aria-labelledby="list-heading">
                    <h2 id="list-heading" class="sr-only">Everyone</h2>
                    <form method="GET" action="{{ route('admin.accounts.index') }}" role="search" class="bldg-search folk-search" data-accounts-search
                        data-results-header="{{ \App\Http\Controllers\Admin\AccountController::RESULTS_HEADER }}">
                        <span id="accounts-filters" data-desk-part hidden>
                            @if ($role)<input type="hidden" name="role" value="{{ $role->value }}">@endif
                            @if ($trustedOnly)<input type="hidden" name="trusted" value="1">@endif
                        </span>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zm9 2-4-4"/></svg>
                        <input id="accounts-search" name="q" type="search" value="{{ $search }}" maxlength="100" autocomplete="off" spellcheck="false"
                            placeholder="Name, school ID or email" aria-label="Search accounts" aria-controls="accounts-results">
                    </form>

                    <nav id="accounts-people" class="crowd" aria-label="Show only" data-live-region data-desk-part @if ($role || $trustedOnly) data-some @endif>
                        @foreach ($crowd as [$kind, $name])
                            @php
                                $count = (int) ($countsByRole[$kind->value] ?? 0);
                                $figures = (int) ceil($count / $each);
                                $online = min($figures, (int) ceil(($onlineByRole[$kind->value] ?? 0) / $each));
                                $on = $role === $kind && ! $trustedOnly;
                            @endphp
                            <a href="{{ $only(['role' => $kind->value], $on) }}" data-keeps-search data-desk-link="list" @if ($on) aria-current="true" @endif>
                                <span class="crowd-figures" data-role="{{ $kind->value }}" aria-hidden="true">
                                    @for ($i = 0; $i < $figures; $i++)<svg viewBox="0 0 12 20" @if ($i < $online) data-online @endif><circle cx="6" cy="4" r="3.2"/><path d="M1 19v-6.5a5 5 0 0 1 10 0V19z"/></svg>@endfor
                                </span>
                                <span>{{ $name }} <b>{{ number_format($count) }}</b></span>
                            </a>
                        @endforeach
                        <a href="{{ $only(['trusted' => 1], $trustedOnly) }}" data-keeps-search data-desk-link="list" @if ($trustedOnly) aria-current="true" @endif>
                            <span class="crowd-shield"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6zm-3 9 2 2 4-4"/></svg></span>
                            <span>Can send alerts <b>{{ $trustedCount }}</b></span>
                        </a>
                        @if ($each > 1)
                            <p>One figure is {{ $each }} people</p>
                        @endif
                    </nav>

                    <div id="accounts-results" class="desk-list" data-accounts-results data-live-region data-live-toast="new account|new accounts" data-desk-part aria-live="polite">
                        @include('admin.accounts-results')
                    </div>
                </section>

                <section id="account-main" class="desk-main" aria-label="The account" tabindex="-1" data-desk-part data-desk-main>
                    @includeWhen($account, 'admin.account-open')
                    @includeUnless($account, 'admin.accounts-now')
                </section>
            </div>
        </div>
    </div>
@endsection
