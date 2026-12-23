{{-- Student "My schedule" → Import from COR: the PDF goes on a sheet that is read under a light while the server reads it,
     beside the student's week with the classes the new COR replaces and the ones that stay (js/cor-import.js,
     css/cor-import.css). Without JavaScript it is a plain file field. Needs $term (the current AcademicTerm or null),
     $classes (this term's) and $timetable (ClassSchedules::timetable). --}}
@extends('layout.portal-layout')
@use('App\Enums\ScheduleSource')
@use('App\Enums\Weekday')
@use('App\Services\ClassSchedules')
@use('App\Services\RegistrationService')
@use('Illuminate\Support\HtmlString')

@php
    $breadcrumbs = [['label' => 'Import from COR']];
    [$fromCor, $byHand] = $classes->partition(fn ($class) => $class->source === ScheduleSource::Cor);
    [$firstHour, $lastHour] = $timetable['hours'];
    $days = array_filter(Weekday::cases(), fn ($day) => $day !== Weekday::Sun || $classes->contains('day', Weekday::Sun));
@endphp

@section('title', 'Import from COR')
@section('heading', 'My schedule')

@section('content.portal')
    <div class="cor-import flex flex-col gap-6" data-cor-import>
        @include('portal.page-title', [
            'title' => 'Import from COR',
            'lead' => $term ? new HtmlString('Your classes are read from your own COR for <strong class="font-semibold text-text-primary">'.e($term->label()).'</strong>.') : null,
        ])

        @if ($term === null)
            <div role="status" class="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
                <p>{{ ClassSchedules::NO_TERM_MESSAGE }}</p>
                <a href="{{ route('student.schedule.index') }}" class="mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Back to My schedule</a>
            </div>
        @else
            <div class="cor-import-layout">
                <form method="POST" action="{{ route('student.schedule.import.store') }}" enctype="multipart/form-data"
                    class="min-w-0" data-submit-once novalidate>
                    @csrf

                    {{-- The file field lies over the whole tray, so a tap, the keyboard and a dropped file all go to it. --}}
                    <div class="cor-tray">
                        <label for="cor" class="cor-label">COR (PDF, up to 5 MB)</label>
                        <input id="cor" name="cor" type="file" accept="application/pdf,.pdf" required data-words="{{ RegistrationService::FILE_MESSAGE }}"
                            aria-describedby="cor-error cor-notes" @error('cor') aria-invalid="true" @enderror>
                        <div class="cor-sheet" aria-hidden="true">
                            <div class="cor-sheet-head"><b>COR</b><i></i><i></i></div>
                            <div class="cor-sheet-rows">
                                @for ($row = 0; $row < 6; $row++)
                                    <i></i><i></i><i></i>
                                @endfor
                            </div>
                            <span class="cor-light"></span>
                        </div>
                        <div class="cor-words" aria-hidden="true">
                            <p class="cor-empty">Put your COR here</p>
                            <p class="cor-file"><span data-cor-name></span></p>
                            <p class="cor-size" data-cor-size>The PDF you downloaded, up to 5 MB</p>
                            <span class="cor-choose"><span class="cor-empty">Choose the PDF</span><span class="cor-again">Choose another</span></span>
                        </div>
                    </div>

                    {{-- On one line, so it is really empty without an error (:empty). --}}
                    <div id="cor-error" role="alert" class="cor-error" data-cor-error>@error('cor')<p class="font-semibold">{{ $message }}</p>@if ($message === RegistrationService::INVALID_COR_MESSAGE)<p>It has to be the PDF you downloaded, not a photo, a scan or an edited copy.</p>@endif @enderror</div>

                    <div class="mt-5 flex flex-wrap items-center gap-3">
                        <button type="submit" data-loading-text="Reading your COR…"
                            class="btn btn-primary max-sm:flex-1">
                            <span data-submit-spinner hidden class="size-4 animate-spin rounded-full border-2 border-white/35 border-t-white motion-reduce:animate-none" aria-hidden="true"></span>
                            <span data-submit-label>Import my classes</span>
                        </button>
                        <a href="{{ route('student.schedule.index') }}" class="inline-flex min-h-12 items-center px-3 text-sm font-semibold text-text-muted underline-offset-4 hover:text-primary hover:underline">Cancel</a>
                    </div>
                    <p id="cor-notes" class="mt-4 max-w-prose text-sm text-text-muted">The file is deleted as soon as it has been read. Only your classes are saved.</p>
                </form>

                <section class="cor-week" aria-labelledby="cor-week-heading">
                    <h2 id="cor-week-heading" class="text-lg font-semibold">{{ $classes->isEmpty() ? 'Your week is empty' : 'Your week now' }}</h2>
                    <div class="cor-week-days" aria-hidden="true" style="--hours: {{ $lastHour - $firstHour }}">
                        @foreach ($days as $day)
                            <div>
                                <p>{{ substr($day->label(), 0, 3) }}</p>
                                <div>
                                    @foreach ($classes->where('day', $day) as $class)
                                        <span class="{{ $class->source === ScheduleSource::Cor ? 'cor-old' : 'cor-kept' }}"
                                            style="--start: {{ round($class->startMinute() / 60 - $firstHour, 4) }}; --end: {{ round($class->endMinute() / 60 - $firstHour, 4) }}; --lane: {{ $timetable['slots'][$class->id]['lane'] }}; --lanes: {{ $timetable['slots'][$class->id]['lanes'] }}">{{ $class->subject }}</span>
                                    @endforeach
                                </div>
                            </div>
                        @endforeach
                    </div>
                    <ul class="cor-key">
                        @if ($fromCor->isNotEmpty())
                            <li><i class="cor-old"></i><p><strong>{{ $fromCor->count() }} from your last COR.</strong> The new COR replaces {{ $fromCor->count() === 1 ? 'it' : 'them' }}.</p></li>
                        @endif
                        @if ($byHand->isNotEmpty())
                            <li><i class="cor-kept"></i><p><strong>{{ $byHand->count() }} added or changed by you.</strong> Classes you changed by hand are kept.</p></li>
                        @endif
                        @if ($classes->isEmpty())
                            <li><p>The import fills it with your subjects, times and rooms. You can import again any time. Classes you changed by hand are kept.</p></li>
                        @endif
                    </ul>
                    <p class="mt-4 border-t border-border pt-4 text-sm text-text-muted">
                        No COR with you? <a href="{{ route('student.schedule.create') }}" class="font-semibold text-primary underline decoration-secondary/60 underline-offset-4 hover:decoration-primary">Add a class by hand</a>
                    </p>
                </section>
            </div>
        @endif
    </div>
@endsection
