import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { type ErrorReporter } from './error-reporting.js';
import { type Alerts, type LogWriter, logEvent, requestIdOf, revision, routeOf, scrub } from './observability.js';

@Catch()
export class SafeErrorFilter implements ExceptionFilter {
  // M-067: every 5xx writes one JSON log line and may raise a de-duplicated alert.
  constructor(private readonly options: { log?: LogWriter; alerts?: Alerts; reporter?: ErrorReporter } = {}) {}
  catch(error:unknown,host:ArgumentsHost) {
    const http=host.switchToHttp();
    const response=http.getResponse<Response>();
    const request=http.getRequest<Request>();
    const status=error instanceof HttpException ? error.getStatus():500;
    const body=error instanceof HttpException?error.getResponse():null;
    const detail=typeof body==='string'?body:body && typeof body==='object' && 'message' in body?String(body.message):'The request could not be completed.';
    const reference=status>=500?requestIdOf(request):undefined;
    if(status>=500) this.report(request,status,error,reference!);
    // Only these fixed codes pass through, so the app can offer a password check (M-045).
    const fixed=body && typeof body==='object' && 'error' in body ? body.error : undefined;
    // M-051: an ended session that AccessLobby may quietly resume.
    // M-065: a per-account write limit, so the app can show its calm message; M-196: and whether tomorrow is the time to try again.
    // M-219: a deletion waits for the person to confirm it is them.
    const code=status===403 && (fixed==='reauth_required'||fixed==='deletion_check_required')?fixed:status===401 && fixed==='session_resumable'?'session_resumable':status===429 && fixed==='rate_limited'?'rate_limited':'request_rejected';
    response.status(status).json(status>=500?{error:'temporarily_unavailable',message:'Please try again shortly.',reference}:{error:code,message:detail,...(code==='rate_limited'&&'period' in (body as object)&&(body as {period?:unknown}).period==='day'?{period:'day'}:{})});
  }
  private report(request:Request|undefined,status:number,error:unknown,requestId:string){
    try{
      const method=request?.method??'UNKNOWN',route=request?routeOf(request):'unknown';
      const name=error instanceof Error?error.name:typeof error;
      (this.options.log??(fields=>logEvent(fields)))({level:'error',event:'request_failed',requestId,method,route,status,
        error:scrub(name,60),message:scrub(error instanceof Error?error.message:'',200),revision:revision()});
      // Never awaited: an alert must not hold the response. Route patterns only, no personal data.
      void this.options.alerts?.send(`api:${status}:${method} ${request?.route?route:'unmatched'}`,
        `Matlao API ${status} on ${method} ${request?.route?route:'an unmatched path'} (${scrub(name,60)}). Reference ${requestId}, revision ${revision()}.`);
      // M-125: the same failure, with its stack, to GlitchTip when MATLAO_ERROR_DSN is set.
      void this.options.reporter?.capture(error,{source:'api',route:request?.route?route:'unmatched',method,status,requestId});
    }catch{/* reporting must never change the response */}
  }
}
