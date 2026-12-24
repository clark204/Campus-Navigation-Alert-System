{{-- Settings → Emergency contacts (EmergencyContactController): the contacts in the order people see them, and beside them
     how the list looks on a phone. Moving, showing and hiding are small forms (data-in-place) that js/admin-settings.js
     sends without a reload; editing, adding and deleting reload the page. --}}
@use('App\Http\Requests\Admin\SaveEmergencyContactRequest')
<div>
    <header>
        <h2>Emergency contacts</h2>
        <p>One tap calls them. A contact needs a number before people can see it.</p>
        @include('admin.settings-message', ['section' => 'emergency', 'class' => 'mt-4', 'error' => $errors->emergencyContacts->first()])
    </header>

    @if ($emergencyContacts->isEmpty())
        <p class="note mb-4">No emergency contacts yet. Add the first one, like the campus guard.</p>
    @else
        <ol class="calls" data-calls>
            @foreach ($emergencyContacts as $each)
                @php
                    $bag = SaveEmergencyContactRequest::errorBagFor($each);
                    $shown = $each->isShown();
                    $moves = ['up' => ['m6 15 6-6 6 6', $loop->first], 'down' => ['m6 9 6 6 6-6', $loop->last]];
                @endphp
                <li data-call="{{ $each->id }}">
                    <div class="call">
                        <span class="call-move">
                            @foreach ($moves as $direction => [$arrow, $atTheEnd])
                                <form method="POST" action="{{ route('admin.settings.emergency-contacts.move', $each) }}" data-in-place>
                                    @csrf
                                    @method('PATCH')
                                    <input type="hidden" name="direction" value="{{ $direction }}">
                                    <button type="submit" data-again="{{ $direction }}" aria-label="Move {{ $each->name }} {{ $direction }}" @disabled($atTheEnd)><svg viewBox="0 0 24 24" aria-hidden="true"><path d="{{ $arrow }}"/></svg></button>
                                </form>
                            @endforeach
                        </span>
                        <span class="call-who">
                            <b>{{ $each->name }}</b>
                            <small>{{ implode(', ', array_filter([$each->phone ?: 'No number yet', $each->note])) }}</small>
                        </span>
                        <form method="POST" action="{{ route('admin.settings.emergency-contacts.visibility', $each) }}" data-in-place>
                            @csrf
                            @method('PATCH')
                            <input type="hidden" name="is_visible" value="{{ $shown ? 0 : 1 }}">
                            <button type="submit" role="switch" class="flip" data-again="show" aria-checked="{{ $shown ? 'true' : 'false' }}"
                                aria-label="Show {{ $each->name }} to people" @disabled(blank($each->phone))></button>
                        </form>
                    </div>

                    <details @if ($errors->getBag($bag)->any()) open @endif>
                        <summary class="bldg-act">Edit<span class="sr-only"> {{ $each->name }}</span></summary>
                        <form method="POST" action="{{ route('admin.settings.emergency-contacts.update', $each) }}" novalidate data-submit-once class="call-edit">
                            @csrf
                            @method('PUT')
                            <input type="hidden" name="is_visible" value="{{ $shown ? 1 : 0 }}" data-call-shown>
                            @include('admin.emergency-contact-fields', ['bag' => $bag, 'fieldId' => "emergency-{$each->id}", 'saved' => $each])
                            <div class="save f-wide">
                                <button type="submit" class="btn btn-primary">Save contact</button>
                                <button type="reset" class="btn btn-soft" data-call-cancel>Cancel</button>
                                <button type="submit" form="delete-contact-{{ $each->id }}" class="call-delete">Delete<span class="sr-only"> {{ $each->name }}</span></button>
                            </div>
                        </form>
                        <form id="delete-contact-{{ $each->id }}" method="POST" action="{{ route('admin.settings.emergency-contacts.destroy', $each) }}"
                            data-confirm="Delete {{ $each->name }}? Students will no longer see this number.">
                            @csrf
                            @method('DELETE')
                        </form>
                    </details>
                </li>
            @endforeach
        </ol>
    @endif

    @php($newBag = SaveEmergencyContactRequest::errorBagFor(null))
    <details class="call-add" @if ($errors->getBag($newBag)->any()) open @endif>
        <summary class="btn btn-soft">Add a contact</summary>
        <form method="POST" action="{{ route('admin.settings.emergency-contacts.store') }}" novalidate data-submit-once class="call-edit">
            @csrf
            @include('admin.emergency-contact-fields', ['bag' => $newBag, 'fieldId' => 'emergency-new', 'saved' => null])
            <label class="set f-wide">
                <span><b>Show to people</b><small>It needs a number for that.</small></span>
                <input type="hidden" name="is_visible" value="0">
                <input type="checkbox" role="switch" name="is_visible" value="1" class="flip" @checked($errors->getBag($newBag)->any() ? old('is_visible') === '1' : true)>
            </label>
            <div class="save f-wide">
                <button type="submit" class="btn btn-primary">Add contact</button>
                <button type="reset" class="btn btn-soft" data-call-cancel>Cancel</button>
            </div>
        </form>
    </details>
</div>

<aside class="seen" aria-labelledby="seen-emergency">
    <h3 id="seen-emergency">What people see</h3>
    <div class="phone">
        <div class="phone-in">
            <b>Emergency numbers</b>
            <ul data-dials>
                @forelse ($emergencyContacts->filter->isShown() as $each)
                    <li class="dial" data-call="{{ $each->id }}">
                        <i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg></i>
                        <span><b>{{ $each->name }}</b>@if ($each->note)<small>{{ $each->note }}</small>@endif</span>
                        <strong>{{ $each->phone }}</strong>
                    </li>
                @empty
                    <li class="dial-none">Nothing: no contact is shown.</li>
                @endforelse
            </ul>
        </div>
    </div>
    <p>On Home and on Help &amp; contact, in this order.</p>
</aside>
