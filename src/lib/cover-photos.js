// Photos for the opener (Figma "random photo chooser" frame), metadata stripped.
// They flash like the photo chooser, land on these, then the train catches them.
export const COVER_PHOTOS = [1, 2, 3, 4, 5].map((n) => `/media/cover/cover-${n}.jpg`);

// What flashes past before they land: the sample photos plus the cover ones.
export const FLASH_POOL = [
  ...COVER_PHOTOS,
  ...Array.from({ length: 17 }, (_, i) => `/demo/photo-${String(i + 1).padStart(2, '0')}.jpg`),
];
