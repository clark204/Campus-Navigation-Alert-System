{{-- The buttons under the names of a place. Needs $list (back to the list), $next (the place after this one, or null) and
     $saveAndNext (where saving goes on to it). --}}
<div class="bldg-edit-foot">
    <button type="submit" class="btn btn-primary">Save</button>
    <a href="{{ $list }}" class="btn btn-soft">Cancel</a>
    @if ($next)
        {{-- formaction and not a name: data-submit-once turns the button off, and then its value is not sent. --}}
        <button type="submit" formaction="{{ $saveAndNext }}" class="btn btn-soft"><span>Save and edit next: {{ $next->name }}</span></button>
    @endif
</div>
