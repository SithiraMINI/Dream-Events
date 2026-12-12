// Names used across the booking wizard, the client portal and the admin dashboard.
export const PACKAGES = {
  executive: { name: "The Executive", category: "Corporate events", type: "corporate" },
  "corporate-pinnacle": { name: "The Corporate Pinnacle", category: "Corporate events", type: "corporate" },
  "enterprise-elite": { name: "The Enterprise Elite", category: "Corporate events", type: "corporate" },
  "intimate-romance": { name: "The Intimate Romance", category: "Weddings", type: "wedding" },
  "classic-elegance": { name: "The Classic Elegance", category: "Weddings", type: "wedding" },
  "royal-dream": { name: "The Royal Dream", category: "Weddings", type: "wedding" },
  "indie-showcase-stage": { name: "The Indie Showcase Stage", category: "Concerts & festivals", type: "concert" },
  "concert-horizon": { name: "The Concert Horizon", category: "Concerts & festivals", type: "concert" },
  "mega-arena-production": { name: "The Mega Arena Production", category: "Concerts & festivals", type: "concert" },
};

export const EVENT_TYPES = {
  wedding: "Wedding",
  corporate: "Corporate event",
  concert: "Concert",
  festival: "Festival",
  private: "Private party",
  cultural: "Community & brand",
  other: "Something else",
};

export const SERVICES = {
  venue: "Finding a venue",
  decor: "Décor & styling",
  "stage-lighting": "Stage & lighting",
  sound: "Sound",
  "photo-video": "Photo & video",
  catering: "Catering",
  artists: "Artists & entertainment",
  invitations: "Invitations & RSVP",
  ticketing: "Ticketing",
  "security-permits": "Security & permits",
  transport: "Transport & logistics",
  "full-planning": "Everything, start to finish",
};

export const TIMES = {
  morning: "Morning",
  afternoon: "Afternoon",
  evening: "Evening",
  "full-day": "Full day",
  "multi-day": "More than one day",
};

export const BUDGETS = {
  "under-250k": "Under LKR 250,000",
  "250k-500k": "LKR 250,000 – 500,000",
  "500k-1m": "LKR 500,000 – 1 million",
  "1m-2.5m": "LKR 1 – 2.5 million",
  "2.5m-5m": "LKR 2.5 – 5 million",
  "5m+": "More than LKR 5 million",
};

export const BOOKING_STATUS = {
  new: "Request received",
  contacted: "In conversation",
  quoted: "Proposal ready",
  confirmed: "Confirmed",
  completed: "Completed",
  cancelled: "Cancelled",
};
