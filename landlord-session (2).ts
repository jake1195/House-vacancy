export const landlordSessionHeader = 'x-house-vacancy-landlord';

export interface LandlordSession {
  id: string;
  email: string;
  name: string;
}

export function readLandlordSession(request: Request): LandlordSession | null {
  const header = request.headers.get(landlordSessionHeader);
  if (!header) return null;
  try {
    const session = JSON.parse(decodeURIComponent(header));
    if (typeof session?.id === 'string' && session.id &&
        typeof session.email === 'string' && session.email && typeof session.name === 'string') {
      return { id: session.id, email: session.email, name: session.name };
    }
  } catch {
    return null;
  }
  return null;
}
