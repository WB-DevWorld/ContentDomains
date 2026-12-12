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
    response.status(status).json({error:status>=500?'temporarily_unavailable':'request_rejected',message:status>=500?'Please try again shortly.':detail});
  }
}

