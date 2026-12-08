import type { IncomingMessage, ServerResponse } from 'http';
import { createApp } from './app.factory';

// Vercel serverless entry: build the Nest app once per warm instance and reuse it.
let handler: ((req: IncomingMessage, res: ServerResponse) => void) | undefined;

export default async function (req: IncomingMessage, res: ServerResponse) {
  if (!handler) {
    const app = await createApp();
    await app.init();
    handler = app.getHttpAdapter().getInstance();
  }
  return handler!(req, res);
}
