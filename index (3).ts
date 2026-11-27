import { randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import type { Config, Context } from '@netlify/server';
import { and, asc, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { database } from '../../db/index.js';
import { listingStatus, properties, propertyType } from '../../db/schema.js';
import { readLandlordSession } from '../lib/landlord-session.ts';

export const config: Config = { path: '/api/*' };

const photoLimit = 2 * 1024 * 1024;
const bodyLimit = 14 * 1024 * 1024;
const photoPath = (key: string) => `/api/photos/${key}`;
const photoStore = () => getStore({ name: 'listing-photos', consistency: 'strong' });
const json = (data: unknown, status = 200) => Response.json(data, {
  status,
  headers: { 'Cache-Control': 'no-store' },
});

class RequestError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Listing = typeof properties.$inferSelect;

function summary(listing: Listing) {
  return {
    id: listing.id,
    title: listing.title,
    rent_amount: listing.rentAmount,
    property_type: listing.propertyType,
    bedrooms: listing.bedrooms,
    location_name: listing.locationName,
    latitude: listing.latitude,
    longitude: listing.longitude,
    status: listing.status,
    photo: listing.photoKeys.length ? photoPath(listing.photoKeys[0]) : null,
    demo: listing.ownerId === null,
  };
}

function numeric(value: unknown) {
  return typeof value === 'number' ? value :
    typeof value === 'string' && value.trim() ? Number(value) : NaN;
}

function numberInRange(value: unknown, min: number, max: number, message: string) {
  const number = numeric(value);
  if (!Number.isFinite(number) || number < min || number > max) throw new RequestError(400, message);
  return number;
}

function validChoice<const Choices extends readonly string[]>(value: unknown, choices: Choices, message: string): Choices[number] {
  if (typeof value !== 'string' || !choices.includes(value)) throw new RequestError(400, message);
  return value;
}

function listingText(value: unknown, max: number, label: string, required = true) {
  const text = typeof value === 'string' ? value.trim() : '';
  if ((required && !text) || text.length > max || text.includes('\0')) {
    throw new RequestError(400, `${label} ${required ? 'is required and ' : ''}must be at most ${max} characters.`);
  }
  return text;
}

function rent(value: unknown) {
  return numberInRange(value, 0.01, 10_000_000, 'Rent must be between KSh 0.01 and KSh 10,000,000.');
}

function coordinates(lat: unknown, lng: unknown) {
  return {
    latitude: numberInRange(lat, -90, 90, 'Pick a valid location on the map.'),
    longitude: numberInRange(lng, -180, 180, 'Pick a valid location on the map.'),
  };
}

async function search(params: URLSearchParams) {
  const filters = [eq(properties.status, 'available')];
  const maxRent = params.get('max_rent');
  const minRent = params.get('min_rent');
  const bedrooms = params.get('bedrooms');
  const type = params.get('type');
  if (maxRent) filters.push(lte(properties.rentAmount, numberInRange(maxRent, 0, 10_000_000, 'Enter a valid maximum rent.')));
  if (minRent) filters.push(gte(properties.rentAmount, numberInRange(minRent, 0, 10_000_000, 'Enter a valid minimum rent.')));
  if (bedrooms) filters.push(gte(properties.bedrooms, numberInRange(bedrooms, 0, 20, 'Enter a valid bedroom count.')));
  if (type) filters.push(eq(properties.propertyType, validChoice(type, propertyType.enumValues, 'Choose a valid property type.')));

  if (params.has('lat') || params.has('lng')) {
    const { latitude, longitude } = coordinates(params.get('lat'), params.get('lng'));
    const radius = numeric(params.get('radius') ?? '5');
    if (![1, 5, 10].includes(radius)) throw new RequestError(400, 'Radius must be 1, 5 or 10 km.');
    const distance = sql<number>`6371 * 2 * asin(sqrt(least(1,
      power(sin(radians(${properties.latitude} - ${latitude}) / 2), 2) +
      cos(radians(${latitude})) * cos(radians(${properties.latitude})) *
      power(sin(radians(${properties.longitude} - ${longitude}) / 2), 2)
    )))`;
    const rows = await database().select({ listing: properties, distance }).from(properties)
      .where(and(...filters, lte(distance, radius))).orderBy(asc(distance), desc(properties.id)).limit(200);
    return json({ count: rows.length, properties: rows.map(({ listing, distance }) => ({
      ...summary(listing), distance_km: Math.round(distance * 100) / 100,
    })) });
  }

  const rows = await database().select().from(properties).where(and(...filters))
    .orderBy(desc(properties.createdAt), desc(properties.id)).limit(200);
  return json({ count: rows.length, properties: rows.map(summary) });
}

function signedInUser(request: Request) {
  const user = readLandlordSession(request);
  if (!user) throw new RequestError(401, 'Please sign in to manage your listings.');
  if (request.method !== 'GET' && request.headers.get('origin') !== new URL(request.url).origin) {
    throw new RequestError(403, 'Open the landlord portal to make changes.');
  }
  return user;
}

async function readJson(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json' || !request.body) {
    throw new RequestError(400, 'Send listing details as JSON.');
  }
  if (Number(request.headers.get('content-length')) > bodyLimit) throw new RequestError(413, 'The listing and photos are too large.');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) {
        void reader.cancel().catch(() => {});
        throw new RequestError(413, 'The listing and photos are too large.');
      }
      chunks.push(value);
    }
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch (error) {
    if (error instanceof RequestError) throw error;
  } finally {
    reader.releaseLock();
  }
  throw new RequestError(400, 'The listing request contains invalid JSON.');
}

