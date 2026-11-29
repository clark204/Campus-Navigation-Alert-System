<?php

namespace Tests\Feature;

use App\Enums\UserRole;
use App\Http\Controllers\Admin\SettingsController;
use App\Models\DevicePushToken;
use App\Models\User;
use App\Services\MobileApp;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

/**
 * "Get the TCC NAV app" (docs/settings.md "Mobile app"): the admin's APK link setting, the download prompt (bottom sheet
 * on Android, QR code modal on desktop, nothing on iPhone), the footer and landing links, and the Settings cards.
 */
class MobileAppDownloadTest extends TestCase
{
    use RefreshDatabase;

    private const APK = 'https://expo.dev/artifacts/eas/cnas-1.0.0.apk';

    private const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A155F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

    private const DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

    private const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

    protected function setUp(): void
    {
        parent::setUp();

        $this->withoutVite();
    }

    private function admin(): User
    {
        return User::factory()->create(['role' => UserRole::Admin]);
    }

    private function enable(string $url = self::APK, bool $enabled = true): void
    {
        app(MobileApp::class)->save(['url' => $url, 'version' => '1.0.0', 'enabled' => $enabled]);
    }

    // ---------- The admin setting

    public function test_the_admin_saves_the_link_version_and_switch_and_the_change_is_logged(): void
    {
        Log::spy();
        $admin = $this->admin();

        $this->actingAs($admin)
            ->put(route('admin.settings.mobile-app.update'), ['url' => ' '.self::APK.' ', 'version' => '1.0.0', 'enabled' => '1'])
            ->assertRedirect(SettingsController::tabUrl('mobile-app'))
            ->assertSessionHas('section', 'mobile-app')
            ->assertSessionHas('status');

        $this->assertSame(['url' => self::APK, 'version' => '1.0.0', 'enabled' => true], app(MobileApp::class)->settings());
        $this->assertTrue(app(MobileApp::class)->available());
        Log::shouldHaveReceived('info')->with('Mobile app settings changed', \Mockery::on(fn (array $context) => $context['admin_id'] === $admin->id && $context['enabled'] === true));
    }

    #[TestWith(['http://expo.dev/cnas.apk'])]
    #[TestWith(['ftp://expo.dev/cnas.apk'])]
    #[TestWith(['not a link'])]
    public function test_the_link_must_be_https(string $url): void
    {
        $this->actingAs($this->admin())
            ->put(route('admin.settings.mobile-app.update'), ['url' => $url, 'version' => '1.0.0', 'enabled' => '1'])
            ->assertRedirect(SettingsController::tabUrl('mobile-app'))
            ->assertSessionHasErrorsIn('mobileApp', ['url' => 'Enter the full download link starting with https://.']);

        $this->assertFalse(app(MobileApp::class)->available());
    }

    public function test_it_cannot_be_switched_on_without_a_link_but_can_be_saved_off_and_empty(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)
            ->put(route('admin.settings.mobile-app.update'), ['url' => '', 'version' => '', 'enabled' => '1'])
            ->assertSessionHasErrorsIn('mobileApp', ['url' => 'Add the download link before turning this on.']);

