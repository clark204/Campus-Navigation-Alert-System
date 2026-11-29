{{-- Laravel's own "pagination::simple-tailwind" view, overridden: any list that asks for it by name gets the site's pages bar
     (pagination/pages), whose classes Tailwind finds in resources/. Laravel's file is in vendor/, which the build
     never scans (the GitHub Action has no vendor/), so its buttons came out unstyled on the live site. --}}
@include('pagination.pages')
