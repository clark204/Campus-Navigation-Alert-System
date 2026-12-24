<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\ReplyConcernRequest;
use App\Models\Concern;
use App\Models\ConcernReply;
use App\Services\ConcernInbox;
use App\Services\LiveUpdates;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\View\View;

/**
 * Admin > Concerns (docs/portal.md): one sheet with the list (folders Open and Resolved via ?status=resolved) and,
 * beside it, the conversation that is open (show) with the reply box. The admin replies there (the reply is emailed to
 * the sender and, if they have an account, shows in their portal) and marks each one resolved. The rules are in
 * ConcernInbox, shared with the mobile app.
 */
class ConcernController extends Controller
{
    public function __construct(private ConcernInbox $inbox, private LiveUpdates $live) {}

    /**
     * The list, and how many wait for an answer.
     */
    public function index(Request $request): View|Response
    {
        return $this->sheet($request, $request->query('status') === 'resolved');
    }

    /**
     * The open count for the sidebar badge (resources/js/admin-badges.js polls it every 30 s).
     */
    public function count(): JsonResponse
    {
        return response()->json(['count' => $this->inbox->openCount()])->header('Cache-Control', 'no-store');
    }

    /**
     * The conversation, beside the page of its folder that it is on.
     */
    public function show(Request $request, Concern $concern): View|Response
    {
        $this->inbox->markOpened($request->user(), $concern);

        return $this->sheet($request, $concern->isResolved(), $concern);
    }

    /**
     * Live (LiveUpdates): new concerns, replies and status changes from anyone, and this admin's unread (the bell). The
     * reply box is not part of it, so a reply being written is kept.
     */
    private function sheet(Request $request, bool $showResolved, ?Concern $concern = null): View|Response
    {
        $unchanged = $this->live->watch($request, [...LiveUpdates::table(Concern::query()), ...LiveUpdates::table(ConcernReply::query(), 'id')]);
        if ($unchanged) {
            return $unchanged;
        }
        $folder = $showResolved ? ['status' => 'resolved'] : [];

        return view('admin.concerns-page', [
            'concerns' => $this->inbox->folder($showResolved)
                ->paginate(ConcernInbox::PER_PAGE, page: $concern ? $this->inbox->pageOf($concern) : null)
                ->withPath(route('admin.concerns.index'))
                ->appends($folder),
            'concern' => $concern?->load(['user', 'replies.author']),
            'showResolved' => $showResolved,
            'openCount' => Concern::open()->count(),
            'resolvedCount' => Concern::resolved()->count(),
            'waiting' => Concern::open()->distinct()->count('email'),
            'oldest' => Concern::open()->with('user')->oldest()->oldest('id')->first(),
            'unreadIds' => $this->inbox->unreadIds($request->user()),
        ]);
    }

    /**
     * Reply ("Mark as resolved" is ticked by default). Errors use the bag reply{id} (ReplyConcernRequest).
     */
    public function reply(ReplyConcernRequest $request, Concern $concern): RedirectResponse
    {
        $status = $this->inbox->reply($concern, $request->user(), $request->validated('message'), $request->boolean('resolve'));

        return to_route('admin.concerns.show', $concern)->with('status', $status)->with('replied', true);
    }

    public function resolve(Concern $concern): RedirectResponse
    {
        return back()->with('status', $this->inbox->resolve($concern));
    }

    public function reopen(Concern $concern): RedirectResponse
    {
        return back()->with('status', $this->inbox->reopen($concern));
    }
}