        $this->actingAs($admin)
            ->put(route('admin.settings.mobile-app.update'), ['url' => '', 'version' => '', 'enabled' => '0'])
            ->assertSessionHasNoErrors();
    }

    public function test_only_admins_can_change_it(): void
    {
        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->put(route('admin.settings.mobile-app.update'), ['url' => self::APK, 'enabled' => '1'])
            ->assertForbidden();

        $this->assertFalse(app(MobileApp::class)->available());
    }

    public function test_the_app_api_reads_it_for_admins_only(): void
    {
        $this->enable();

        $this->actingAs($this->admin(), 'sanctum')->getJson(route('api.admin.settings.mobile-app'))
            ->assertOk()
            ->assertExactJson(['data' => ['url' => self::APK, 'version' => '1.0.0', 'enabled' => true, 'available' => true]]);

        $this->actingAs(User::factory()->create(['role' => UserRole::Student]), 'sanctum')
            ->getJson(route('api.admin.settings.mobile-app'))
            ->assertForbidden();
    }

    // ---------- The prompt and the links

    public function test_android_gets_the_bottom_sheet_with_the_download_and_install_steps(): void
    {
        $this->enable();

        $this->withHeader('User-Agent', self::ANDROID)->get(route('landing'))
            ->assertOk()
            ->assertSee('data-platform="android"', false)
            ->assertSee('data-auto', false)
            ->assertSee('Get the TCC NAV app')
            ->assertSee('Faster directions and emergency alerts even when your phone is locked.')
            ->assertSee('Version 1.0.0')
            ->assertSee('href="'.self::APK.'" download data-app-download-get', false)
            ->assertSee('allow &quot;Install unknown apps&quot;', false)
            ->assertDontSee('QR code of the TCC NAV app download link');
    }

    public function test_desktop_gets_the_qr_code_modal(): void
    {
        $this->enable();

        $this->withHeader('User-Agent', self::DESKTOP)->get(route('landing'))
            ->assertOk()
            ->assertSee('data-platform="desktop"', false)
            ->assertSee('Get the TCC NAV app on your Android phone')
            ->assertSee("Scan with your Android phone's camera", false)
            ->assertSee('<svg', false)
            ->assertSee('Copy link')
            ->assertSee('Not now')
            ->assertSee('Done');
    }

    public function test_iphone_gets_no_prompt_and_no_link(): void
    {
        $this->enable();

        $this->withHeader('User-Agent', self::IPHONE)->get(route('landing'))
            ->assertOk()
            ->assertDontSee('data-app-download', false)
            ->assertDontSee('Get the TCC NAV app');
    }

    public function test_nothing_shows_while_switched_off_or_without_a_link(): void
    {
        foreach ([fn () => $this->enable(enabled: false), fn () => $this->enable(url: '')] as $setUp) {
            $setUp();
            foreach ([self::ANDROID, self::DESKTOP] as $userAgent) {
                $this->withHeader('User-Agent', $userAgent)->get(route('landing'))
                    ->assertOk()
                    ->assertDontSee('data-app-download', false)
                    ->assertDontSee('Get the TCC NAV app')
                    ->assertDontSee('Get the TCC NAV app');
            }
        }
    }

    public function test_the_footer_and_landing_links_show_when_enabled(): void
    {
        $this->enable();

        $page = $this->withHeader('User-Agent', self::DESKTOP)->get(route('landing'))->assertOk();
        $this->assertSame(2, substr_count($page->getContent(), 'data-app-download-open'));

        // Sign-in page: the footer link opens the modal, but it never opens by itself there.
        $this->withHeader('User-Agent', self::DESKTOP)->get(route('login'))
            ->assertOk()
            ->assertSee('Get the TCC NAV app')
            ->assertSee('data-app-download ', false)
            ->assertDontSee('data-auto', false);
    }

    public function test_the_prompt_opens_by_itself_on_navigate_and_the_portal(): void
    {
        $this->enable();

        $this->withHeader('User-Agent', self::ANDROID)->get(route('navigate'))->assertOk()->assertSee('data-auto', false);
        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->withHeader('User-Agent', self::ANDROID)->get(route('student.dashboard'))->assertOk()->assertSee('data-auto', false);
    }

    // ---------- Settings cards

    public function test_portal_settings_get_the_app_tab_only_when_enabled(): void
    {
        $student = User::factory()->create(['role' => UserRole::Student]);

        $this->actingAs($student)->get(route('student.settings'))->assertOk()->assertDontSee('Get the app');

        $this->enable();
        $this->actingAs($student)->withHeader('User-Agent', self::ANDROID)->get(route('student.settings', ['tab' => 'get-the-app']))
            ->assertOk()
            ->assertSee('id="tab-get-the-app"', false)
            ->assertSee('Directions and emergency alerts even when your phone is locked.')
            ->assertSee('Download APK')
            ->assertSee('Open TCC NAV and sign in with your web account.');

        $faculty = User::factory()->create(['role' => UserRole::Faculty]);
        $this->actingAs($faculty)->withHeader('User-Agent', self::DESKTOP)->get(route('faculty.settings', ['tab' => 'get-the-app']))
            ->assertOk()
            ->assertSee('Scan with your Android phone')
            ->assertSee('Copy link');
    }

    public function test_the_card_tells_iphone_users_the_app_is_android_only(): void
    {
        $this->enable();

        $this->actingAs(User::factory()->create(['role' => UserRole::Student]))
            ->withHeader('User-Agent', self::IPHONE)->get(route('student.settings', ['tab' => 'get-the-app']))
            ->assertOk()
            ->assertSee('The app is for Android for now. You can keep using TCC NAV in your browser.')
            ->assertDontSee('Download APK');
    }

    public function test_the_card_names_the_phone_the_user_already_uses_the_app_on(): void
    {
        $this->enable();
        $student = User::factory()->create(['role' => UserRole::Student]);
        DevicePushToken::factory()->create(['user_id' => $student->id, 'device_name' => 'Pixel 8', 'last_seen_at' => now()]);
        DevicePushToken::factory()->create(['device_name' => 'Someone else\'s phone']);

        $this->actingAs($student)->withHeader('User-Agent', self::ANDROID)->get(route('student.settings', ['tab' => 'get-the-app']))
            ->assertOk()
            ->assertSee("You're using the app on", false)
            ->assertSee('Pixel 8')
            ->assertDontSee('Someone else')
            ->assertSee('Download APK');
    }

    public function test_admin_settings_show_the_card_above_the_link_setting_only_when_enabled(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->get(route('admin.settings', ['tab' => 'mobile-app']))
            ->assertOk()
            ->assertSee('APK download link')
            ->assertDontSee('id="app-card-title"', false);

        $this->enable();
        $this->actingAs($admin)->withHeader('User-Agent', self::DESKTOP)->get(route('admin.settings', ['tab' => 'mobile-app']))
            ->assertOk()
            ->assertSeeInOrder(['id="app-card-title"', 'Scan with your Android phone', 'APK download link'], false)
            ->assertSee('value="'.self::APK.'"', false);
    }
}
