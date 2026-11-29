{{-- The pages of every paged list on the site (the default paginator view, set in AppServiceProvider; Buildings and
     Rooms draw the same buttons in table-search.js): Previous and Next with arrows, the page numbers with gaps, the
     current page filled in, Previous/Next greyed out at the ends. Under 640 px the numbers give way to "Page 3 of 7",
     so the bar never overflows its card. $label names the bar for screen readers ("Pages" by default). --}}
@php
    $button = 'inline-flex h-9 min-w-9 items-center justify-center gap-1 rounded-lg border px-2.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary';
    $idle = 'border-border bg-surface text-primary hover:border-secondary hover:bg-secondary/10';
    $off = 'cursor-not-allowed border-border bg-surface text-text-muted/50';
    $previousIcon = '<svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg>';
    $nextIcon = '<svg viewBox="0 0 24 24" class="size-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
@endphp

@if ($paginator->hasPages())
    <nav aria-label="{{ $label ?? 'Pages' }}" class="max-w-full">
        <ul class="flex flex-wrap items-center gap-1.5">
            <li>
                @if ($paginator->onFirstPage())
                    <span class="{{ $button }} {{ $off }}" aria-disabled="true">{!! $previousIcon !!}<span class="hidden sm:inline">Previous</span><span class="sr-only sm:hidden">Previous page</span></span>
                @else
                    <a href="{{ $paginator->previousPageUrl() }}" rel="prev" class="{{ $button }} {{ $idle }}">{!! $previousIcon !!}<span class="hidden sm:inline">Previous</span><span class="sr-only sm:hidden">Previous page</span></a>
                @endif
            </li>

            {{-- Small screens: where you are, instead of the numbers. --}}
            <li class="px-1.5 text-sm text-text-muted tabular-nums sm:hidden" aria-current="page">
                Page {{ $paginator->currentPage() }}@isset($elements) of {{ $paginator->lastPage() }}@endisset
            </li>

            @isset($elements)
                @foreach ($elements as $element)
                    @if (is_string($element))
                        <li class="hidden px-1 text-sm text-text-muted sm:block" aria-hidden="true">…</li>
                    @else
                        @foreach ($element as $page => $url)
                            <li class="hidden sm:block">
                                @if ($page === $paginator->currentPage())
                                    <span aria-current="page" class="{{ $button }} border-primary bg-primary text-white">{{ $page }}</span>
                                @else
                                    <a href="{{ $url }}" aria-label="Page {{ $page }}" class="{{ $button }} {{ $idle }}">{{ $page }}</a>
                                @endif
                            </li>
                        @endforeach
                    @endif
                @endforeach
            @endisset

            <li>
                @if ($paginator->hasMorePages())
                    <a href="{{ $paginator->nextPageUrl() }}" rel="next" class="{{ $button }} {{ $idle }}"><span class="hidden sm:inline">Next</span><span class="sr-only sm:hidden">Next page</span>{!! $nextIcon !!}</a>
                @else
                    <span class="{{ $button }} {{ $off }}" aria-disabled="true"><span class="hidden sm:inline">Next</span><span class="sr-only sm:hidden">Next page</span>{!! $nextIcon !!}</span>
                @endif
            </li>
        </ul>
    </nav>
@endif
