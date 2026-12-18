// Photoreal try-on: dresses a shopper's scan picture in one of our garments with FASHN (fashn.ai). The key stays on the
// server. Pictures go as data, not links: FASHN deletes its copy when the job ends, returns the result as data rather
// than hosting it, and does not train on it. Set FASHN_API_KEY in the hosting environment to switch this on.
import { NextRequest, NextResponse } from 'next/server';
import { API, imgUrl } from '@/lib/api';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const FASHN = process.env.FASHN_API_URL || 'https://api.fashn.ai/v1'; // overridable for testing
const MAX = 4_000_000; // characters of image data, under the host's 4.5 MB request limit

// A rough per-visitor brake, so the endpoint can't be used to run up the bill. Per server instance.
const seen = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now(), list = (seen.get(ip) ?? []).filter((t) => now - t < 3600_000);
  list.push(now); seen.set(ip, list);
  if (seen.size > 5000) seen.clear();
  return list.length > 60; // about 3 full 360 outfits an hour
}

export async function GET() {
  return NextResponse.json({ enabled: !!process.env.FASHN_API_KEY });
}

export async function POST(req: NextRequest) {
  const key = process.env.FASHN_API_KEY;
  if (!key) return NextResponse.json({ error: 'Photoreal try-on is not switched on.' }, { status: 503 });
  const origin = req.headers.get('origin');
  if (origin && new URL(origin).host !== req.headers.get('host')) return NextResponse.json({ error: 'Not allowed.' }, { status: 403 });
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';
  if (tooMany(ip)) return NextResponse.json({ error: 'Too many try-ons for now. Try again in an hour.' }, { status: 429 });

  let body: { image?: string; product?: string; category?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Bad request.' }, { status: 400 }); }
  const { image, product, category } = body;
  if (typeof image !== 'string' || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image) || image.length > MAX) return NextResponse.json({ error: 'That picture could not be used.' }, { status: 400 });
  if (typeof product !== 'string' || !/^[a-z0-9-]{1,80}$/.test(product) || (category !== 'tops' && category !== 'bottoms')) return NextResponse.json({ error: 'Bad request.' }, { status: 400 });

  // The garment comes from our own catalogue, never from the caller.
  let garment: string;
  try {
    const p = await fetch(`${API}/products/${product}`, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null));
    const src = imgUrl(p?.imageUrl); if (!src) throw new Error('no image');
    const url = new URL(src, req.nextUrl.origin), g = await fetch(url, { cache: 'no-store' });
    if (!g.ok) throw new Error('garment fetch');
    const type = g.headers.get('content-type')?.split(';')[0] || 'image/jpeg';
    garment = `data:${type};base64,${Buffer.from(await g.arrayBuffer()).toString('base64')}`;
  } catch { return NextResponse.json({ error: 'That garment is not available for try-on.' }, { status: 404 }); }

  const r = await fetch(`${FASHN}/run`, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model_name: 'tryon-v1.6', inputs: { model_image: image, garment_image: garment, category, garment_photo_type: 'auto', mode: 'quality', output_format: 'jpeg', return_base64: true, moderation_level: 'permissive' } }),
  }).catch(() => null);
  const j = r && (await r.json().catch(() => null));
  if (!r?.ok || !j?.id) return NextResponse.json({ error: j?.error?.message || j?.message || 'The try-on service is busy. Try again shortly.' }, { status: 502 });
  return NextResponse.json({ id: j.id });
}
