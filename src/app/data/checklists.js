// Planning checklists. `m` = months before the event (0 = the week of the event).
export const PHASES = [
  { m: 12, title: "12 months or more before" },
  { m: 9, title: "9 months before" },
  { m: 6, title: "6 months before" },
  { m: 3, title: "3 months before" },
  { m: 1, title: "1 month before" },
  { m: 0.25, title: "The final week" },
  { m: 0, title: "On the day" },
];

export const TEMPLATES = {
  wedding: {
    12: ["Agree your budget and rough guest count", "Choose a date (and check auspicious times)", "Book your venue", "Book your wedding planner", "Start your guest list"],
    9: ["Book photographer and videographer", "Book band, DJ or live music", "Choose your theme and colours", "Book décor and florist", "Send save-the-dates"],
    6: ["Book catering and taste the menu", "Order wedding outfits", "Book hair and make-up, and plan a trial", "Plan the ceremony (poruwa, rituals, readings)", "Arrange transport", "Book accommodation for guests travelling"],
    3: ["Send invitations (an online invitation collects replies for you)", "Order rings", "Plan the reception running order", "Choose music for key moments", "Order favours and the cake"],
    1: ["Chase RSVPs and confirm numbers", "Finalise the seating plan", "Agree the run sheet with every supplier", "Final outfit fittings", "Prepare payments and tips for suppliers"],
    0.25: ["Confirm final numbers with venue and caterer", "Share the run sheet and contact list", "Pack an emergency kit", "Hand over to your planner or a trusted friend", "Rest and hydrate"],
    0: ["Eat breakfast", "Keep your phone with someone else", "Enjoy every moment"],
  },
  corporate: {
    12: ["Define the goal and audience", "Set the budget and approvals", "Choose the date"],
    9: ["Shortlist and book the venue", "Book the event management team", "Plan the agenda and speakers"],
    6: ["Book AV, staging and lighting", "Brief the brand and design team", "Book catering", "Plan the registration process"],
    3: ["Send invitations and open registration", "Confirm speakers and presentations", "Order branding: backdrop, banners, badges", "Arrange photography and video"],
    1: ["Rehearse the running order", "Confirm numbers with venue and caterer", "Brief hosts and staff", "Prepare media and social posts"],
    0.25: ["Final technical rehearsal", "Print badges and signage", "Share the run sheet with all teams", "Send reminder to guests"],
    0: ["Registration desk ready 1 hour early", "Sound and slide checks", "Capture photos, video and feedback"],
  },
  party: {
    3: ["Set budget and guest list", "Pick a date and venue", "Choose a theme"],
    1: ["Send invitations", "Book food and cake", "Book décor, music or entertainment", "Plan games or activities"],
    0.25: ["Confirm numbers", "Buy last-minute supplies", "Charge camera and speakers", "Plan the timeline for the day"],
    0: ["Set up early", "Welcome guests", "Have fun"],
  },
  concert: {
    12: ["Define the concept and audience", "Set budget and sponsorship targets", "Choose date and venue", "Approach headline artists"],
    9: ["Confirm the line-up and contracts", "Book stage, sound and lighting", "Prepare the sponsor deck", "Apply for permits (police, council, noise)"],
    6: ["Launch ticket sales", "Start marketing and social campaign", "Plan security, first aid and crowd flow", "Book vendors and stalls"],
    3: ["Confirm sponsors and their activations", "Plan artist hospitality and transport", "Finalise the site plan", "Arrange insurance"],
    1: ["Publish set times", "Brief staff and volunteers", "Final ticket push", "Confirm power and generators"],
    0.25: ["Load-in schedule", "Sound checks", "Test ticket scanning at the gate", "Weather plan"],
    0: ["Gates open on time", "Keep the run sheet moving", "Thank the crowd, artists and team"],
  },
};
