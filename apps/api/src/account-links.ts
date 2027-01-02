import { Controller, Get, Module } from '@nestjs/common';

/**
 * Where a member changes their name, email and password. AccessLobby holds those, so
 * Matlao only links out. Optional ACCESSLOBBY_ACCOUNT_URL (https, no credentials); the
 * link stays hidden when it is unset or invalid, so nothing points at a wrong page.
 */
export function accountSecurityUrl(value = process.env.ACCESSLOBBY_ACCOUNT_URL): string | null {
  if (!value?.trim()) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== 'https:' || url.username || url.password) return null;
    return url.href;
  } catch { return null; }
}

/** A page of the AccessLobby website, which is where the account page above lives. */
export function accessLobbyPage(path: string, value = process.env.ACCESSLOBBY_ACCOUNT_URL): string | null {
  const account = accountSecurityUrl(value);
  return account ? new URL(path, new URL(account).origin).href : null;
}

@Controller('account')
export class AccountLinksController {
  @Get('links') links() { return { signInSecurityUrl: accountSecurityUrl(), verifyEmailUrl: accessLobbyPage('/verify-email'), organizationsUrl: accessLobbyPage('/contexts') }; }
}

@Module({ controllers: [AccountLinksController] })
export class AccountLinksModule {}
