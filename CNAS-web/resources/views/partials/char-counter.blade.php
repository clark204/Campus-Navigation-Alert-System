{{-- A live character counter for a name field ("12/60"), kept up to date by resources/js/char-counter.js. Put it beside
     the label. Needs $for (the input's id), $max and $value (what the field holds now). --}}
@php($length = mb_strlen((string) ($value ?? '')))
<span data-char-counter-for="{{ $for }}" data-max="{{ $max }}" aria-hidden="true"
    @class(['text-xs tabular-nums', 'text-text-muted' => $max - $length > 10, 'font-semibold text-alarm' => $max - $length <= 10])>{{ $length }}/{{ $max }}</span>
