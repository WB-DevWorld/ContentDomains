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
    // Only this fixed code passes through, so the app can offer a password check (M-045).
    const code=status===403 && body && typeof body==='object' && 'error' in body && body.error==='reauth_required'?'reauth_required':'request_rejected';
    response.status(status).json({error:status>=500?'temporarily_unavailable':code,message:status>=500?'Please try again shortly.':detail});
  }
}

