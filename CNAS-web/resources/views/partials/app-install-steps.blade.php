{{-- The three steps to install the CNAS APK (the download prompt and the Settings cards). $small: smaller text. --}}
@php($small ??= false)
<ol @class(['grid gap-2', 'text-xs' => $small, 'text-sm' => ! $small])>
    @foreach ([
        'Open the downloaded file from your notifications or the Downloads folder.',
        'If your phone asks, allow "Install unknown apps" for your browser, then tap Install.',
        'Open TCC NAV and sign in with your web account.',
    ] as $step)
        <li class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-2.5">
            <span @class([
                'grid shrink-0 place-items-center rounded-full bg-primary font-semibold text-white tabular-nums',
                'size-5 text-[11px]' => $small,
                'size-6 text-xs' => ! $small,
            ]) aria-hidden="true">{{ $loop->iteration }}</span>
            <span class="pt-0.5 text-text-primary">{{ $step }}</span>
        </li>
    @endforeach
</ol>
