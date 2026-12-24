{{-- A person on the admin pages: their initials, tinted by role, with a green dot while they're online. Needs $person
     (User, or null for a visitor or an account that is gone). $showOnline: false leaves the dot out. --}}
@php
    $online = $person && ($showOnline ?? true) && $person->isOnline();
@endphp
<span class="face" data-role="{{ $person?->role->value ?? 'visitor' }}" @if ($online) data-online title="Online now" @endif>
    @if ($person)
        <span aria-hidden="true">{{ $person->initials }}</span>
    @else
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 6.5 12 13l8.5-6.5"/></svg>
    @endif
    @if ($online)<span class="sr-only">(online now)</span>@endif
</span>
