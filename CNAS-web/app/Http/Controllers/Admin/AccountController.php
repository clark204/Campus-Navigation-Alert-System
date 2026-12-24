<?php

namespace App\Http\Controllers\Admin;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Requests\Admin\DeleteAccountRequest;
use App\Http\Requests\Admin\SetTemporaryPasswordRequest;
use App\Http\Requests\Admin\StoreAccountRequest;
use App\Http\Requests\Admin\SwitchRoleRequest;
use App\Http\Requests\Admin\UpdateAccountRequest;
use App\Models\Alert;
use App\Models\Program;
use App\Models\User;
use App\Services\AccountAdministration;
use App\Services\LiveUpdates;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use Illuminate\Support\Collection;
use Illuminate\View\View;

/**
 * Admin > Accounts (docs/accounts.md): everyone's account, with search and role filters; create faculty, staff and
 * student accounts; trust faculty and staff to send emergency alerts; delete an account after typing its email. The
 * rules are in AccountAdministration, shared with the mobile app (Api\Admin\AccountController).
 */
class AccountController extends Controller
{
    public const PER_PAGE = 10;

    /** Header the live search (resources/js/accounts.js) sends to get only the results part of the page. */
    public const RESULTS_HEADER = 'X-Accounts-Results';

    /** People listed beside the list while no account is open, of each kind. */
    private const NOW_SHOWN = 8;

    public function __construct(private AccountAdministration $accounts, private LiveUpdates $live) {}

    /**
     * The list, who is online now and who can send alerts.
     */
    public function index(Request $request): View|Response
    {
        return $this->sheet($request);
    }

    /**
     * One account, beside the list (with the same filters, or the page the account is on).
     */
    public function show(Request $request, User $user): View|Response
    {
        return $this->sheet($request, $user);
    }

    /**
     * Live (LiveUpdates): new sign-ups, changes to accounts and the online count, for the filters and page shown. The
     * open account itself is not part of it, so what is being typed there is kept.
     */
    private function sheet(Request $request, ?User $account = null): View|Response
    {
        $role = UserRole::tryFrom((string) $request->query('role'));
        $trustedOnly = $request->boolean('trusted');
        $search = trim((string) $request->query('q'));

        // Before the list query, so an unchanged poll costs one small query. The live search (RESULTS_HEADER) isn't live.
        if (! $request->hasHeader(self::RESULTS_HEADER)) {
            $unchanged = $this->live->watch($request, [...LiveUpdates::table(User::query()), LiveUpdates::aggregate(User::query()->online(), 'count(*)')]);
            if ($unchanged) {
                return $unchanged;
            }
        }

        $filters = array_filter(['role' => $role?->value, 'trusted' => $trustedOnly ? 1 : null, 'q' => $search]);
        $accounts = self::listQuery($role, $trustedOnly, $search)
            ->paginate(self::PER_PAGE, page: $account && ! $filters ? self::pageOf($account) : null)
            ->withPath(route('admin.accounts.index'))
            ->appends($filters);

        // The live search swaps in only the list, its summary and the pages (no layout).
        $results = ['accounts' => $accounts, 'account' => $account, 'filters' => $filters, 'role' => $role, 'trustedOnly' => $trustedOnly, 'search' => $search];
        if ($request->hasHeader(self::RESULTS_HEADER)) {
            return view('admin.accounts-results', $results);
        }

        $byRole = fn (Builder $query): Collection => $query->toBase()->selectRaw('role, count(*) as total')->groupBy('role')->pluck('total', 'role');

        return view('admin.accounts-page', [
            ...$results,
            'countsByRole' => $byRole(User::query()),
            'onlineByRole' => $byRole(User::query()->online()),
            'trustedCount' => self::trusted(User::query())->count(),
            ...($account ? $this->details($request->user(), $account) : [
                'onlineNow' => User::query()->with('program')->online()->latest('last_seen_at')->latest('id')->limit(self::NOW_SHOWN)->get(),
                'trustedPeople' => self::trusted(User::query())->with('program')->orderBy('first_name')->orderBy('id')->limit(self::NOW_SHOWN)->get(),
            ]),
        ]);
    }

