import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Response } from 'express';
@Catch()
export class SafeErrorFilter implements ExceptionFilter {
  catch(error:unknown,host:ArgumentsHost) {
    const response=host.switchToHttp().getResponse<Response>();
    const status=error instanceof HttpException ? error.getStatus():500;
    const body=error instanceof HttpException?error.getResponse():null;
    const detail=typeof body==='string'?body:body && typeof body==='object' && 'message' in body?String(body.message):'The request could not be completed.';
    if(status>=500) process.stderr.write('Request failed ('+status+')\n');
    // Only these fixed codes pass through, so the app can offer a password check (M-045).
    const fixed=body && typeof body==='object' && 'error' in body ? body.error : undefined;
    // M-051: an ended session that AccessLobby may quietly resume.
    // M-065: a per-account write limit, so the app can show its calm message.
    const code=status===403 && fixed==='reauth_required'?'reauth_required':status===401 && fixed==='session_resumable'?'session_resumable':status===429 && fixed==='rate_limited'?'rate_limited':'request_rejected';
    response.status(status).json({error:status>=500?'temporarily_unavailable':code,message:status>=500?'Please try again shortly.':detail});
  }
}

