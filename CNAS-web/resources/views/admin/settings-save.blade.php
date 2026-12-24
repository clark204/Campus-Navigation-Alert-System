{{-- Save and Undo of one settings form ($label). js/admin-settings.js keeps Save off until something is changed and shows
     Undo then; without it, Save always works. --}}
<div class="save">
    <button type="submit" class="btn btn-primary">{{ $label }}</button>
    <button type="reset" class="btn btn-soft" hidden data-undo>Undo</button>
</div>
