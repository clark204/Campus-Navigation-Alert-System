{{-- Beside the Accounts list while no account is open: who is online now and who can send an emergency alert. Needs
     $onlineNow and $trustedPeople (the first few), $onlineByRole, $trustedCount. --}}
@php
    $onlineCount = $onlineByRole->sum();
@endphp
<div id="accounts-now" class="now" data-live-region>
    <h2><i class="now-dot" aria-hidden="true"></i>{{ number_format($onlineCount) }} online now</h2>
    <ul>
        @foreach ($onlineNow as $person)
            <li>@include('admin.accounts-now-person')</li>
        @endforeach
    </ul>
    @if ($onlineCount > $onlineNow->count())
        <p>And {{ number_format($onlineCount - $onlineNow->count()) }} more.</p>
    @endif

    <h2>Can send emergency alerts</h2>
    @if ($trustedPeople->isEmpty())
        <p>Only administrators for now. To let a guard or the clinic warn everyone too, open their account and turn it on.</p>
    @else
        <p>Besides you, these people can warn everyone from their own portal.</p>
        <ul>
            @foreach ($trustedPeople as $person)
                <li>@include('admin.accounts-now-person')</li>
            @endforeach
        </ul>
        @if ($trustedCount > $trustedPeople->count())
            <p><a href="{{ route('admin.accounts.index', ['trusted' => 1]) }}" data-desk-link="list">Show all {{ $trustedCount }}</a></p>
        @endif
    @endif
</div>
