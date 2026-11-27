import { doublePrecision, index, integer, jsonb, pgEnum, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const propertyType = pgEnum('property_type', ['bedsitter', 'studio', 'apartment', 'maisonette', 'bungalow', 'other']);
export const listingStatus = pgEnum('listing_status', ['available', 'unavailable', 'rented']);

export const properties = pgTable('properties', {
  id: serial('id').primaryKey(),
  ownerId: text('owner_id'),
  landlordName: text('landlord_name').notNull().default(''),
  landlordEmail: text('landlord_email').notNull().default(''),
  title: text('title').notNull(),
  description: text('description').notNull(),
  rentAmount: doublePrecision('rent_amount').notNull(),
  propertyType: propertyType('property_type').notNull(),
  bedrooms: integer('bedrooms').notNull(),
  locationName: text('location_name').notNull().default(''),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  contactPhone: text('contact_phone').notNull().default(''),
  status: listingStatus('status').notNull().default('available'),
  photoKeys: jsonb('photo_keys').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('properties_owner_idx').on(table.ownerId, table.createdAt),
  index('properties_status_idx').on(table.status, table.createdAt),
]);
