import { BadRequestException, Body, Logger, Controller, Delete, ForbiddenException, Get, HttpException, Param, Post, Put, Query, Req, Res, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { safeReturnTo } from './auth.crypto.js';
import { AgeNeeded, AuthService, CountryClosed, InviteNeeded, inviteCode, PasswordCheckNeeded, QuietReturnDeclined, SignInRefused, twoStepReturn, type SignInRefusal } from './auth.service.js';

@Controller('auth')
export class AuthController {
  private static readonly log = new Logger('Sign-in');
  constructor(private readonly auth: AuthService) {}
  private privateResponse(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Vary', 'Cookie');
  }

  @Get('login')
  async login(@Req() req: Request, @Query('returnTo') returnTo: unknown, @Query('reauth') reauth: unknown,
    @Query('quiet') quiet: unknown, @Query('invite') invite: unknown, @Query('adult') adult: unknown, @Res() res: Response) {
    this.privateResponse(res);
    const started = await this.auth.start(req, returnTo, false, reauth === 'deletion' ? 'deletion' : reauth === '1', quiet === '1', invite, saidAdult(req, adult));
    res.setHeader('Set-Cookie', started.setCookie);
    res.redirect(303, started.url);
  }
  /** Sets up two-step sign-in at AccessLobby in the same tab and comes back to the page (M-225). */
  @Get('two-step')
  async twoStep(@Req() req: Request, @Query('returnTo') returnTo: unknown, @Res() res: Response) {
    this.privateResponse(res);
    let started: Awaited<ReturnType<AuthService['startTwoStep']>>;
    try { started = await this.auth.startTwoStep(req, returnTo); }
    catch (error) {
      if (!(error instanceof HttpException)) throw error;
      // Too many tries, or AccessLobby does not answer: back to the page, which says so, and not to raw JSON.
      const back = new URL(twoStepReturn('https://matlao.invalid', returnTo, 'unknown'));
      res.redirect(303, back.pathname + back.search + back.hash);
      return;
    }
    res.setHeader('Set-Cookie', started.setCookie);
    res.redirect(303, started.url);
  }
  @Get('signup')
  async signup(@Req() req: Request, @Query('returnTo') returnTo: unknown, @Query('invite') invite: unknown, @Query('adult') adult: unknown, @Res() res: Response) {
    this.privateResponse(res);
    // M-136: while new people need an invite (or their country is not open yet), send them to
    // /join/ first instead of making them create an AccessLobby account only to be turned away.
    if (typeof invite !== 'string' || !invite.trim()) {
      const { rule } = await this.auth.signupRuleFor(req);
      if (rule !== 'open') { res.redirect(303, joinPage(rule === 'closed' ? 'closed' : null, safeReturnTo(returnTo))); return; }
    }
    // M-238: nobody makes an AccessLobby account for Matlao before saying they are 18 or older.
    const confirmed = saidAdult(req, adult);
    if (!confirmed) { const code = inviteCode(invite); res.redirect(303, joinPage(code ? null : 'open', safeReturnTo(returnTo), code)); return; }
    const started = await this.auth.start(req, returnTo, true, false, false, invite, confirmed);
    res.setHeader('Set-Cookie', started.setCookie);
    res.redirect(303, started.url);
  }
  @Get('callback')
  async callback(@Req() req: Request, @Query() query: Record<string, unknown>, @Res() res: Response) {
    this.privateResponse(res);
    let completed: Awaited<ReturnType<AuthService['callback']>>;
    try { completed = await this.auth.callback(req, query); }
    catch (error) {
      if (error instanceof PasswordCheckNeeded) {
        res.redirect(303, '/api/auth/login?reauth=1&returnTo=' + encodeURIComponent(error.returnTo));
        return;
      }
      if (error instanceof InviteNeeded) {
        // Invite-only (M-066): explain, and offer the waitlist. Nothing was created.
        res.redirect(303, joinPage('needed', error.returnTo));
        return;
      }
      if (error instanceof AgeNeeded) {
        // M-238: they came by Sign in, or by a link that skipped the question. Nothing was created.
        res.redirect(303, joinPage('age', error.returnTo, error.invite));
        return;
      }
      if (error instanceof CountryClosed) {
        // M-129: Matlao does not take new profiles from this country yet. Nothing was created.
        res.redirect(303, joinPage('closed', error.returnTo));
        return;
      }
      if (error instanceof QuietReturnDeclined) {
        res.setHeader('Set-Cookie', error.cookies);
        res.redirect(303, error.returnTo);
        return;
      }
      // A person who reaches this from AccessLobby gets an explained page, not raw JSON.
      // Only a fixed reason code and, for support, AccessLobby's checked request ID go in the URL.
      const reason = signInProblem(error);
      if (!reason) throw error;
      // A fixed code only: no address, name, state or provider message.
      AuthController.log.warn('sign-in return failed: ' + reason);
      if (reason === 'expired') {
        // Owner, 13 December 2026: no error page for a sign-in that simply could not
        // finish. Clear the leftovers and land on the home feed as a guest.
        const abandoned = await this.auth.abandonedSignIn(req);
        if (abandoned.cookies.length) res.setHeader('Set-Cookie', abandoned.cookies);
        res.redirect(303, abandoned.location);
        return;
      }
      const reference = error instanceof SignInRefused ? error.reference : undefined;
      res.redirect(303, '/signin-problem/?reason=' + reason + (reference ? '&ref=' + reference : ''));
      return;
    }
    res.setHeader('Set-Cookie', completed.cookies);
    res.redirect(303, completed.location);
  }
  @Get('me')
  async me(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    try { return await this.auth.me(req); }
    catch (error) {
      // The page may quietly ask AccessLobby whether the person is still signed in (M-051).
      if (error instanceof UnauthorizedException && await this.auth.quietReturnPossible(req).catch(() => false)) {
        throw new HttpException({ message: 'Your session has ended', error: 'session_resumable' }, 401);
      }
      throw error;
    }
  }
  @Post('switch-account')
  async switchAccount(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.switchAccount(req, body);
  }

  @Get('organizations')
  async organizations(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.organizations(req);
  }
  @Post('organizations/open')
  async openOrganization(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.openOrganization(req, body);
  }
  /** What moves when the person's own profile becomes this organisation's page (M-241). */
  @Get('organizations/:id/profile')
  async previewProfileMove(@Req() req: Request, @Param('id') id: string, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.previewProfileMove(req, id);
  }
  @Post('organizations/:id/profile')
  async moveProfile(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.moveProfileToOrganization(req, id, body);
  }
  @Put('organization-type')
  async organizationType(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.setOrganizationType(req, body);
  }
  @Get('organization-seats')
  async organizationSeats(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.organizationSeats(req);
  }
  @Delete('organization-seats/:person')
  async freeOrganizationSeat(@Req() req: Request, @Param('person') person: string, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.freeOrganizationSeat(req, person);
  }

  @Get('sign-ins')
  async signIns(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.signIns(req);
  }
  /** `others` ends every sign-in but this one; an id ends just that one. */
  @Delete('sign-ins/:id')
  async endSignIns(@Req() req: Request, @Param('id') id: string, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.endSignIns(req, id, body);
  }

  /** How often the person confirms it is them before a deletion (M-219). */
  @Get('deletion-check')
  async deletionCheck(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.deletionCheck(req);
  }
  @Put('deletion-check')
  async setDeletionCheck(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    return this.auth.setDeletionCheck(req, body);
  }

  @Post('logout')
  async logout(@Req() req: Request, @Body() body: { scope?: unknown } | undefined, @Res({ passthrough: true }) res: Response) {
    this.privateResponse(res);
    const ended = await this.auth.logout(req, body?.scope);
    res.setHeader('Set-Cookie', ended.setCookie);
    return ended.result;
  }
}

/**
 * /join/ with why the person is there, the page they came from and their invite code, so joining leads
 * back to it (M-153). `open` only lets the page start with the right words before it has asked the rule.
 */
export function joinPage(why: 'closed' | 'needed' | 'age' | 'open' | null, returnTo: string, code: string | null = null): string {
  const query = new URLSearchParams();
  if (why) query.set(why, '1');
  if (code) query.set('code', code);
  if (returnTo !== '/' && !/^\/join(?:\/|\?|#|$)/.test(returnTo)) query.set('next', returnTo);
  return '/join/' + (query.size ? '?' + query.toString() : '');
}

/**
 * The person ticked "I'm 18 or older" on /join/ (M-238). A link somebody else sent, or an address that was
 * pasted, is not their answer: browsers say where a visit comes from. Old ones that don't are believed.
 */
export function saidAdult(req: { headers?: Request['headers'] }, adult: unknown): boolean {
  const from = req.headers?.['sec-fetch-site'];
  return adult === '1' && (from === undefined || from === 'same-origin');
}

export function signInProblem(error: unknown): SignInRefusal | 'unavailable' | 'expired' | null {
  if (error instanceof SignInRefused) return error.reason;
  if (error instanceof ForbiddenException) return 'refused';
  if (error instanceof ServiceUnavailableException) return 'unavailable';
  if (error instanceof BadRequestException) return 'expired';
  return null;
}
