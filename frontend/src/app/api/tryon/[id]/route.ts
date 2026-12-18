// Status of a photoreal try-on job; returns the dressed picture when it's ready.
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: { id: string } }) {
  const key = process.env.FASHN_API_KEY;
  if (!key) return NextResponse.json({ error: 'Photoreal try-on is not switched on.' }, { status: 503 });
  if (!/^[A-Za-z0-9_-]{6,80}$/.test(params.id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 });
  const r = await fetch(`${process.env.FASHN_API_URL || 'https://api.fashn.ai/v1'}/status/${params.id}`, { headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' }).catch(() => null);
  const j = r && (await r.json().catch(() => null));
  if (!r?.ok || !j) return NextResponse.json({ status: 'failed', error: 'The try-on service did not answer.' }, { status: 502 });
  if (j.status === 'completed') {
    const out = Array.isArray(j.output) ? j.output[0] : null;
    if (typeof out !== 'string') return NextResponse.json({ status: 'failed', error: 'No picture came back.' });
    return NextResponse.json({ status: 'completed', image: out.startsWith('data:') || out.startsWith('http') ? out : `data:image/jpeg;base64,${out}` });
  }
  if (j.status === 'failed') {
    const name = j.error?.name as string | undefined;
    return NextResponse.json({ status: 'failed', error: name === 'PoseError' ? 'We could not see your pose clearly in this picture.' : j.error?.message || 'This try-on failed.' });
  }
  return NextResponse.json({ status: 'working' });
}