function decodePhotos(value: unknown) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 5) throw new RequestError(400, 'Choose at most 5 photos.');
  return value.map((photo) => {
    const match = typeof photo === 'string' && /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(photo);
    const bytes = match && Buffer.from(match[2], 'base64');
    const png = match && match[1] === 'png';
    const signature = png ? Buffer.from('89504e470d0a1a0a', 'hex') : Buffer.from('ffd8ff', 'hex');
    if (!bytes || bytes.length > photoLimit || !bytes.subarray(0, signature.length).equals(signature)) {
      throw new RequestError(400, 'Choose JPEG or PNG photos no larger than 2 MB each.');
    }
    return { key: `${randomUUID()}.${png ? 'png' : 'jpg'}`, bytes };
  });
}

async function createListing(request: Request) {
  const user = signedInUser(request);
  const body = await readJson(request);
  const bedrooms = numberInRange(body.bedrooms ?? 1, 0, 20, 'Enter a valid bedroom count.');
  if (!Number.isInteger(bedrooms)) throw new RequestError(400, 'Bedrooms must be a whole number.');
  const listing: typeof properties.$inferInsert = {
    ownerId: user.id,
    landlordName: user.name,
    landlordEmail: user.email,
    title: listingText(body.title, 150, 'Title'),
    description: listingText(body.description, 2000, 'Description'),
    rentAmount: rent(body.rent_amount),
    propertyType: validChoice(body.property_type ?? 'apartment', propertyType.enumValues, 'Choose a valid property type.'),
    bedrooms,
    locationName: listingText(body.location_name, 150, 'Area name', false),
    contactPhone: listingText(body.contact_phone, 30, 'Contact phone'),
    ...coordinates(body.latitude, body.longitude),
  };
  const photos = decodePhotos(body.photos);
  const store = photos.length ? photoStore() : null;
  const savedKeys: string[] = [];
  try {
    if (store) {
      const uploads = await Promise.allSettled(photos.map(async ({ key, bytes }) => {
        await store.set(key, new Blob([Uint8Array.from(bytes)]));
        savedKeys.push(key);
      }));
      if (uploads.some(({ status }) => status === 'rejected')) throw new Error('Photo upload failed');
    }
    const [created] = await database().insert(properties).values({ ...listing, photoKeys: photos.map(({ key }) => key) })
      .returning({ id: properties.id });
    return json({ id: created.id, message: 'Listing published.' }, 201);
  } catch (error) {
    if (store) await Promise.allSettled(savedKeys.map((key) => store.delete(key)));
    throw error;
  }
}

async function updateListing(request: Request, id: number) {
  const user = signedInUser(request);
  const body = await readJson(request);
  const update: { status?: Listing['status']; rentAmount?: number } = {};
  if ('status' in body) update.status = validChoice(body.status, listingStatus.enumValues, 'Choose a valid listing status.');
  if ('rent_amount' in body) update.rentAmount = rent(body.rent_amount);
  if (!Object.keys(update).length) throw new RequestError(400, 'Select a new rent or availability status.');
  const [updated] = await database().update(properties).set(update)
    .where(and(eq(properties.id, id), eq(properties.ownerId, user.id))).returning({ id: properties.id });
  if (!updated) throw new RequestError(404, 'Listing not found in your account.');
  return json({ message: 'Listing updated.' });
}

async function details(id: number) {
  const [listing] = await database().select().from(properties)
    .where(and(eq(properties.id, id), eq(properties.status, 'available')));
  if (!listing) throw new RequestError(404, 'This listing is no longer available.');
  return json({
    ...summary(listing),
    description: listing.description,
    contact_phone: listing.contactPhone,
    landlord_name: listing.landlordName,
    landlord_email: listing.landlordEmail,
    photos: listing.photoKeys.map(photoPath),
  });
}

async function photo(key: string) {
  const [listing] = await database().select({ id: properties.id }).from(properties)
    .where(and(eq(properties.status, 'available'), sql`${properties.photoKeys} @> ${JSON.stringify([key])}::jsonb`)).limit(1);
  if (!listing) throw new RequestError(404, 'Photo not found.');
  const image = await photoStore().get(key, { type: 'stream' });
  if (!image) throw new RequestError(404, 'Photo not found.');
  return new Response(image, { headers: {
    'Content-Type': key.endsWith('.png') ? 'image/png' : 'image/jpeg',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  } });
}

export default async function handler(request: Request, context: Context) {
  const { pathname, searchParams } = new URL(request.url);
  const path = pathname.replace(/\/$/, '');
  const method = request.method;
  try {
    if (path === '/api/properties' && method === 'GET') return await search(searchParams);
    if (path === '/api/properties' && method === 'POST') return await createListing(request);
    if (path === '/api/my/properties' && method === 'GET') {
      const user = signedInUser(request);
      const rows = await database().select().from(properties).where(eq(properties.ownerId, user.id))
        .orderBy(desc(properties.createdAt), desc(properties.id));
      return json({ properties: rows.map(summary) });
    }
    const listing = /^\/api\/properties\/([1-9]\d{0,9})$/.exec(path);
    if (listing && Number(listing[1]) <= 2_147_483_647) {
      if (method === 'GET') return await details(Number(listing[1]));
      if (method === 'PUT') return await updateListing(request, Number(listing[1]));
    }
    const image = /^\/api\/photos\/([a-f\d-]{36}\.(?:jpg|png))$/.exec(path);
    if (image && method === 'GET') return await photo(image[1]);
    throw new RequestError(404, 'This rental endpoint was not found.');
  } catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    console.error('Rental API error', context.requestId, error instanceof Error ? error.name : 'UnknownError');
    return json({ error: 'The rental service is temporarily unavailable. Please try again shortly.' }, 503);
  }
}
