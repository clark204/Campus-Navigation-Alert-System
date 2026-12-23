{{-- "Coming up" on the portal Home: the classes of the next two days that have any, with the room and "Go" (directions)
     when it is on the map. Today is on the day line above. Needs ClassSchedules::home(): $comingUp. --}}
@use('Illuminate\Support\Carbon')
<section class="rounded-2xl border border-border bg-surface p-5" aria-labelledby="coming-up-heading">
    <h2 id="coming-up-heading" class="font-semibold">Coming up</h2>
    @foreach ($comingUp as $day)
        <h3 class="mt-4 flex items-baseline justify-between gap-3 border-b border-border pb-2 text-sm font-semibold text-primary">
            {{ $day['when'] }}
            <time datetime="{{ $day['date']->toDateString() }}" class="text-xs font-medium text-text-muted">{{ $day['date']->format($day['when'] === 'Tomorrow' ? 'l, M j' : 'M j') }}</time>
        </h3>
        <ul class="divide-y divide-border">
            @foreach ($day['classes'] as $class)
                <li class="flex items-center gap-3 py-2.5 sm:gap-4">
                    <p class="w-19 shrink-0 text-sm font-semibold whitespace-nowrap tabular-nums">
                        {{ Carbon::createFromFormat('H:i', $class->starts_at)->format('g:i A') }}
                        <span class="block text-xs font-normal text-text-muted">to {{ Carbon::createFromFormat('H:i', $class->ends_at)->format('g:i A') }}</span>
                    </p>
                    <div class="min-w-0 flex-1 wrap-anywhere">
                        <p class="text-sm font-semibold">
                            {{ $class->subject }}
                            @if ($class->section)
                                <span class="text-xs font-normal text-text-muted">{{ $class->section }}</span>
                            @endif
                        </p>
                        @include('portal.class-room', ['class' => $class])
                    </div>
                    @includeWhen($class->room, 'portal.go-button', ['goTo' => $class->room, 'goClass' => 'shrink-0 px-3 text-sm'])
                </li>
            @endforeach
        </ul>
    @endforeach
</section>
