import { NextResponse } from 'next/server';
import { getStrapiBaseUrl } from '@/lib/api';

const DOCUMENT_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const STRAPI_URL = getStrapiBaseUrl();

export async function POST(request) {
  try {
    let body;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const documentId = typeof body?.documentId === 'string' ? body.documentId.trim() : '';
    if (!DOCUMENT_ID_REGEX.test(documentId)) {
      return NextResponse.json({ success: false }, { status: 400 });
    }

    const headers = { 'Content-Type': 'application/json' };
    const userAgent = request.headers.get('user-agent');
    if (userAgent) headers['User-Agent'] = userAgent;
    const forwardedFor = request.headers.get('x-forwarded-for');
    if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;

    await fetch(`${STRAPI_URL}/api/products/${encodeURIComponent(documentId)}/view`, {
      method: 'POST',
      headers,
      cache: 'no-store',
    }).catch(() => {});

    return NextResponse.json({ success: true }, { status: 200 });
  } catch {
    return NextResponse.json({ success: true }, { status: 200 });
  }
}
