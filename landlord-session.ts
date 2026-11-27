import type { Config, Context } from '@netlify/edge-functions';
import { getUser } from '@netlify/identity';
import { landlordSessionHeader, type LandlordSession } from '../lib/landlord-session.ts';

export const config: Config = { path: '/api/*', onError: 'fail' };

export default async function landlordSession(request: Request, context: Context) {
  const path = new URL(request.url).pathname.replace(/\/$/, '');
  const protectedRoute = (request.method === 'GET' && path === '/api/my/properties') ||
    (request.method === 'POST' && path === '/api/properties') ||
    (request.method === 'PUT' && /^\/api\/properties\/[1-9]\d{0,9}$/.test(path));
  if (!protectedRoute && !request.headers.has(landlordSessionHeader)) return;

  const headers = new Headers(request.headers);
  headers.delete(landlordSessionHeader);
  if (protectedRoute) {
    const user = await getUser();
    if (!user?.id || !user.email) {
      return Response.json({ error: 'Please sign in to manage your listings.' }, {
        status: 401,
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    const name = user.name?.replaceAll('\0', '').trim().slice(0, 150) || 'the landlord';
    const session: LandlordSession = { id: user.id, email: user.email, name };
    headers.set(landlordSessionHeader, encodeURIComponent(JSON.stringify(session)));
  }
  return context.next(new Request(request, { headers }));
}
