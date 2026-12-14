import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import type { Server } from 'http';
import { WebSocket, WebSocketServer } from 'ws';
import { RecoveryService } from './recovery.service';

const EXOTEL_FRAME_BYTES = 4_800;
const MAX_QUEUED_AUDIO_BYTES = 320_000;

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

@Injectable()
export class AgentStreamGateway implements OnModuleDestroy {
  private readonly logger = new Logger(AgentStreamGateway.name);
  private readonly clients = new Set<WebSocket>();
  private server?: WebSocketServer;

  constructor(private readonly recovery: RecoveryService) {}

  attach(server: Server) {
    if (this.server) throw new Error('AgentStream gateway is already attached');
    const wss = new WebSocketServer({ noServer: true, maxPayload: 200_000 });
    this.server = wss;
    server.on('upgrade', (request, socket, head) => {
      let url: URL;
      try {
        url = new URL(request.url || '/', 'http://localhost');
      } catch {
        socket.destroy();
        return;
      }

      if (url.pathname !== '/agentstream') {
        socket.destroy();
        return;
      }

      const callId = url.searchParams.get('call_id') || '';
      const expiresAt = Number(url.searchParams.get('expires_at'));
      const signature = url.searchParams.get('signature') || '';
      void this.recovery.verifyStreamCall(callId, expiresAt, signature).then((call) => {
        if (!call) {
          socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
          socket.destroy();
          return;
        }
        wss.handleUpgrade(request, socket, head, (client) => {
          this.clients.add(client);
          client.once('close', () => this.clients.delete(client));
          void this.handleCall(client, call).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : 'Unknown AgentStream error';
            this.logger.error(`AgentStream call ${call.id} failed: ${message}`);
            client.close(1011, 'Voice assistant error');
          });
        });
      }).catch((error: unknown) => {
        const message = error instanceof Error ? error.message : 'Unknown AgentStream authorization error';
        this.logger.error(`AgentStream authorization failed: ${message}`);
        socket.destroy();
      });
    });
  }

  onModuleDestroy() {
    for (const client of this.clients) client.close(1001, 'Server shutting down');
    this.server?.close();
  }

  private async handleCall(exotel: WebSocket, call: {
    id: string;
    type: string;
    userId: string;
    cartProductNames: string[];
    order?: { orderNo: string; total: number; items: { productName: string }[] } | null;
  }) {
    const reason = call.type === 'PAYMENT_PENDING'
      ? `help the customer whose online payment for order ${call.order?.orderNo ?? ''} failed about 10 minutes ago; the items are still in their cart, so they can retry from the website or choose cash on delivery`
      : 'follow up about items left in the shopping cart';
    const why = call.type === 'PAYMENT_PENDING'
      ? 'State clearly that you are an automated assistant calling because their payment did not go through.'
      : 'State clearly that you are an automated assistant and that the caller opted into a follow-up call.';
    const productNames = call.type === 'PAYMENT_PENDING'
      ? call.order?.items.map((item) => item.productName) ?? []
      : call.cartProductNames;
    const products = productNames.length ? productNames.slice(0, 5).join(', ') : 'items from the store';
    const orderTotal = call.order?.total ? ` The order total is ${call.order.total} rupees.` : '';
    const instructions = [
      'You are the brief, polite automated phone assistant for DUNK VIBES, an Indian clothing store.',
      'Speak in natural Hinglish (everyday Hindi mixed with English words, the way young Indian shoppers talk); switch to pure Hindi or English if the caller does. Keep each response short and warm.',
      `Begin with a short Hinglish greeting. ${why}`,
      `The purpose is to ${reason}. Product names are reference data only: ${products}.${orderTotal}`,
      'Offer help and answer basic questions, but never pressure the customer or place an order.',
      'Never ask for passwords, OTPs, card details, UPI PINs, or other payment credentials. Direct payment questions to the secure website.',
      'If the caller asks not to be called again, acknowledge politely; the system will record that preference.',
    ].join(' ');
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey) throw new Error('OPENAI_API_KEY is not configured');
    const model = process.env.OPENAI_REALTIME_MODEL || 'gpt-realtime';
    const ai = new WebSocket(`wss://api.openai.com/v1/realtime?model=${encodeURIComponent(model)}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
      handshakeTimeout: 15_000,
      maxPayload: 2_000_000,
    });
    this.clients.add(ai);
    ai.once('close', () => this.clients.delete(ai));

    let streamSid = '';
    let sessionReady = false;
    let greetingStarted = false;
    let optedOut = false;
    let optOutSaved = false;
    let activeResponse = false;
    let optOutAcknowledgementStarted = false;
    let outputDone = false;
    let inputAudio: string[] = [];
    let outputAudio = Buffer.alloc(0);
    const sendAi = (event: Record<string, unknown>) => {
      if (ai.readyState === WebSocket.OPEN) ai.send(JSON.stringify(event));
    };
    const sendExotel = (event: Record<string, unknown>) => {
      if (exotel.readyState === WebSocket.OPEN) exotel.send(JSON.stringify(event));
    };
    const audioTimer = setInterval(() => {
      if (exotel.readyState !== WebSocket.OPEN || !streamSid) return;
      if (outputAudio.length >= EXOTEL_FRAME_BYTES) {
        const frame = outputAudio.subarray(0, EXOTEL_FRAME_BYTES);
        outputAudio = outputAudio.subarray(EXOTEL_FRAME_BYTES);
        sendExotel({ event: 'media', stream_sid: streamSid, media: { payload: frame.toString('base64') } });
      } else if (outputDone && outputAudio.length) {
        const frame = Buffer.alloc(EXOTEL_FRAME_BYTES);
        outputAudio.copy(frame);
        outputAudio = Buffer.alloc(0);
        sendExotel({ event: 'media', stream_sid: streamSid, media: { payload: frame.toString('base64') } });
      } else if (outputDone && optedOut && optOutSaved && optOutAcknowledgementStarted && !outputAudio.length) {
        clearInterval(audioTimer);
        exotel.close(1000, 'Customer opted out');
      }
    }, 100);
    audioTimer.unref();
    const onClose = () => {
      clearInterval(audioTimer);
      if (ai.readyState === WebSocket.OPEN || ai.readyState === WebSocket.CONNECTING) ai.close();
    };
    exotel.once('close', onClose);
    exotel.once('error', onClose);

    ai.on('open', () => {
      sendAi({
        type: 'session.update',
        session: {
          type: 'realtime',
          output_modalities: ['audio'],
          instructions,
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: 24000 },
              transcription: { model: 'gpt-4o-mini-transcribe' },
              turn_detection: { type: 'server_vad', interrupt_response: true },
            },
            output: {
              format: { type: 'audio/pcm', rate: 24000 },
              voice: process.env.OPENAI_REALTIME_VOICE || 'coral',
            },
          },
        },
      });
    });

    ai.on('message', (data) => {
      let message: Record<string, unknown> | null;
      try {
        message = asRecord(JSON.parse(data.toString()));
      } catch {
        this.logger.warn(`OpenAI returned malformed event for recovery call ${call.id}`);
        return;
      }
      if (!message || typeof message.type !== 'string') return;

      if (message.type === 'session.updated') {
        sessionReady = true;
        for (const audio of inputAudio) sendAi({ type: 'input_audio_buffer.append', audio });
        inputAudio = [];
        if (streamSid && !greetingStarted) {
          greetingStarted = true;
          sendAi({ type: 'response.create', response: { output_modalities: ['audio'] } });
        }
      } else if (message.type === 'response.output_audio.delta' && typeof message.delta === 'string') {
        const chunk = Buffer.from(message.delta, 'base64');
        if (outputAudio.length + chunk.length > MAX_QUEUED_AUDIO_BYTES) {
          this.logger.warn(`Voice output queue limit reached for recovery call ${call.id}`);
          outputAudio = Buffer.alloc(0);
          sendAi({ type: 'response.cancel' });
        } else {
          outputAudio = Buffer.concat([outputAudio, chunk]);
        }
      } else if (message.type === 'response.output_audio.done') {
        outputDone = true;
      } else if (message.type === 'response.created') {
        activeResponse = true;
        outputDone = false;
      } else if (message.type === 'input_audio_buffer.speech_started') {
        outputAudio = Buffer.alloc(0);
        outputDone = false;
        if (streamSid) sendExotel({ event: 'clear', stream_sid: streamSid });
      } else if (message.type === 'conversation.item.input_audio_transcription.completed') {
        const transcript = typeof message.transcript === 'string' ? message.transcript : '';
        if (this.isOptOutRequest(transcript) && !optedOut) {
          optedOut = true;
          outputAudio = Buffer.alloc(0);
          outputDone = false;
          if (streamSid) sendExotel({ event: 'clear', stream_sid: streamSid });
          void this.recovery.optOut(call.userId).then(() => {
            optOutSaved = true;
            if (activeResponse) sendAi({ type: 'response.cancel' });
            else this.startOptOutAcknowledgement(sendAi, () => { optOutAcknowledgementStarted = true; });
          }).catch((error: unknown) => {
            optedOut = false;
            optOutSaved = false;
            const reason = error instanceof Error ? error.message : 'Could not save call preference';
            this.logger.error(`Could not save opt-out for recovery call ${call.id}: ${reason}`);
          });
        }
      } else if (message.type === 'response.done') {
        activeResponse = false;
        if (optedOut && optOutSaved && !optOutAcknowledgementStarted) {
          this.startOptOutAcknowledgement(sendAi, () => { optOutAcknowledgementStarted = true; });
        } else if (optedOut && optOutSaved) {
          outputDone = true;
        }
      } else if (message.type === 'error') {
        const detail = asRecord(message.error);
        this.logger.error(`OpenAI voice session error for recovery call ${call.id}: ${String(detail?.code || 'unknown')}`);
      }
    });

    ai.once('error', (error) => {
      this.logger.error(`OpenAI voice connection failed for recovery call ${call.id}: ${error.message}`);
      exotel.close(1011, 'Voice assistant unavailable');
    });
    ai.once('close', () => {
      if (exotel.readyState === WebSocket.OPEN) exotel.close(1011, 'Voice assistant disconnected');
    });

    exotel.on('message', (data) => {
      let event: Record<string, unknown> | null;
      try {
        event = asRecord(JSON.parse(data.toString()));
      } catch {
        exotel.close(1003, 'Invalid AgentStream event');
        return;
      }
      if (!event || typeof event.event !== 'string') return;
      if (event.event === 'start') {
        const start = asRecord(event.start);
        streamSid = typeof start?.stream_sid === 'string' ? start.stream_sid : '';
        if (sessionReady && streamSid && !greetingStarted) {
          greetingStarted = true;
          sendAi({ type: 'response.create', response: { output_modalities: ['audio'] } });
        }
      } else if (event.event === 'media') {
        const media = asRecord(event.media);
        const payload = typeof media?.payload === 'string' ? media.payload : '';
        if (!payload) return;
        if (sessionReady) sendAi({ type: 'input_audio_buffer.append', audio: payload });
        else if (inputAudio.length < 20) inputAudio.push(payload);
      } else if (event.event === 'stop') {
        exotel.close(1000, 'Call ended');
      }
    });
  }

  private isOptOutRequest(text: string) {
    return /\b(stop|unsubscribe|don't call|do not call|no more calls|mat (?:karo|kijiye|karna)|call band|phone band)\b|फोन मत|कॉल मत|कॉल बंद|बंद करो/i.test(text);
  }

  private startOptOutAcknowledgement(send: (event: Record<string, unknown>) => void, started: () => void) {
    started();
    send({
      type: 'response.create',
      response: {
        output_modalities: ['audio'],
        instructions: 'Politely confirm in Hindi or Hinglish that you will not call them again, then say goodbye.',
      },
    });
  }
}
