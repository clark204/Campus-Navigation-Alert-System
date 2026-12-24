{{-- The title of a portal page and the line under it, the same on every page. Needs $title. $lead: the line, or none
     (plain text; an HtmlString when part of it is bold). --}}
<div class="min-w-0">
    <h1 class="text-2xl font-semibold tracking-tight text-primary sm:text-3xl">{{ $title }}</h1>
    @if ($lead ?? null)
        <p class="mt-1 text-sm text-pretty text-text-muted tabular-nums">{{ $lead }}</p>
    @endif
</div>
