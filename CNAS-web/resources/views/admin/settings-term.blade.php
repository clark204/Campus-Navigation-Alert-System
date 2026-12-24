{{-- Settings → Academic term (AcademicTermController): students can only register with a COR for the current term. --}}
@php($termErrors = $errors->getBag('academicTerm'))
<div>
    <header>
        <h2>Academic term</h2>
        <p>Change it at the start of each semester.</p>
        @include('admin.settings-message', ['section' => 'term', 'class' => 'mt-4'])
    </header>

    @unless ($currentTerm)
        <div class="fix mb-4">
            <h3>Registration is closed</h3>
            <p>No term is current, so no COR is accepted. {{ $terms->isEmpty() ? 'Add the term first.' : 'Make one of these current.' }}</p>
        </div>
    @endunless

    <ol class="terms">
        @foreach ($terms as $term)
            <li @if ($term->is_current) data-now @endif>
                <span>
                    <b>{{ $term->label() }}</b>
                    @if ($term->is_current)
                        <small>Current term{{ $term->set_current_at ? ', set '.$term->set_current_at->diffForHumans() : '' }}</small>
                    @endif
                </span>
                @unless ($term->is_current)
                    <form method="POST" action="{{ route('admin.academic-terms.current', $term) }}"
                        data-confirm="Set {{ $term->label() }} as current? Students can then only register with a COR for this term.">
                        @csrf
                        <button type="submit" class="bldg-act">Make it current<span class="sr-only">: {{ $term->label() }}</span></button>
                    </form>
                @endunless
            </li>
        @endforeach
    </ol>

    <form method="POST" action="{{ route('admin.academic-terms.store') }}" novalidate data-submit-once class="term-add">
        @csrf
        <h3>Add a term</h3>
        <div class="f">
            <label for="academic_year">Academic year</label>
            <input id="academic_year" name="academic_year" type="text" inputmode="numeric" maxlength="9" required autocomplete="off" class="login-input"
                value="{{ $termErrors->any() ? old('academic_year') : '' }}" placeholder="2026-2027"
                @if ($termErrors->has('academic_year')) aria-invalid="true" aria-describedby="academic_year-error" @endif>
            @if ($termErrors->has('academic_year')) <p id="academic_year-error" class="f-wrong">{{ $termErrors->first('academic_year') }}</p> @endif
        </div>
        <div class="f">
            <label for="semester">Semester</label>
            <select id="semester" name="semester" required class="login-input" @if ($termErrors->has('semester')) aria-invalid="true" aria-describedby="semester-error" @endif>
                <option value="" disabled @selected(! ($termErrors->any() && old('semester')))>Choose one</option>
                @foreach ($semesters as $semester)
                    <option value="{{ $semester->value }}" @selected($termErrors->any() && old('semester') === $semester->value)>{{ $semester->label() }}</option>
                @endforeach
            </select>
            @if ($termErrors->has('semester')) <p id="semester-error" class="f-wrong">{{ $termErrors->first('semester') }}</p> @endif
        </div>
        <button type="submit" class="btn btn-soft">Add term</button>
    </form>
</div>

<aside class="seen" aria-labelledby="seen-term">
    <h3 id="seen-term">What students need</h3>
    <div class="cor">
        <b>Certificate of Registration</b>
        <span>{{ $currentTerm?->label() ?? 'No term yet' }}</span>
        <i></i><i></i><i></i>
    </div>
    <p>{{ $currentTerm ? 'Only a COR for this term can make an account.' : 'Nobody can make an account until a term is current.' }}</p>
</aside>
