import {DeveloperMonitorService} from './operations/developer-monitor.service';
import {performance} from 'node:perf_hooks';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { json,static as staticFiles } from 'express';
import {resolve} from 'node:path';
import type {Request,Response,NextFunction} from 'express';
import { AppModule } from './app.module';
import { HttpErrorFilter } from './http-error.filter';

export async function createApplication(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bodyParser: false, logger: ['error', 'warn'], abortOnError: false,
  });
  app.disable('x-powered-by');
  const metrics=app.get(DeveloperMonitorService).traffic;
  app.use((request:Request,response:Response,next:NextFunction)=>{const start=performance.now();let recorded=false;const record=(aborted=false)=>{if(recorded)return;recorded=true;const template=typeof request.route?.path==='string'?request.route.path:undefined;metrics.record(request.method,template,aborted?499:response.statusCode,performance.now()-start);};response.once('finish',()=>record());response.once('close',()=>{if(!response.writableFinished)record(true);});next();});
  app.use((_request:Request,response:Response,next:NextFunction)=>{
    response.setHeader('Cache-Control','no-store');
    response.setHeader('X-Content-Type-Options','nosniff');
    response.setHeader('X-Frame-Options','DENY');
    response.setHeader('Referrer-Policy','no-referrer');
    next();
  });
  const standardJson = json({limit:'64kb'});
  const qrUploadJson = json({limit:'700kb'});
  app.use((request:Request,response:Response,next:NextFunction)=>{
    const isQrUpload=request.method==='PUT'&&/^\/staff\/properties\/[0-9a-f-]{36}\/payment-qr-profiles\/?$/i.test(request.path);
    (isQrUpload?qrUploadJson:standardJson)(request,response,next);
  });
  app.use(staticFiles(resolve('dist/admin'),{index:'index.html',dotfiles:'deny'}));
  app.useGlobalFilters(new HttpErrorFilter());
  app.enableShutdownHooks();
  return app;
}

