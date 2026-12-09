import { ValidationPipe, type INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';
import { SequelizeExceptionFilter } from './common/filters/sequelize-exception.filter.js';

/**
 * Everything main.ts applies to the app besides listening. The e2e tests call
 * it too, so they exercise the same pipes, filters and Swagger setup.
 */
export function configureApp(app: INestApplication): void {
  // class-validator / class-transformer on every incoming DTO.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true, // strip properties without validation decorators
      forbidNonWhitelisted: true, // ...and reject the request if any were sent
      transform: true, // turn payloads into DTO class instances
    }),
  );
  // Database errors → 503 (transient) or a generic 500 (A6).
  app.useGlobalFilters(new SequelizeExceptionFilter());

  // UI at /docs, JSON spec at /docs-json
  SwaggerModule.setup('docs', app, () => createOpenApiDocument(app));
}

/** The OpenAPI document, also written to docs/api/openapi.json by `npm run openapi:export`. */
export function createOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Products Service')
    .setDescription(
      'Products API: create, list (paginated), update stock and soft-delete products.',
    )
    .setVersion('1.0')
    .build();
  return SwaggerModule.createDocument(app, config);
}
