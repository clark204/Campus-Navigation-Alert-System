{{-- In the <head> of the admin and portal layouts, before the page is painted: pages change with a short fade while the
     sidebar's pin glides to the new page (css/sidebar.css; browsers without it just change page), and a sidebar the
     person made small starts small (js/sidebar.js saves it). --}}
<style>
    @media (prefers-reduced-motion: no-preference) {
        @view-transition { navigation: auto; }
    }
</style>
<link rel="expect" href="#main-content" blocking="render">
<script>
    try { document.documentElement.toggleAttribute('data-sidebar-small', localStorage.getItem('sidebar') === 'small'); } catch {}
</script>
