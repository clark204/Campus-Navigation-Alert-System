<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/**
 * Pages that update on their own (docs/portal.md "Live updates"; resources/js/live-poll.js and live-page.js). Every
 * signed-in page polls once every 15 s: a live page asks its own URL again with the X-Live-Poll header, any other page
 * asks the bell (NotificationController@live). The server first works out the page's version: one SQL query of counts
 * and latest times over what the page shows, plus the user's bell. If the browser already has that version
 * (If-None-Match) the answer is an empty 304, and nothing is rendered. Otherwise the page renders as normal and the
 * browser swaps in only its [data-live-region] parts.
 *
 * Poll requests don't keep the session alive (StartSessionUnlessPolling), don't count as "Active now" (TrackLastSeen)
 * and have their own rate limit (ThrottleLivePolls).
 *
 * Scoped: one per request.
 */
class LiveUpdates
{
    public const HEADER = 'X-Live-Poll';

    /** Poll requests one signed-in user (or IP, signed out) may send a minute, across all their tabs. */
    public const POLLS_PER_MINUTE = 60;

    private ?string $pageVersion = null;

    public static function isPoll(Request $request): bool
    {
        return $request->headers->get(self::HEADER) === '1';
    }

    /**
     * A live page's controller calls this with what the page shows (see aggregate()), after any changes opening the
     * page makes (marking notifications read), so those don't count as news. Answers 304 when the poll already has
     * this version; null means render the page.
     *
     * @param  list<array{0: Builder, 1: string}>  $sources
     */
    public function watch(Request $request, array $sources): ?Response
    {
        $this->pageVersion = $this->versionOf([...$sources, ...$this->bellSources($request->user())]);

        return $this->notModified($request, $this->pageVersion);
    }

    /** Whether this page is live (its controller called watch). */
    public function watching(): bool
    {
        return $this->pageVersion !== null;
    }

    /**
     * The version the page was rendered with: the page's when it is live, otherwise only the bell's.
     */
    public function version(User $user): string
    {
        return $this->pageVersion ?? $this->versionOf($this->bellSources($user));
    }

    /**
     * For the bell endpoint: 304 when the bell hasn't changed.
     */
    public function bell(Request $request): ?Response
    {
        return $this->notModified($request, $this->version($request->user()));
    }

    /**
     * One number of a version: `$expression` (count(*), max(updated_at), …) over `$query`, run as a subquery.
     *
     * @param  EloquentBuilder<*>|Relation<*, *, *>|Builder  $query
     * @return array{0: Builder, 1: string}
     */
    public static function aggregate(EloquentBuilder|Relation|Builder $query, string $expression): array
    {
        // toBase() can hand back the builder's own query object, so it is cloned before reorder() changes it.
        $base = clone ($query instanceof Builder ? $query : $query->toBase());

        return [$base->reorder(), $expression];
    }

    /**
     * Count and latest change of a table (or a filtered part of it): new rows change the count, edits the time.
     *
     * @param  EloquentBuilder<*>|Relation<*, *, *>|Builder  $query
     * @return list<array{0: Builder, 1: string}>
     */
    public static function table(EloquentBuilder|Relation|Builder $query, string $changedColumn = 'updated_at'): array
    {
        return [self::aggregate($query, 'count(*)'), self::aggregate($query, "max({$changedColumn})")];
    }

    /**
     * The bell: a new notification changes the count and the newest time, reading one changes the latest read_at,
     * and the 90-day clean-up changes the count.
     *
     * @return list<array{0: Builder, 1: string}>
     */
    private function bellSources(?User $user): array
    {
        if ($user === null) {
            return [];
        }

        return [
            ...self::table($user->notifications(), 'created_at'),
            self::aggregate($user->notifications(), 'max(read_at)'),
        ];
    }

    /**
     * All the numbers in one query (scalar subqueries), hashed.
     *
     * @param  list<array{0: Builder, 1: string}>  $sources
     */
    private function versionOf(array $sources): string
    {
        if ($sources === []) {
            return 'none';
        }

        $select = DB::query();
        foreach (array_values($sources) as $index => [$query, $expression]) {
            $select->selectSub((clone $query)->selectRaw($expression), "v{$index}");
        }

        return substr(sha1((string) json_encode(array_values((array) $select->first()))), 0, 20);
    }

    private function notModified(Request $request, string $version): ?Response
    {
        if (! self::isPoll($request) || ! in_array("\"{$version}\"", $request->getETags(), true)) {
            return null;
        }

        return response('', 304)->setEtag($version)->header('Cache-Control', 'no-store, private');
    }
}
