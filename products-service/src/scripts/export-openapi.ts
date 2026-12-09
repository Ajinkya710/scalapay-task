import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { createOpenApiDocument } from '../app.setup.js';

/**
 * Writes the API contract to docs/api/openapi.json (`npm run openapi:export`).
 * Runs from the build, so the Swagger compiler plugin's metadata is included.
 * `preview: true` builds the module graph without instantiating providers:
 * no database connection is needed.
 */
const target = resolve('docs/api/openapi.json');

const app = await NestFactory.create(AppModule, {
  preview: true,
  logger: ['error'], // skips the expected "running in PREVIEW mode" warning
});
const document = createOpenApiDocument(app);

await mkdir(dirname(target), { recursive: true });
await writeFile(target, `${JSON.stringify(document, null, 2)}\n`);
console.log(`OpenAPI document written to ${target}`);
