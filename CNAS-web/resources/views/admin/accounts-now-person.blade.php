{{-- One person in admin/accounts-now. Needs $person. --}}
<a href="{{ route('admin.accounts.show', $person) }}" class="person" data-desk-link>
    @include('admin.face')
    <span class="person-name"><b>{{ $person->full_name }}</b><small>{{ implode(', ', array_filter([$person->role->label(), $person->program?->name])) }}</small></span>
</a>
