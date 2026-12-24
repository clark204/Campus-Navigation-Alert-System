{{-- Beside the list of Concerns while no conversation is open: the letter box. Its flag is up while someone waits
     ($waiting people, $oldest wrote first) and goes down when everyone has an answer. --}}
@php
    $wrote = $oldest?->created_at->timezone('Asia/Manila');
    $campusToday = now()->timezone('Asia/Manila');
    $since = match (true) {
        ! $wrote => null,
        $wrote->isSameDay($campusToday) => 'today',
        $wrote->isSameDay($campusToday->copy()->subDay()) => 'yesterday',
        default => 'on '.$wrote->format($wrote->isSameYear($campusToday) ? 'F j' : 'F j, Y'),
    };
@endphp
<div id="concern-idle" class="idle" data-live-region @if ($oldest) data-mail @endif>
    <svg class="box" viewBox="0 0 170 150" aria-hidden="true">
        <ellipse cx="86" cy="143" rx="58" ry="5" fill="#DCE8CF"/>
        <rect x="80" y="88" width="12" height="55" rx="1.5" fill="#8A6A4F"/>
        <path d="M34 94V56a22 22 0 0 1 22-22h62a22 22 0 0 1 22 22v38z" fill="#581825"/>
        <path d="M56 34h62a22 22 0 0 1 22 22v4H78v-4a22 22 0 0 0-22-22z" fill="#6E2231"/>
        <path class="box-dark" d="M34 94V56a22 22 0 0 1 44 0v38z" fill="#26080E"/>
        <g class="box-mail"><path d="M22 60h34v24H22z" fill="#fff" stroke="#C59B27" stroke-width="1.5"/><path d="m22 60 17 13 17-13" fill="none" stroke="#C59B27" stroke-width="1.5"/><path d="M34 70h34v22H34z" fill="#FDF5E0" stroke="#C59B27" stroke-width="1.5"/><path d="m34 70 17 12 17-12" fill="none" stroke="#C59B27" stroke-width="1.5"/></g>
        <g class="box-door"><path d="M34 94V56a22 22 0 0 1 44 0v38z" fill="#7A2A3A"/><circle cx="56" cy="62" r="3" fill="#F0B429"/></g>
        <g class="box-flag"><path d="M108 66V24h22v14h-17v28z" fill="#F0B429"/><circle cx="110.5" cy="66" r="4.5" fill="#C59B27"/></g>
    </svg>
    @if ($oldest)
        <h2>{{ $waiting === 1 ? '1 person waits for you' : "{$waiting} people wait for you" }}</h2>
        <p>{{ $oldest->user?->full_name ?? 'A visitor' }} wrote first, {{ $since }}.</p>
        <a href="{{ route('admin.concerns.show', $oldest) }}" class="btn btn-primary" data-desk-link>Open the oldest</a>
    @else
        <h2>Everyone has an answer</h2>
        <p>New messages show up here by themselves.</p>
    @endif
</div>
