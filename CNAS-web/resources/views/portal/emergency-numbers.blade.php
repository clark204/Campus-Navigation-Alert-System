{{-- "Emergency numbers" on the portal Home and on Help & contact: the visible numbers the admin set
     ($emergencyContacts, /admin/settings), a tap to call. Include it only when there are some.
     $headingSize: 'text-lg' on Help & contact, where the headings are larger. --}}
<section class="places-below rounded-2xl border border-alarm/25 bg-surface" aria-labelledby="emergency-heading">
    <h2 id="emergency-heading" class="px-5 pt-5 font-semibold text-alarm sm:px-6 {{ $headingSize ?? '' }}">Emergency numbers</h2>
    <ul class="p-2 sm:p-3">
        @foreach ($emergencyContacts as $contact)
            <li>
                <a href="{{ $contact->telHref() }}" aria-label="Call {{ $contact->name }}, {{ $contact->phone }}"
                    class="help-row group flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition-colors hover:bg-alarm/5">
                    <span class="grid size-10 shrink-0 place-items-center rounded-full bg-alarm text-white">
                        <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
                        </svg>
                    </span>
                    <span class="min-w-0 flex-1">
                        <span class="block text-sm font-semibold break-words">{{ $contact->name }}</span>
                        @if ($contact->note)
                            <span class="block text-xs break-words text-text-muted">{{ $contact->note }}</span>
                        @endif
                    </span>
                    <span class="shrink-0 text-sm font-semibold text-alarm tabular-nums">{{ $contact->phone }}</span>
                </a>
            </li>
        @endforeach
    </ul>
</section>
