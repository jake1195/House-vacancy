# House Vacancy Finder

Browse vacant homes in Nairobi on a Leaflet map or use the landlord portal to publish a listing, upload photos, and update rent and availability.

The site uses plain HTML, CSS, and JavaScript. A Netlify Server handles `/api/*`, Netlify Database stores listings using Drizzle, Netlify Identity handles landlord accounts, and Netlify Blobs stores listing photos. The first database migration adds the original sample listings, labeled as samples and without contact information. It does not import accounts or records from an existing MySQL server.

## Run locally

Use Node.js 24 and a recent Netlify CLI in a checkout linked to the Netlify project:

```sh
npm ci
npm run build
netlify dev --port 8889
```

Open `http://localhost:8889` to browse the frontend and exercise the listing API with Netlify's local database setup. Re-run `npm run build` after changing the frontend. Landlord signup, email confirmation, and sign-in require a deployed site with Netlify Identity enabled; Netlify Dev does not emulate Identity.

On the deployed site, open **Landlord portal**, create an account, confirm your email, and sign in. To check the full listing flow, publish a listing with a map pin and a photo, find it on the home page, then mark it rented and confirm it no longer appears in search.

The landlord session Edge Function runs on the same `/api/*` path as the server. It strips any client-supplied landlord identity header and forwards only the account verified by Netlify Identity. Keep that middleware in front of the listing API; the server uses the verified account ID to scope listing reads and edits.

## Database changes

Update `db/schema.ts` and generate a migration with `npx drizzle-kit generate --name describe_change`. Netlify applies migrations from `netlify/database/migrations/` on deploy.
