{{-- The administrator's contact details on Help & contact, as rows to press, with a copy button for the email and the
     number (js/help.js; hidden without it). $contact comes from the view composer, like partials/contact-details.
     $icon: portal/help-page. --}}
@php($rows = [
    ['email', 'Email', $contact['email'], 'mailto:'.$contact['email'], 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM3.5 6.5 12 13l8.5-6.5'],
    ['phone', 'Phone', $contact['phone'], \App\Services\ContactDetails::telHref($contact['phone']), 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2'],
])
@php($tile = 'grid size-10 shrink-0 place-items-center rounded-full bg-primary/8 text-primary')
<ul class="p-2 sm:p-3">
    @foreach ($rows as [$id, $name, $value, $href, $path])
        <li class="flex items-center">
            <a href="{{ $href }}" class="help-row flex min-h-14 min-w-0 flex-1 items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-bg-light">
                <span class="{{ $tile }}"><svg class="size-5" viewBox="0 0 24 24" {!! $icon !!}><path d="{{ $path }}" /></svg></span>
                <span class="min-w-0">
                    <span class="block text-xs text-text-muted">{{ $name }}</span>
                    <span id="contact-{{ $id }}" class="block text-sm font-semibold break-words text-primary">{{ $value }}</span>
                </span>
            </a>
            <span class="relative shrink-0">
                <button type="button" hidden data-help-copy="contact-{{ $id }}" aria-label="Copy the {{ strtolower($name) }}" class="help-copy grid size-11 place-items-center rounded-xl text-text-muted transition-colors hover:bg-bg-light hover:text-primary">
                    <svg class="size-5" viewBox="0 0 24 24" {!! $icon !!}>
                        <path d="M9 9h10v11H9zM15 9V5H5v11h4" />
                        <path d="m5 12.5 4.5 4.5L19 7.5" pathLength="1" />
                    </svg>
                </button>
                <span role="status" class="help-copied"></span>
            </span>
        </li>
    @endforeach
    <li>
        <a href="{{ $contact['facebook'] }}" target="_blank" rel="noopener noreferrer" class="help-row flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-bg-light">
            <span class="{{ $tile }}">
                <svg class="size-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M14 8.5V7c0-.8.2-1.3 1.4-1.3H17V2.6A21 21 0 0 0 14.6 2.5C12.2 2.5 10.6 4 10.6 6.6v1.9H8v3.4h2.6V21.5H14v-9.6h2.6l.4-3.4z" /></svg>
            </span>
            <span class="min-w-0">
                <span class="block text-xs text-text-muted">Facebook</span>
                <span class="block text-sm font-semibold text-primary">Tagoloan Community College<span class="sr-only"> (opens in a new tab)</span></span>
            </span>
        </a>
    </li>
    <li class="flex min-h-14 items-center gap-3 px-3 py-2">
        <span class="{{ $tile }}"><svg class="size-5" viewBox="0 0 24 24" {!! $icon !!}><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z" /></svg></span>
        <span class="min-w-0">
            <span class="block text-xs text-text-muted">Address</span>
            <address class="text-sm not-italic">{{ $contact['address'] }}</address>
        </span>
    </li>
</ul>
