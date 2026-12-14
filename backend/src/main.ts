import { createApp } from './app.factory';
import { AgentStreamGateway } from './recovery/agentstream.gateway';

async function bootstrap() {
  const app = await createApp();
  const port = Number(process.env.PORT ?? 4100);
  await app.listen(port);
  app.get(AgentStreamGateway).attach(app.getHttpServer());
  console.log(`DUNK VIBES API running on http://localhost:${port}/api`);
}
bootstrap();
