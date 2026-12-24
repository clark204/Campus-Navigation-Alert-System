{{-- The alert's words, shared by the send form (partials/alert-send-form) and Edit alert: the title (max 60, live
     counter), "What to do now" (one sentence, max 100, required for an emergency: the bold line on the takeover, toasts
     and push), and what people find under "More details" (what is happening, longer instructions).
     resources/js/alert-wording.js runs the counters and puts the words on the phone (admin/alert-phone-preview).
     Inputs: $value (fn(field) => current value); $more: true to start with "More details" open. --}}
@use('App\Models\Alert')

<section aria-labelledby="words-heading" data-alert-wording class="alert-words">
    <h2 id="words-heading">What should people read?</h2>

    <div>
        <div class="alert-label">
            <label for="title">Title</label>
            <span data-count-for="title" aria-hidden="true"></span>
        </div>
        <input id="title" name="title" type="text" maxlength="{{ Alert::TITLE_MAX }}" required value="{{ $value('title') }}" class="login-input"
            aria-describedby="title-hint @error('title') title-error @enderror" @error('title') aria-invalid="true" @enderror>
        <p id="title-hint" class="sr-only">Up to {{ Alert::TITLE_MAX }} characters.</p>
        @error('title') <p id="title-error" class="alert-error">{{ $message }}</p> @enderror
    </div>

    <div>
        <div class="alert-label">
            <label for="what_to_do">What to do now <span data-what-to-do-optional>(optional for warnings and advisories)</span></label>
            <span data-count-for="what_to_do" aria-hidden="true"></span>
        </div>
        <input id="what_to_do" name="what_to_do" type="text" maxlength="{{ Alert::WHAT_TO_DO_MAX }}" value="{{ $value('what_to_do') }}" class="login-input"
            placeholder="Leave the building now. Go to the open field."
            aria-describedby="what-to-do-hint @error('what_to_do') what-to-do-error @enderror" @error('what_to_do') aria-invalid="true" @enderror>
        <p id="what-to-do-hint" class="alert-hint">One short sentence, in bold on everyone's screen.</p>
        @error('what_to_do') <p id="what-to-do-error" class="alert-error">{{ $message }}</p> @enderror
    </div>

    <details class="alert-more" data-wording-more @if (($more ?? false) || blank($value('message')) || $errors->hasAny(['message', 'instructions'])) open @endif>
        <summary>More details <span>What is happening and longer instructions</span></summary>
        <div>
            <label for="message" class="alert-label">What is happening</label>
            <textarea id="message" name="message" rows="2" maxlength="1000" required class="login-input"
                @error('message') aria-invalid="true" aria-describedby="message-error" @enderror>{{ $value('message') }}</textarea>
            @error('message') <p id="message-error" class="alert-error">{{ $message }}</p> @enderror
        </div>
        <div>
            <label for="instructions" class="alert-label"><span>More instructions <span>(optional)</span></span></label>
            <textarea id="instructions" name="instructions" rows="3" maxlength="2000" class="login-input"
                @error('instructions') aria-invalid="true" aria-describedby="instructions-error" @enderror>{{ $value('instructions') }}</textarea>
            @error('instructions') <p id="instructions-error" class="alert-error">{{ $message }}</p> @enderror
        </div>
    </details>
</section>
