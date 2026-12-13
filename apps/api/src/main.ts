import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { json, raw } from 'express';
import { AppModule } from './module.js';
import { SafeErrorFilter } from './errors.js';
import { Alerts, alertWebhookUrl, cspReport, logEvent, requestContext } from './observability.js';

if(!process.env.APP_ORIGIN) throw new Error('APP_ORIGIN is required');
const origin=new URL(process.env.APP_ORIGIN);
if(process.env.NODE_ENV==='production' && origin.protocol!=='https:') throw new Error('Production APP_ORIGIN must be HTTPS');
const app = await NestFactory.create(AppModule,{bodyParser:false,logger:['error','warn']});
app.setGlobalPrefix('api');
// M-067: request ids first, so even a rejected body or a slow upload has one.
app.use(requestContext());
if(process.env.MATLAO_ALERT_WEBHOOK_URL?.trim() && !alertWebhookUrl()) logEvent({level:'warn',event:'alert_webhook_ignored',reason:'MATLAO_ALERT_WEBHOOK_URL must be an https address'});
const alerts=new Alerts();
// WooCommerce signs the exact bytes it sends, so its webhook keeps the raw body (M-052).
app.use('/api/billing/woocommerce/webhook',raw({limit:'512kb',type:()=>true}));
// Browsers post security-policy violations here (M-085). Small bodies only, logged without detail.
app.use('/api/csp-report',json({limit:'16kb',type:()=>true}),cspReport());
app.use(json({limit:'128kb',type:'application/json'}));
app.use((req:any,res:any,next:any)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','same-origin');
  next();
});
app.useGlobalFilters(new SafeErrorFilter({alerts}));
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT || 3001),'0.0.0.0');