    /**
     * What the open account shows besides its own columns.
     *
     * @return array{signInCount: int, alertsSent: int, deletes: array<string, int>, canDelete: bool}
     */
    private function details(User $admin, User $account): array
    {
        $account->loadMissing(['program.college', 'latestLoginActivity']);

        return [
            'signInCount' => $account->loginActivities()->count(),
            'alertsSent' => Alert::query()->where('created_by', $account->id)->count(),
            'deletes' => $this->accounts->deletionPreview($account),
            'canDelete' => $this->accounts->canDelete($admin, $account),
        ];
    }

    /**
     * The page of the whole list (listQuery without filters) an account is on.
     */
    private static function pageOf(User $account): int
    {
        $sameTime = fn (Builder $query) => $query->where('created_at', $account->created_at)->where('id', '>', $account->id);
        $before = User::query()
            ->when(
                $account->created_at,
                fn (Builder $query) => $query->where(fn (Builder $newer) => $newer->where('created_at', '>', $account->created_at)->orWhere($sameTime)),
                fn (Builder $query) => $query->where(fn (Builder $dated) => $dated->whereNotNull('created_at')->orWhere($sameTime)),
            )
            ->count();

        return intdiv($before, self::PER_PAGE) + 1;
    }

    /**
     * The account list with its filters (also the mobile app's): newest first, an account inserted without timestamps
     * last. Search runs on the server (User::scopeSearch), so people's details never go to the browser in bulk.
     *
     * @return Builder<User>
     */
    public static function listQuery(?UserRole $role, bool $trustedOnly, string $search): Builder
    {
        return User::query()
            ->with(['program.college'])
            ->when($role, fn (Builder $query) => $query->where('role', $role))
            ->when($trustedOnly, fn (Builder $query) => self::trusted($query))
            ->when($search !== '', fn (Builder $query) => $query->search($search))
            ->orderByRaw('created_at IS NULL')
            ->latest()
            ->latest('id');
    }

    public function create(): View
    {
        return view('admin.account-create-page', [
            'roles' => StoreAccountRequest::ROLES,
            'programs' => self::programsByCollege(),
        ]);
    }

    public function store(StoreAccountRequest $request): RedirectResponse
    {
        $account = $this->accounts->create(
            $request->safe()->only(['first_name', 'middle_name', 'last_name', 'email', 'school_id', 'program_code', 'password']),
            $request->role(),
            $request->boolean('trusted_for_alerts'),
        );

        return to_route('admin.accounts.show', $account)->with('status', AccountAdministration::createdMessage($account));
    }

    /**
     * "Set temporary password" (docs/accounts.md). Not for admin accounts.
     */
    public function password(SetTemporaryPasswordRequest $request, User $user): RedirectResponse
    {
        return back()->with('status', $this->accounts->setTemporaryPassword($user, $request->validated('password')));
    }

    public function edit(User $user): View
    {
        abort_if($user->isAdmin(), 403, 'Administrators edit their own details in Settings.');

        return view('admin.account-edit-page', [
            'account' => $user,
            'programs' => self::programsByCollege(),
        ]);
    }

    public function update(UpdateAccountRequest $request, User $user): RedirectResponse
    {
        $status = $this->accounts->updateDetails($user, $request->safe()->only(['first_name', 'middle_name', 'last_name', 'email', 'school_id', 'program_code']));

        return to_route('admin.accounts.show', $user)->with('status', $status);
    }

    public function trust(Request $request, User $user): RedirectResponse
    {
        return back()->with('status', $this->accounts->setTrusted($user, $request->boolean('trusted')));
    }

    /**
     * Switch someone between Faculty and Staff (AccountAdministration::switchRole).
     */
    public function role(SwitchRoleRequest $request, User $user): RedirectResponse
    {
        return back()->with('status', $this->accounts->switchRole($user, $request->role()));
    }

    public function destroy(DeleteAccountRequest $request, User $user): RedirectResponse
    {
        return to_route('admin.accounts.index')->with('status', $this->accounts->delete($request->user(), $user));
    }

    /**
     * Programs for the program picker, grouped by college name.
     *
     * @return Collection<string, Collection<int, Program>>
     */
    public static function programsByCollege(): Collection
    {
        return Program::query()->with('college')->orderBy('name')->get()->groupBy(fn (Program $program) => $program->college?->name ?? 'Other');
    }

    /**
     * Faculty and staff the admin trusts to send alerts.
     *
     * @param  Builder<User>  $query
     * @return Builder<User>
     */
    public static function trusted(Builder $query): Builder
    {
        return $query->whereNotNull('alert_trusted_at')->whereIn('role', [UserRole::Faculty, UserRole::Staff]);
    }
}
