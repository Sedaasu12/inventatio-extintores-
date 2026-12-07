import { ValidationPipe, type INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import type { Express, NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import type { AppEnv } from './config/env';

const HSTS_MAX_AGE_SECONDS = 15_552_000; // 180 días.

/**
 * Aplica el endurecimiento HTTP común a `main.ts` y a las pruebas E2E.
 *
 * - Helmet: cabeceras de seguridad en todas las respuestas.
 * - HSTS y redirección a HTTPS solo cuando `forceHttps` está activo (producción).
 * - `trust proxy` para que `req.secure` reconozca el TLS terminado en el proxy.
 * - CORS restringido a `CORS_ORIGINS`, con credenciales para la cookie de refresh.
 */
export function configureApp(app: INestApplication, env: AppEnv): void {
  app.setGlobalPrefix('api/v1');
  const instance = app.getHttpAdapter().getInstance() as Express;
  applySecurity(instance, env);
  app.use(cookieParser());
  app.enableCors({
    origin: env.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Request-Id',
    ],
    exposedHeaders: ['X-Request-Id', 'Retry-After', 'Idempotent-Replay'],
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: 422,
    }),
  );
}

export function applySecurity(app: Express, env: AppEnv): void {
  if (env.trustProxyHops > 0) {
    app.set('trust proxy', env.trustProxyHops);
  }

  app.use(
    helmet({
      contentSecurityPolicy:
        env.nodeEnv === 'production'
          ? {
              useDefaults: false,
              directives: {
                defaultSrc: ["'none'"],
                baseUri: ["'self'"],
                connectSrc: ["'self'"],
                fontSrc: ["'self'", 'data:'],
                formAction: ["'self'"],
                frameAncestors: ["'none'"],
                imgSrc: ["'self'", 'data:'],
                objectSrc: ["'none'"],
                scriptSrc: ["'self'", "'unsafe-inline'"],
                scriptSrcAttr: ["'none'"],
                styleSrc: ["'self'", "'unsafe-inline'"],
                upgradeInsecureRequests: [],
              },
            }
          : false,
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: env.forceHttps
        ? {
            maxAge: HSTS_MAX_AGE_SECONDS,
            includeSubDomains: true,
          }
        : false,
    }),
  );

  if (env.forceHttps) {
    app.use(createHttpsRedirectMiddleware(env));
  }
}

/**
 * T-SEC-16: rechaza el tráfico HTTP redirigiendo (308) al origen HTTPS
 * canónico. Si no se configura `PUBLIC_ORIGIN`, usa el `Host` de la petición;
 * el proxy debe validarlo para evitar redirecciones abiertas.
 */
export function createHttpsRedirectMiddleware(env: AppEnv) {
  return (request: Request, response: Response, next: NextFunction): void => {
    if (request.secure) {
      next();
      return;
    }

    const host = request.headers.host;
    const base =
      env.publicOrigin ?? (host === undefined ? null : `https://${host}`);
    if (base === null) {
      response.status(400).send('Bad Request');
      return;
    }

    let target: string;
    try {
      target = new URL(request.originalUrl, base).toString();
    } catch {
      response.status(400).send('Bad Request');
      return;
    }

    response.redirect(308, target);
  };
}
