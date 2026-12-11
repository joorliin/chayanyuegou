import 'reflect-metadata';
import {
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  Get,
  HttpException,
  Module,
  Param,
  Patch,
  Post,
  Query,
  ArgumentsHost,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ZodError } from 'zod';
import express from 'express';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { Database } from './database.js';
import { Domain } from './domain.js';

process.loadEnvFile?.(existsSync('.env') ? '.env' : '.env.example');
const production = process.env.NODE_ENV === 'production';
const demo = process.env.DEMO_MODE === 'true';
if (production && !process.env.DATABASE_URL) throw new Error('Production requires DATABASE_URL');
if (production && demo) throw new Error('Production requires DEMO_MODE=false');
const db = await new Database().init({
  url: process.env.DATABASE_URL,
  dir: process.env.DATA_DIR || '.data',
  demo,
});
const service = new Domain(db, demo);
@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (error instanceof ZodError)
      return res
        .status(400)
        .json({
          message: '填写内容不符合要求',
          details: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
        });
    if (error instanceof HttpException)
      return res.status(error.getStatus()).json({ message: error.message });
    console.error('API error', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ message: '小馆暂时忙不过来，请稍后重试' });
  }
}
@Controller('couple/api')
class Api {
  @Get('health') health() {
    return {
      ok: true,
      mode: demo ? 'demo' : 'wechat',
      database: process.env.DATABASE_URL ? 'postgresql' : 'pglite',
    };
  }
  @Get('catalog') catalog() {
    return service.catalog();
  }
  @Post('login') login(@Body() b: unknown) {
    return service.login(b);
  }
  @Get('profile') profile(@Query('userId') u: string) {
    return service.profile(u);
  }
  @Post('profile/:uid') profileUpdate(@Param('uid') u: string, @Body() b: unknown) {
    return service.profileUpdate(u, b);
  }
  @Post('pair/:uid') pair(@Param('uid') u: string, @Body() b: unknown) {
    return service.pair(u, b);
  }
  @Post('claim/:uid') claim(@Param('uid') u: string) {
    return service.claim(u);
  }
  @Post('orders/:uid') order(@Param('uid') u: string, @Body() b: unknown) {
    return service.order(u, b);
  }
  @Post('orders/:uid/:oid') action(
    @Param('uid') u: string,
    @Param('oid') o: string,
    @Body() b: unknown,
  ) {
    return service.transition(u, o, b);
  }
  @Post('coupons/:uid/:cid') redeem(@Param('uid') u: string, @Param('cid') c: string) {
    return service.redeem(u, c);
  }
  @Post('entries/:uid') entry(@Param('uid') u: string, @Body() b: unknown) {
    return service.entry(u, b);
  }
  @Post('entries/:uid/:eid') react(
    @Param('uid') u: string,
    @Param('eid') e: string,
    @Body() b: unknown,
  ) {
    return service.react(u, e, b);
  }
  @Get('admin') admin() {
    return service.admin();
  }
  @Patch('admin/:kind/:id') save(
    @Param('kind') k: string,
    @Param('id') i: string,
    @Body() b: unknown,
  ) {
    return service.save(k, i, b);
  }
  @Post('admin/orders/:oid') adminOrder(@Param('oid') o: string, @Body() b: unknown) {
    return service.transition('', o, b, true);
  }
}
@Module({ controllers: [Api] })
class AppModule {}
const app = await NestFactory.create(AppModule, {
  logger: ['warn', 'error', 'log'],
  bodyParser: false,
});
app.use(express.json({ limit: '64kb' }));
app.useGlobalFilters(new Errors());
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/couple/api')) res.setHeader('Cache-Control', 'no-store');
  next();
});
const web = resolve('dist/web');
app.use('/couple', express.static(web));
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (
    req.method === 'GET' &&
    req.path.startsWith('/couple/') &&
    !req.path.startsWith('/couple/api/')
  )
    res.sendFile(resolve(web, 'index.html'));
  else next();
});
await app.listen(Number(process.env.PORT) || 3100, '0.0.0.0');
console.log(`茶颜悦狗：http://localhost:${process.env.PORT || 3100}/couple/ · 后台 /couple/admin/`);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
