import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import cluster from 'node:cluster';
import { randomBytes } from 'node:crypto';
import { json, raw } from 'express';
import { AppModule } from './module.js';
import { SafeErrorFilter } from './errors.js';
import { DatabaseService } from './database.js';
import { MediaEdgeInterceptor } from './media-edge.js';
import { Alerts, alertWebhookUrl, cspReport, logEvent, requestContext } from './observability.js';
import { paystackStartupProblem } from './billing/paystack.js';
import { medusaPlansStartupProblem } from './billing/medusa-plans.js';
import { clientErrors, errorReporter } from './error-reporting.js';
import { alertRelay } from './alerts/channels.js';
import { startWatch } from './alerts/watch.js';
import { outwaitClients } from './keep-alive.js';
import { shopHeader } from './shop/shop-visibility.module.js';
import { Metrics, metricsHandler, metricsToken } from './metrics.js';

if(!process.env.APP_ORIGIN) throw new Error('APP_ORIGIN is required');
const origin=new URL(process.env.APP_ORIGIN);
if(process.env.NODE_ENV==='production' && origin.protocol!=='https:') throw new Error('Production APP_ORIGIN must be HTTPS');

/**
 * API_PROCESSES (M-116): one Node process uses one CPU, so a bigger server runs several API
 * processes on the same port. Default 1, at most 16. The first process only starts the others
 * and restarts any that stop. Everything shared lives in Postgres; caches are per process.
 */
export function apiProcesses(value: string | undefined): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= 1 ? Math.min(n, 16) : 1;
}
const processes = apiProcesses(process.env.API_PROCESSES);
if (cluster.isPrimary && processes > 1) {
  // Promote's impression tokens must verify in every process; without a configured secret,
  // one generated here is shared with all of them (still lost on restart, as before).
  if (!process.env.PROMOTION_TOKEN_SECRET?.trim()) process.env.PROMOTION_TOKEN_SECRET = randomBytes(32).toString('base64url');
  let stopping = false;
  for (let i = 0; i < processes; i++) cluster.fork();
  cluster.on('exit', () => { if (!stopping) setTimeout(() => cluster.fork(), 1000); });
  const stop = (signal: NodeJS.Signals) => {
    stopping = true;
    for (const child of Object.values(cluster.workers ?? {})) child?.process.kill(signal);
  };
  process.on('SIGTERM', () => stop('SIGTERM'));
  process.on('SIGINT', () => stop('SIGINT'));
} else {
  const app = await NestFactory.create(AppModule,{bodyParser:false,logger:['error','warn']});
  app.setGlobalPrefix('api');
  // M-067: request ids first, so even a rejected body or a slow upload has one.
  app.use(requestContext());
  // M-125: Prometheus metrics. GET /api/metrics exists only when MATLAO_METRICS_TOKEN is set.
  const metrics=new Metrics();
  app.use(metrics.middleware());
  if(process.env.MATLAO_METRICS_TOKEN?.trim() && !metricsToken()) logEvent({level:'warn',event:'metrics_token_ignored',reason:'MATLAO_METRICS_TOKEN must be at least 24 characters'});
  if(process.env.MATLAO_ERROR_DSN?.trim() && !errorReporter().enabled) logEvent({level:'warn',event:'error_dsn_ignored',reason:'MATLAO_ERROR_DSN must be a GlitchTip DSN'});
  if(process.env.MATLAO_ALERT_WEBHOOK_URL?.trim() && !alertWebhookUrl()) logEvent({level:'warn',event:'alert_webhook_ignored',reason:'MATLAO_ALERT_WEBHOOK_URL must be an https address'});
  // M-172: the same people hear of 5xx answers as of everything the watch finds.
  const alerts=new Alerts({relay:alertRelay(app.get(DatabaseService))});
  // WooCommerce signs the exact bytes it sends, so its webhook keeps the raw body (M-052).
  app.use('/api/billing/woocommerce/webhook',raw({limit:'512kb',type:()=>true}));
  // Paystack signs the exact bytes too: HMAC-SHA512 with the secret key (M-119).
  app.use('/api/billing/paystack/webhook',raw({limit:'512kb',type:()=>true}));
  // Medusa signs the exact bytes with the shared plans secret (M-150).
  app.use('/api/billing/medusa/webhook',raw({limit:'64kb',type:()=>true}));
  const paystackProblem=paystackStartupProblem();
  if(paystackProblem) logEvent({level:'error',event:'paystack_refused',reason:paystackProblem});
  const medusaPlans=medusaPlansStartupProblem();
  if(medusaPlans) logEvent({level:'error',event:'medusa_plans_refused',reason:medusaPlans});
  // Browsers post security-policy violations here (M-085). Small bodies only, logged without detail.
  app.use('/api/csp-report',json({limit:'16kb',type:()=>true}),cspReport());
  // M-126: uncaught browser errors, passed to GlitchTip when MATLAO_ERROR_DSN is set.
  app.use('/api/client-errors',json({limit:'8kb',type:()=>true}),clientErrors());
  const database=app.get(DatabaseService);
  app.use('/api/metrics',metricsHandler(metrics,sql=>database.query(sql)));
  // M-151: a MoMo payment screenshot, already shrunk by the page, is the one large body a member sends.
  app.use('/api/shop/orders/:id/momo/proof',json({limit:'2mb',type:'application/json'}));
  app.use(json({limit:'128kb',type:'application/json'}));
  app.use((req:any,res:any,next:any)=>{
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','same-origin');
    next();
  });
  // M-218: every answer says whether this visitor has a Shop; the menus follow it.
  app.use(shopHeader(database));
  app.useGlobalFilters(new SafeErrorFilter({alerts,reporter:errorReporter()}));
  // M-118: public media addresses point at the fixed R2 copy when that feature is configured.
  app.useGlobalInterceptors(new MediaEdgeInterceptor(database));
  app.enableShutdownHooks();
  startWatch(database,'api',()=>logEvent({level:'warn',event:'watch_failed'}));
  outwaitClients(app.getHttpServer());
  await app.listen(Number(process.env.PORT || 3001),'0.0.0.0');
}
