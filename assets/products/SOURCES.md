# Demo product photos: sources and licenses

Placeholder photos for the demo catalogue only: every product that carries one is is_demo=1 and tagged
(تجريبي) on the till. A real shop photographs its own products; replace these when real photos exist.

License for all images: Pexels License (free to use, including commercial use, no attribution required).
https://www.pexels.com/license/
Downloaded 2026-12-02. Resized to 480px wide, metadata stripped.

| File | Demo product | Photo page |
|---|---|---|
| p-milk.jpg | حليب كامل الدسم 1ل (p-milk) | https://www.pexels.com/photo/glass-bottle-of-milk-against-blue-background-36183642/ |
| p-cheese.jpg | جبنة رومي بالوزن (p-cheese) | https://www.pexels.com/photo/white-cheese-on-stainless-tray-5953691/ |
| p-rice.jpg | أرز 1كجم (p-rice) | https://www.pexels.com/photo/close-up-of-raw-rice-with-metal-scoop-38781904/ |
| p-biscuit.jpg | بسكويت شاي (p-biscuit) | https://www.pexels.com/photo/cookies-on-a-ceramic-plate-beside-cup-of-tea-s-6549197/ |
| p-juice.jpg | عصير برتقال 1ل (p-juice) | https://www.pexels.com/photo/orange-juice-in-clear-glass-bottle-8679343/ |
| p-croissant.jpg | كرواسون (p-croissant) | https://www.pexels.com/photo/croissant-3850330/ |

## How the photos are cached

The photos are NOT in the offline shell precache (sw.js SHELL): only system files (the page, its
scripts and styles) are precached. A photo is cached by the service worker after the first view
(every successful same-origin GET is stored), so a till that has seen a photo once keeps showing it
offline. A product the till has never shown while online keeps the designed fallback when offline.

## Which databases show them

- Fresh local database: the seed gives the six demo products their photos.
- Existing local databases: the pragma-guarded ALTER adds the image column, but the seed is
  INSERT OR IGNORE, so products that already exist keep image = NULL and stay on the fallback until
  someone assigns photos. No existing data is rewritten.
- Production: the products table has no image column yet. The catalog read asks for it, gets a 400
  (PostgREST 42703), and retries without it so the till keeps loading; tiles stay on the fallback.
  Adding the column to production is a separate reviewed migration that needs the owner's go.
