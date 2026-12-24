{{-- Edit the wording of the active alert, with the phone beside it as on the send form. Everyone sees it on the next poll;
     only a change of level sends a new notification. Look: resources/css/alert-write.css. --}}
@extends('layout.admin-layout')
@use('App\Enums\AlertSeverity')

@php
    $breadcrumbs = [['label' => 'Edit alert']];
    // An alert sent before "What to do now" existed starts with the line people already see (its fallback).
    $value = fn (string $field) => old($field, $field === 'what_to_do' ? $alert->whatToDo() : $alert->{$field});
    $severity = AlertSeverity::tryFrom((string) old('severity', $alert->severity->value));
@endphp

@section('title', 'Edit alert')
@section('heading', 'Emergency alerts')

@section('content.admin')
    <form method="POST" action="{{ route('admin.alerts.update', $alert) }}" novalidate data-submit-once class="alert-write">
        @csrf
        @method('PUT')

        @include('portal.page-title', ['title' => 'Edit alert', 'lead' => "{$alert->type->label()} at {$alert->locationLabel()}. Everyone sees the new wording within 15 seconds."])

        <div class="alert-write-layout">
            <div class="alert-sheet">
                @include('admin.alert-wording-fields', ['value' => $value, 'more' => true])
                @include('admin.severity-cards', ['selected' => $severity, 'hint' => 'Changing the level sends everyone a new notification.'])
            </div>

            <div class="alert-out">
                <div class="alert-out-phone">
                    @include('admin.alert-phone-preview', [
                        'type' => $alert->type, 'severity' => $severity ?? $alert->severity, 'drill' => $alert->is_drill, 'location' => $alert->locationLabel(),
                        'title' => $value('title'), 'whatToDo' => $value('what_to_do'), 'caption' => 'What everyone will see',
                    ])
                </div>
                <div class="flex flex-wrap gap-3 p-5">
                    <button type="submit" class="btn btn-primary flex-1">Save changes</button>
                    <a href="{{ route('admin.alerts.index') }}" class="btn btn-soft">Cancel</a>
                </div>
            </div>
        </div>
    </form>
@endsection
