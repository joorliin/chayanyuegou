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
import { ZodError, z } from 'zod';
import express from 'express';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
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
const uploads = resolve('uploads');
await mkdir(uploads, { recursive: true });

@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse();
    if (error instanceof ZodError)
      return res.status(400).json({
        message: '填写内容不符合要求',
        details: error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    if (error instanceof HttpException)
      return res.status(error.getStatus()).json({ message: error.message });
    console.error('API error', error instanceof Error ? error.message : 'unknown');
    res.status(500).json({ message: '门店暂时忙不过来，请稍后重试' });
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
  @Post('avatar/:uid') async avatar(@Param('uid') u: string, @Body() b: unknown) {
    const body = z
      .object({ data: z.string().min(32).max(4_000_000) })
      .strict()
      .parse(b);
    const matched = /^data:image\/(png|jpe?g|webp);base64,([A-Za-z0-9+/=]+)$/.exec(body.data);
    if (!matched) throw new HttpException('图片格式不支持', 400);
    const ext = matched[1] === 'png' ? 'png' : matched[1] === 'webp' ? 'webp' : 'jpg';
    const file = `${u.replace(/[^A-Za-z0-9-]/g, '')}.${ext}`;
    const buffer = Buffer.from(matched[2], 'base64');
    if (buffer.length > 3_000_000) throw new HttpException('图片太大了', 400);
    await writeFile(resolve(uploads, file), buffer);
    return service.setAvatar(u, `/couple/uploads/${file}?v=${Date.now()}`);
  }
  @Post('claim/:uid') claim(@Param('uid') u: string) {
    return service.claim(u);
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
app.use(express.json({ limit: '4mb' }));
app.useGlobalFilters(new Errors());
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.path.startsWith('/couple/api')) res.setHeader('Cache-Control', 'no-store');
  next();
});
const web = resolve('dist/web');
app.use('/couple/uploads', express.static(uploads, { maxAge: '7d' }));
app.use('/couple', express.static(web));
app.use((req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (
    req.method === 'GET' &&
    req.path.startsWith('/couple/') &&
    !req.path.startsWith('/couple/api/') &&
    !req.path.startsWith('/couple/uploads/')
  )
    res.sendFile(resolve(web, 'index.html'));
  else next();
});
await app.listen(Number(process.env.PORT) || 3100, '0.0.0.0');
console.log(`茶颜小馆：http://localhost:${process.env.PORT || 3100}/couple/ · 后台 /couple/admin/`);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, async () => {
    await app.close();
    await db.close();
    process.exit(0);
  });
