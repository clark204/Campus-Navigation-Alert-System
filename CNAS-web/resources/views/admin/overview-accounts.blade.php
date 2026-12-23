{{-- "Accounts" on the admin Overview: how many, by role, and the students by college. Needs $accounts and $colleges
     (AdminAnalytics). The role colors were checked together for color blindness and contrast; each has its number. --}}
@use('App\Enums\UserRole')
@php
    $roles = [
        ['label' => 'Students', 'color' => '#8A2A3C', 'count' => $accounts['by_role'][UserRole::Student->value]],
        ['label' => 'Faculty', 'color' => '#C08A12', 'count' => $accounts['by_role'][UserRole::Faculty->value]],
        ['label' => 'Staff', 'color' => '#3E6FB0', 'count' => $accounts['by_role'][UserRole::Staff->value]],
        ['label' => 'Admins', 'color' => '#D0693E', 'count' => $accounts['by_role'][UserRole::Admin->value]],
    ];
    $new = fn (int $count): string => $count === 0 ? 'none' : number_format($count);
@endphp
<div class="flex items-baseline justify-between gap-4">
    <h2 id="accounts-heading" class="font-semibold">Accounts</h2>
    <a href="{{ route('admin.accounts.index') }}" class="py-1 text-sm font-semibold text-primary underline decoration-secondary/60 underline-offset-4 transition hover:decoration-primary">See all</a>
</div>
<p class="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{{ number_format($accounts['total']) }}</p>
<p class="mt-0.5 text-sm text-text-muted">{{ ucfirst($new($accounts['this_week'])) }} new this week, {{ $new($accounts['last_week']) }} last week</p>

<div class="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
    @foreach ($roles as $role)
        @if ($role['count'] > 0)
            <span class="min-w-1" style="flex: {{ $role['count'] }}; background: {{ $role['color'] }}"></span>
        @endif
    @endforeach
</div>
<dl class="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-sm">
    @foreach ($roles as $role)
        <div class="flex items-center gap-2">
            <span class="size-2.5 shrink-0 rounded-[3px]" style="background: {{ $role['color'] }}" aria-hidden="true"></span>
            <dt>{{ $role['label'] }}</dt>
            <dd class="ml-auto font-semibold tabular-nums">{{ number_format($role['count']) }}</dd>
        </div>
    @endforeach
</dl>

<h3 class="mt-5 border-t border-border pt-4 text-sm font-semibold">Students by college</h3>
@if ($colleges === [])
    <p class="mt-1.5 text-sm text-text-muted">No students have registered yet</p>
@else
    <dl class="mt-1.5 flex flex-col gap-1.5 text-sm">
        @foreach ($colleges as $college)
            <div class="flex justify-between gap-4">
                <dt class="min-w-0 text-text-muted">{{ $college['name'] }}</dt>
                <dd class="font-semibold tabular-nums">{{ number_format($college['students']) }}</dd>
            </div>
        @endforeach
    </dl>
@endif
