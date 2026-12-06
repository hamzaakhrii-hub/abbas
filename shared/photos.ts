/**
 * Free photos from Unsplash (Unsplash License: free to use, no permission needed).
 * Served straight from images.unsplash.com, which Unsplash asks sites to do.
 * The school can replace any of these with its own photos in Admin → Gallery.
 */
export const unsplash = (id: string, w = 1600) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=75`;

export const PHOTO_IDS = {
  classroom: 'photo-1698993082050-19ca94c62fb8',   // students at their desks (Pakistan) — Assad Tanoli
  classroom2: 'photo-1698993081947-8a3654303904',  // students in class (Pakistan) — Assad Tanoli
  boyDesk: 'photo-1698993026848-f67c1eb7f989',     // boy at his desk
  boyTie: 'photo-1698992939360-7a413b5419ce',      // student in school tie
  girlUniform: 'photo-1698993001180-8654ab29032a', // student in uniform
  girlsClass: 'photo-1573894998033-c0cef4ed722b',  // girls in a classroom
  writing: 'photo-1567057420215-0afa9aa9253a',     // children writing in books
  teaching: 'photo-1544776193-352d25ca82cd',       // teacher helping a student
  celebration: 'photo-1780844824413-ccb03d294ec9', // classroom decorated with balloons
} as const;

export type PhotoKey = keyof typeof PHOTO_IDS;
export const photo = (key: PhotoKey, w = 1600) => unsplash(PHOTO_IDS[key], w);

/** Default gallery for a new school (replaces the old drawings). */
export const DEFAULT_GALLERY: [title: string, category: string, key: PhotoKey][] = [
  ['A normal morning in class', 'classrooms', 'classroom'],
  ['Teachers who take time with every child', 'teachers', 'teaching'],
  ['Neat handwriting, one line at a time', 'activities', 'writing'],
  ['Ready for the school day', 'building', 'boyTie'],
  ['Girls’ section classroom', 'classrooms', 'girlsClass'],
  ['Class celebration day', 'functions', 'celebration'],
  ['Senior class discussion', 'classrooms', 'classroom2'],
  ['Working quietly at his desk', 'activities', 'boyDesk'],
];
