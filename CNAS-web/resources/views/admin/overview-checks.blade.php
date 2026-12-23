{{-- "Things to check" on the admin Overview: how ready the campus is for the next alert, and what people need. One line each,
     with the page that has the rest. Needs $alerts, $reach and $concerns (AdminAnalytics). --}}
@use('Illuminate\Support\Carbon')
@use('Illuminate\Support\Str')
@php
    $last = $alerts['last'];
    $link = 'shrink-0 py-1 text-sm font-semibold text-primary underline decoration-secondary/60 underline-offset-4 transition hover:decoration-primary';
    $line = 'flex items-baseline justify-between gap-4';
    $devices = $reach['phones'] + $reach['browsers'];
    // The one or two topics people wrote about most.
    $topics = collect($concerns['by_topic'])->where('count', '>', 0)->take(2)->pluck('label')->join(' and ');
    $reply = $concerns['median_reply_hours'];

    if ($last) {
        $needHelp = min($last['need_help'], $last['answered']);
        // Who answered, one mark each while they fit; a bar of the three shares after that.
        $answers = [
            ['count' => $needHelp, 'class' => 'border-alarm bg-alarm'],
            ['count' => $last['answered'] - $needHelp, 'class' => 'border-safe bg-safe'],
            ['count' => max(0, $last['accounts'] - $last['answered']), 'class' => 'border-[#CFC7BF] bg-transparent'],
        ];
        $oneEach = $last['accounts'] <= 12;
    }
@endphp
<h2 id="checks-heading" class="font-semibold">Things to check</h2>
<ul class="mt-1 divide-y divide-border">
    <li class="py-4">
        @if ($last)
            <div class="{{ $line }}">
                <p class="font-semibold">{{ number_format($last['answered']) }} of {{ number_format($last['accounts']) }} answered the last {{ $last['is_drill'] ? 'drill' : 'emergency' }}</p>
                <a href="{{ route('admin.alerts.show', $last['id']) }}" class="{{ $link }}">See answers</a>
            </div>
            @if ($last['accounts'] > 0)
                <div aria-hidden="true" @class(['my-2.5 flex', 'gap-1.5' => $oneEach, 'h-3 gap-0.5 overflow-hidden rounded-full' => ! $oneEach])>
                    @foreach ($answers as $answer)
                        @if ($oneEach)
                            @for ($i = 0; $i < $answer['count']; $i++)
                                <span class="size-5 rounded-full border-2 {{ $answer['class'] }}"></span>
                            @endfor
                        @elseif ($answer['count'] > 0)
                            <span class="min-w-1 border {{ $answer['class'] }}" style="flex: {{ $answer['count'] }}"></span>
                        @endif
                    @endforeach
                </div>
            @endif
            <p class="text-sm wrap-anywhere text-text-muted">
                {{ $last['title'] }}, {{ Carbon::parse($last['sent_at'])->timezone('Asia/Manila')->format('M j') }}@if ($last['need_help'] > 0), <span class="font-semibold text-alarm">{{ number_format($last['need_help']) }} asked for help</span>@endif
            </p>
        @else
            <div class="{{ $line }}">
                <p class="font-semibold">No emergency or drill sent yet</p>
                <a href="{{ route('admin.alerts.create') }}" class="{{ $link }}">Run a drill</a>
            </div>
            <p class="text-sm text-text-muted">A drill shows how many people answer</p>
        @endif
    </li>
    <li class="py-4">
        <div class="{{ $line }}">
            <p class="font-semibold">{{ $devices === 0 ? 'No device gets alerts yet' : number_format($devices).' '.($devices === 1 ? 'device gets' : 'devices get').' alerts' }}</p>
            <a href="{{ route('admin.settings', ['tab' => 'system-status']) }}" class="{{ $link }}">System status</a>
        </div>
        <p class="text-sm text-text-muted">
            {{ number_format($reach['phones']) }} {{ Str::plural('phone', $reach['phones']) }} with the app, {{ number_format($reach['browsers']) }} {{ Str::plural('browser', $reach['browsers']) }}
        </p>
    </li>
    <li class="py-4">
        <div class="{{ $line }}">
            <p class="font-semibold">{{ $concerns['open'] === 0 ? 'No' : number_format($concerns['open']) }} open {{ Str::plural('concern', $concerns['open']) }}</p>
            <a href="{{ route('admin.concerns.index') }}" class="{{ $link }}">Inbox</a>
        </div>
        <p class="text-sm text-text-muted">
            @if ($concerns['last_30'] === 0)
                Nobody wrote in the last 30 days
            @else
                {{ number_format($concerns['last_30']) }} in the last 30 days, {{ $concerns['last_30'] > 1 ? 'most ' : '' }}about {{ Str::lower($topics) }}{{ match (true) {
                    $reply === null => '',
                    $reply < 1 => ', first reply in under an hour',
                    default => ", first reply in about {$reply} hours",
                } }}
            @endif
        </p>
    </li>
    <li class="pt-4">
        <div class="{{ $line }}">
            <p class="font-semibold">{{ $alerts['drills_90'] === 0 ? 'No drills' : number_format($alerts['drills_90']).' '.Str::plural('drill', $alerts['drills_90']) }} in 90 days</p>
            <a href="{{ route('admin.alerts.index') }}" class="{{ $link }}">Alerts</a>
        </div>
        <p class="text-sm text-text-muted">{{ number_format($alerts['last_90']) }} {{ Str::plural('alert', $alerts['last_90']) }} in all</p>
    </li>
</ul>
