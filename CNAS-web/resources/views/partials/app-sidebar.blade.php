{{-- Sidebar shared by the admin console and the portal: the pages are stops along a path, and a gold map pin stands at
     the page you are on (css/sidebar.css, js/sidebar.js). From lg it is beside the page and can be made small (icons only);
     below lg it is a drawer opened from the top bar menu button.
     Needs: $sidebarId, $navLabel, $homeRoute, $subtitle and $groups (heading or null => items with label, route, icon,
     and optionally `active`: route name patterns that also highlight the item, e.g. its edit pages; `badge`: a count
     shown after the label when above 0, read as "{badge} {badgeLabel}"; `live`: a URL whose JSON `count` refreshes it).
     The last group stands at the bottom, without its heading.
     Links without a route yet fall back to '#'. Icons are 24×24 stroke paths. --}}
<aside id="{{ $sidebarId }}" data-sidebar class="sidebar">
    <div data-sidebar-scroll class="sidebar-scroll">
        <div data-sidebar-sheet class="sidebar-sheet">
            <div class="flex h-16 shrink-0 items-center border-b border-white/10 pr-3 pl-4.5">
                <a href="{{ route($homeRoute) }}" class="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg">
                    {{-- The gold copy: the logo's own maroon doesn't show on this background. Centred over the stops' icons. --}}
                    <img src="{{ asset('logo/nav-logo-gold.svg') }}" alt="" class="size-10 shrink-0">
                    <span class="sidebar-brand flex flex-col leading-tight whitespace-nowrap">
                        <span class="font-bold tracking-wide text-secondary">TCC NAV</span>
                        <span class="text-xs text-white/70">{{ $subtitle }}</span>
                    </span>
                </a>
                <button type="button" data-sidebar-close aria-label="Close navigation"
                    class="flex size-11 shrink-0 items-center justify-center rounded-full text-white/80 transition hover:bg-white/10 hover:text-white lg:hidden">
                    <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
                        <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                </button>
            </div>

            <nav aria-label="{{ $navLabel }}" class="sidebar-nav">
                <span class="sidebar-pin" aria-hidden="true"></span>
                <div class="sidebar-stops">
                    @foreach ($groups as $heading => $items)
                        <div @class(['mt-5' => ! $loop->first, 'mt-auto pt-5' => $loop->last && ! $loop->first])>
                            @if ($heading && ! $loop->last)
                                <p class="sidebar-heading">{{ $heading }}</p>
                            @endif
                            <ul>
                                @foreach ($items as $item)
                                    <li class="sidebar-stop">
                                        <a href="{{ Route::has($item['route']) ? route($item['route']) : '#' }}"
                                            @if (request()->routeIs(...(array) ($item['active'] ?? $item['route']))) aria-current="page" @endif
                                            class="sidebar-link">
                                            <span class="sidebar-icon">
                                                <svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"
                                                    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                                    <path d="{{ $item['icon'] }}" />
                                                </svg>
                                            </span>
                                            <span class="sidebar-label">{{ $item['label'] }}</span>
                                            {{-- A badge with a 'live' URL is kept up to date while the page is open (admin-badges.js). --}}
                                            @if (($item['badge'] ?? 0) > 0 || isset($item['live']))
                                                <span @if (isset($item['live'])) data-live-badge="{{ $item['live'] }}" @endif @if (($item['badge'] ?? 0) <= 0) hidden @endif
                                                    class="sidebar-badge">
                                                    <span data-live-badge-count>{{ $item['badge'] ?? 0 }}</span><span class="sr-only"> {{ $item['badgeLabel'] ?? '' }}</span>
                                                </span>
                                            @endif
                                        </a>
                                    </li>
                                @endforeach
                            </ul>
                        </div>
                    @endforeach
                </div>
            </nav>
        </div>
    </div>
</aside>
