import { DEFAULT_GALLERY, photo } from '../../shared/photos.ts';

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;

/** Swap the original drawn placeholder pictures for real photos. Photos the school uploaded itself are kept. */
export default `
INSERT INTO gallery_items(title, category, image_url, sort_order)
SELECT * FROM (VALUES ${DEFAULT_GALLERY.map(([t, c, k], i) => `(${q(t)}, ${q(c)}, ${q(photo(k, 1400))}, ${i})`).join(', ')})
WHERE EXISTS (SELECT 1 FROM gallery_items WHERE image_url LIKE '/images/gallery/%');
DELETE FROM gallery_items WHERE image_url LIKE '/images/gallery/%';
`;
