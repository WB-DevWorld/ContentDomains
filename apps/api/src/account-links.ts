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

@Controller('account')
export class AccountLinksController {
  @Get('links') links() { return { signInSecurityUrl: accountSecurityUrl() }; }
}

@Module({ controllers: [AccountLinksController] })
export class AccountLinksModule {}
