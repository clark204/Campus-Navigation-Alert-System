{{-- "QR code" and "Edit" of a row on Buildings and Rooms. The QR code is printable and starts directions there
     (docs/navigation.md "QR codes"). Needs $name, $qr and $edit (the links). --}}
<a href="{{ $qr }}" class="bldg-act">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2M14 18h2m2 0h2v2M18 16v2" /></svg>
    <span>QR<span> code</span></span><span class="sr-only"> for {{ $name }}</span>
</a>
<a href="{{ $edit }}" class="bldg-act">Edit<span class="sr-only"> {{ $name }}</span></a>
