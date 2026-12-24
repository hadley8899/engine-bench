<?php

use App\Models\User;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;

uses(RefreshDatabase::class);

it('answers the same whether or not an address has an account', function () {
    Notification::fake();
    $user = User::factory()->create(['email' => 'known@example.com']);

    $known = $this->postJson('/api/auth/forgot-password', ['email' => 'known@example.com'])->assertOk();
    $unknown = $this->postJson('/api/auth/forgot-password', ['email' => 'unknown@example.com'])->assertOk();

    expect($unknown->json())->toBe($known->json());
    Notification::assertSentTo($user, ResetPassword::class);
    Notification::assertCount(1);
});

it('does not say who has an account when a reset link is wrong', function () {
    User::factory()->create(['email' => 'known@example.com']);
    $details = ['token' => 'wrong', 'password' => 'NewSecret123!', 'password_confirmation' => 'NewSecret123!'];

    $known = $this->postJson('/api/auth/reset-password', [...$details, 'email' => 'known@example.com'])->assertUnprocessable();
    $unknown = $this->postJson('/api/auth/reset-password', [...$details, 'email' => 'unknown@example.com'])->assertUnprocessable();

    expect($unknown->json())->toBe($known->json());
});
