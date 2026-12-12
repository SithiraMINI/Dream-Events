// Photo library for Dream Events. Used by the 3D scene and the gallery.
// Files live in assets/photos/<id>-{xs,sm,md,lg}.webp ; w/h are the source sizes.

export const CATEGORIES = {
  lanterns: "Lantern nights",
  stage: "On stage",
  colours: "Colours of Love",
  details: "Details & gatherings",
};

export const PHOTOS = [
  { id: "a-01", w: 2044, h: 1180, cat: "stage", title: "Music beneath the lights", alt: "Live performer on a runway stage above a lantern-lit concert crowd" },
  { id: "a-02", w: 1360, h: 2044, cat: "lanterns", title: "A lantern-lit celebration", alt: "Festival guests raise a glowing sky lantern at night" },
  { id: "a-03", w: 2308, h: 1344, cat: "stage", title: "Mihiraviye, together on stage", alt: "Performers and organisers gather on the Mihiraviye concert stage" },
  { id: "a-04", w: 1365, h: 2048, cat: "stage", title: "A live performance", alt: "Musician performing beneath red concert lights" },
  { id: "a-05", w: 1066, h: 1280, cat: "details", title: "Colourful festival details", alt: "Collage of event decor, festive displays, flowers and food" },
  { id: "a-06", w: 1556, h: 1632, cat: "stage", title: "Under the stage lights", alt: "Singer performing beneath vivid green concert lights" },
  { id: "a-07", w: 1280, h: 853, cat: "stage", title: "The Mihiraviye family", alt: "Dream Events team and performers pose together on the Mihiraviye stage" },
  { id: "a-09", w: 1360, h: 2044, cat: "stage", title: "An evening on stage", alt: "Singer in a red gown performing at a live event" },
  { id: "a-10", w: 2044, h: 1360, cat: "lanterns", title: "Lanterns over the crowd", alt: "Wide view of a night concert crowd beneath glowing sky lanterns" },
  { id: "a-11", w: 1365, h: 2048, cat: "lanterns", title: "A lantern moment", alt: "Festival guests hold a glowing lantern together" },
  { id: "a-12", w: 1360, h: 2044, cat: "stage", title: "Part of the show", alt: "Performers on stage during the lantern celebration" },
  { id: "a-13", w: 1360, h: 2044, cat: "stage", title: "A voice in the spotlight", alt: "Singer performing in front of the Mihiraviye backdrop" },
  { id: "a-14", w: 1365, h: 2048, cat: "stage", title: "Music in monochrome", alt: "Black-and-white portrait of a live singer on stage" },
  { id: "a-15", w: 2044, h: 1360, cat: "lanterns", title: "A festival after dark", alt: "Night festival stage seen beyond a crowd of guests" },
  { id: "a-16", w: 1360, h: 2044, cat: "lanterns", title: "Lantern over the stage", alt: "A large glowing lantern rises above the concert stage" },
  { id: "a-17", w: 1360, h: 2044, cat: "lanterns", title: "Lights in the night sky", alt: "Glowing lanterns drift above festival guests" },
  { id: "a-18", w: 1364, h: 2040, cat: "stage", title: "Colour on stage", alt: "Performer on stage in front of a bright pink heart screen" },
  { id: "a-19", w: 975, h: 1462, cat: "details", title: "A welcoming place to gather", alt: "Warmly lit event setting with low seating and decorative details" },
  { id: "a-20", w: 2044, h: 1360, cat: "lanterns", title: "The crowd and the lights", alt: "Wide night festival scene with a crowd and stage" },
  { id: "a-21", w: 2044, h: 1360, cat: "lanterns", title: "Together beneath the lanterns", alt: "Lantern-lit concert venue filled with guests" },
  { id: "a-22", w: 1360, h: 2044, cat: "stage", title: "A moment in the spotlight", alt: "Singer in a red gown beneath the concert spotlights" },
  { id: "a-23", w: 1280, h: 853, cat: "details", title: "The festival comes alive", alt: "Guests explore a lively outdoor festival with decorated stalls" },
  { id: "a-24", w: 1365, h: 2048, cat: "stage", title: "A live event moment", alt: "Performer on a brightly lit event stage with a band" },
  { id: "a-25", w: 853, h: 1280, cat: "details", title: "A celebration in colour", alt: "Colourful outdoor display decorated with flowers, fabrics and a scooter" },
  { id: "a-26", w: 2044, h: 1360, cat: "lanterns", title: "Watching the lanterns rise", alt: "Guests watch glowing lanterns rise above the concert crowd" },
  { id: "a-27", w: 1365, h: 2048, cat: "stage", title: "A blue-lit performance", alt: "Musician performing on a stage washed in blue light" },
  { id: "a-28", w: 1365, h: 2048, cat: "details", title: "A little detail, a lot of care", alt: "Decorative details being arranged at an event" },
  { id: "a-29", w: 1200, h: 800, cat: "details", title: "Festival lights and stalls", alt: "Outdoor festival stalls under colourful lights and canopies" },
  { id: "a-30", w: 1360, h: 2044, cat: "stage", title: "On stage together", alt: "Black-and-white photo of two performers sharing the stage" },
  { id: "a-31", w: 970, h: 1280, cat: "details", title: "The festival experience", alt: "Collage of food and decorated festival stalls" },
  { id: "a-32", w: 1365, h: 2048, cat: "stage", title: "The band takes the stage", alt: "Musicians performing under blue stage lights" },
  { id: "a-33", w: 1080, h: 1350, cat: "lanterns", title: "Mihiraviye concert poster", alt: "Poster for the Mihiraviye Lantern Concert Festival" },
  { id: "a-34", w: 1365, h: 2048, cat: "stage", title: "A night for live music", alt: "Singer performing on a blue-lit concert stage" },
  { id: "a-35", w: 1112, h: 1280, cat: "details", title: "A welcoming venue", alt: "Collage of a warmly lit venue and event space" },
  { id: "b-01", w: 2044, h: 1360, cat: "colours", title: "The event team", alt: "Event crew members pose together at an outdoor celebration" },
  { id: "b-02", w: 2044, h: 1360, cat: "colours", title: "A ceremonial welcome", alt: "Guests light a ceremonial lamp to open an outdoor event" },
  { id: "b-03", w: 2044, h: 1360, cat: "colours", title: "Friends at the festival", alt: "Friends take a selfie together at a daytime festival" },
  { id: "b-04", w: 2044, h: 1360, cat: "colours", title: "A burst of colour", alt: "Bright festival colours ready for a Holi celebration" },
  { id: "b-05", w: 2044, h: 1360, cat: "colours", title: "Mehendi celebration", alt: "Fresh mehendi being applied during the celebration" },
  { id: "b-06", w: 2044, h: 1360, cat: "colours", title: "The festival crowd", alt: "Guests celebrate together at a lively outdoor event" },
  { id: "b-07", w: 2044, h: 1360, cat: "colours", title: "Traditional dance", alt: "Dancers perform outdoors in colourful costumes" },
  { id: "b-08", w: 2044, h: 1364, cat: "colours", title: "Colourful festival fun", alt: "A festival guest celebrates in a cloud of coloured powder" },
  { id: "b-09", w: 2044, h: 1360, cat: "colours", title: "Celebrating in colour", alt: "Guests celebrate together in clouds of colourful powder" },
  { id: "b-10", w: 2044, h: 1364, cat: "colours", title: "Colours of Love", alt: "Illuminated Colours of Love sign glowing at night" },
  { id: "b-11", w: 2044, h: 1360, cat: "colours", title: "Music under the lights", alt: "A live stage glows above the crowd at dusk" },
  { id: "b-12", w: 1364, h: 2044, cat: "colours", title: "A day at the festival", alt: "Festival guest in a sun hat enjoys the celebration" },
  { id: "b-13", w: 1360, h: 2044, cat: "colours", title: "Behind the scenes", alt: "Guest smiles beside colourful festival decor" },
  { id: "b-14", w: 1364, h: 2044, cat: "colours", title: "Festival moments", alt: "Guest smiles at an outdoor festival" },
  { id: "b-15", w: 2044, h: 1360, cat: "colours", title: "A celebration in colour", alt: "Guests throw colourful powder during the Holi celebration" },
  { id: "b-16", w: 960, h: 1280, cat: "colours", title: "Colours of Love poster", alt: "Poster for the Colours of Love Holi festival" },
];

export const byId = Object.fromEntries(PHOTOS.map((p) => [p.id, p]));

/** srcset with the extra-small and small files, so phones pick the lighter one. */
export function photoSet(id) {
  const p = byId[id];
  const k = p ? p.w / Math.max(p.w, p.h) : 1;
  return `${photoSrc(id, "xs")} ${Math.round(400 * k)}w, ${photoSrc(id, "sm")} ${Math.round(640 * k)}w`;
}

export function photoSrc(id, size = "md") {
  return `/assets/photos/${id}-${size}.webp`;
}
