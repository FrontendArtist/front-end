import { NextResponse } from 'next/server';
import { maintenanceHoldResponse } from './lib/maintenanceGate';

export function proxy(req) {
  const hold = maintenanceHoldResponse(req.nextUrl.pathname);
  if (hold) {
    return new NextResponse(hold.html, {
      status: hold.status,
      headers: hold.headers,
    });
  }

  const url = req.nextUrl.clone();
  const { pathname, searchParams } = url;

  // Redirect /products?category=...&sub=... → /products/... (preserve sort/page)
  if (pathname === '/products') {
    const category = searchParams.get('category');
    const sub = searchParams.get('sub');

    if (category || sub) {
      const sort = searchParams.get('sort') || undefined;
      const page = searchParams.get('page') || undefined;

      const nextUrl = req.nextUrl.clone();
      nextUrl.pathname = '/products';
      if (category) nextUrl.pathname += `/${category}`;
      if (category && sub) nextUrl.pathname += `/${sub}`;
      nextUrl.searchParams.delete('category');
      nextUrl.searchParams.delete('sub');
      if (sort) nextUrl.searchParams.set('sort', sort);
      if (page) nextUrl.searchParams.set('page', page);

      return NextResponse.redirect(nextUrl, { status: 301 });
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff|woff2|ttf)$).*)',
  ],
};
