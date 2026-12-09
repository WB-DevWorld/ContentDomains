import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import { AppModule } from './module.js';
import { SafeErrorFilter } from './errors.js';

if(!process.env.APP_ORIGIN) throw new Error('APP_ORIGIN is required');
const origin=new URL(process.env.APP_ORIGIN);
if(process.env.NODE_ENV==='production' && origin.protocol!=='https:') throw new Error('Production APP_ORIGIN must be HTTPS');
const app = await NestFactory.create(AppModule,{bodyParser:false,logger:['error','warn']});
app.setGlobalPrefix('api');
app.use(json({limit:'128kb',type:'application/json'}));
app.use((req:any,res:any,next:any)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','same-origin');
  next();
});
app.useGlobalFilters(new SafeErrorFilter());
app.enableShutdownHooks();
await app.listen(Number(process.env.PORT || 3001),'0.0.0.0');

