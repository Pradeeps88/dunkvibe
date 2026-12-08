import { createApp } from './app.factory';

async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT ?? 4100);
  await app.listen(port);
  console.log(`DUNK VIBES API running on http://localhost:${port}/api`);
}
bootstrap();
