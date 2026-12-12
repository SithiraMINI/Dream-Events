// Dream Events assistant: answers common questions from our own information, in English, Sinhala or Tamil.
// No AI service and no running cost. When it can't help, it offers WhatsApp or takes a message for the team.
import { $, h } from "../core/dom.js";
import { saveLead } from "../core/leads.js";
import { url, waLink } from "../config.js";
import { t } from "../i18n.js";

// Each topic: words that point to it (English, Singlish, Sinhala, Tamil), the answer, and buttons.
const TOPICS = [
  {
    id: "greet",
    words: ["hi", "hello", "hey", "good morning", "good evening", "ayubowan", "ආයුබෝවන්", "හායි", "හලෝ", "vanakkam", "வணக்கம்", "ஹாய்"],
    answer: "Hello! I'm the Dream Events assistant. I can help with booking, packages, prices, tickets, invitations and more. What are you planning?",
  },
  {
    id: "book",
    words: ["book", "booking", "reserve", "reservation", "available", "availability", "free date", "date", "hire", "venna", "වෙන්", "දිනය", "බුක්", "முன்பதிவு", "தேதி", "புக்"],
    answer: "You can check your date and send a request in about three minutes on our booking page. Our team calls or messages you within one working day with ideas and a personal quote.",
    actions: [["Check my date", "/book"]],
  },
  {
    id: "price",
    words: ["price", "prices", "cost", "how much", "budget", "rate", "rates", "charge", "quote", "kiyada", "keeyada", "gana", "ගාන", "කීයද", "මිල", "ගාස්තු", "விலை", "எவ்வளவு", "கட்டணம்"],
    answer: "Every event is different. Corporate and wedding packages are quoted personally based on your guests, venue and ideas, and for concerts and festivals the budget is negotiable. In the booking form you can share a budget range so our proposal fits it.",
    actions: [["See packages", "/packages"], ["Get a quote", "/book"]],
  },
  {
    id: "packages",
    words: ["package", "packages", "plan", "plans", "offer", "පැකේජ", "தொகுப்பு", "பேக்கேஜ்"],
    answer: "We have three package levels each for weddings, corporate events and concerts, from intimate to grand. Each one can be tailored.",
    actions: [["Wedding packages", "/packages#weddings"], ["Corporate packages", "/packages#corporate"], ["Concert packages", "/packages#concerts"]],
  },
  {
    id: "wedding",
    words: ["wedding", "weddings", "marriage", "bride", "groom", "poruwa", "homecoming", "engagement", "magul", "මගුල්", "විවාහ", "පොරුව", "திருமணம்", "கல்யாணம்"],
    answer: "We plan weddings from start to finish: venue, décor, poruwa, stage and lighting, sound, photo and video, invitations and the run sheet for the day, so you can simply enjoy it.",
    actions: [["Plan my wedding", "/book?type=wedding"], ["Wedding checklist", "/planner?type=wedding"]],
  },
  {
    id: "corporate",
    words: ["corporate", "company", "office", "launch", "agm", "conference", "summit", "gala", "seminar", "staff", "annual", "ආයතන", "நிறுவன", "கார்ப்பரேட்"],
    answer: "For companies we produce launches, AGMs, summits, award nights and staff events, with staging, AV, branding, registration and a tight running order.",
    actions: [["Request a proposal", "/book?type=corporate"], ["Corporate packages", "/packages#corporate"]],
  },
  {
    id: "concert",
    words: ["concert", "show", "festival", "music", "artist", "artists", "band", "dj", "lantern", "holi", "mihiraviye", "colours of love", "ප්‍රසංග", "සංගීත", "கச்சேரி", "இசை", "திருவிழா"],
    answer: "Concerts and festivals are where we started: Mihiraviye brought 3,000+ people together under the lanterns, and Colours of Love welcomed 900+ guests in Matara. We handle artists, stage, sound, lights, ticketing and the crowd.",
    actions: [["See our work", "/case-studies"], ["Plan a concert", "/book?type=concert"]],
  },
  {
    id: "area",
    words: ["where", "area", "areas", "location", "located", "matara", "galle", "colombo", "kandy", "hambantota", "negombo", "island", "කොහෙද", "ප්‍රදේශ", "எங்கே", "இடம்"],
    answer: "We're based in the Southern Province (Matara, Galle, Hambantota) and plan events all over Sri Lanka, including Colombo, Kandy and Negombo.",
  },
  {
    id: "venue",
    words: ["venue", "venues", "hall", "hotel", "beach", "garden", "place", "ශාලා", "ස්ථාන", "மண்டபம்", "இடங்கள்"],
    answer: "We can work with your venue or help you find one. Our directory lists venues and partners we know well.",
    actions: [["Venues & partners", "/venues"], ["Venue guide", "/blog/choosing-a-venue"]],
  },
  {
    id: "payment",
    words: ["pay", "payment", "deposit", "advance", "card", "visa", "mastercard", "ezcash", "ez cash", "bank", "transfer", "installment", "ගෙවීම", "ඇඩ්වාන්ස්", "තැන්පතු", "கட்டணம் செலுத்த", "வைப்பு", "முன்பணம்"],
    answer: "After you approve your proposal, a deposit secures your date. You can pay online in your account by card, eZ Cash, mCash or bank app through PayHere, or arrange a bank transfer with our team.",
    actions: [["My account", "/portal"]],
  },
  {
    id: "refund",
    words: ["cancel", "cancellation", "refund", "postpone", "change date", "අවලංගු", "ආපසු", "ரத்து", "திருப்பி"],
    answer: "Please tell us as early as possible. Our refund & cancellation policy explains how deposits, date changes and ticket refunds work.",
    actions: [["Refund policy", "/refunds"]],
  },
  {
    id: "tickets",
    words: ["ticket", "tickets", "entry", "upcoming", "next event", "events", "qr", "ටිකට්", "ප්‍රවේශ", "டிக்கெட்", "நுழைவு"],
    answer: "Our public events and tickets are on the events page. You pay online and your QR tickets appear straight away, and they're saved in your account too.",
    actions: [["Upcoming events", "/events"], ["My tickets", "/portal#tickets"]],
  },
  {
    id: "invite",
    words: ["invitation", "invitations", "invite", "rsvp", "card", "ආරාධනා", "அழைப்பிதழ்"],
    answer: "You can make a free animated online invitation, share it on WhatsApp, and see replies, guest numbers and meal choices in one place.",
    actions: [["Create an invitation", "/invitations"]],
  },
  {
    id: "planner",
    words: ["checklist", "planner", "timeline", "to do", "todo", "steps", "how to plan", "සැලසුම", "திட்டம்", "பட்டியல்"],
    answer: "Our free planning checklist shows what to do and when, from the first idea to the day itself. It saves on your device and you can print it.",
    actions: [["Open the planner", "/planner"]],
  },
  {
    id: "track",
    words: ["status", "my booking", "track", "account", "login", "log in", "sign in", "proposal", "documents", "receipt", "ගිණුම", "கணக்கு"],
    answer: "Sign in to My account with the email you booked with to see your booking status, proposal, payments, documents and messages from our team.",
    actions: [["My account", "/portal"]],
  },
  {
    id: "sponsor",
    words: ["sponsor", "sponsorship", "partner", "partnership", "brand", "invest", "investor", "advertise", "අනුග්‍රාහක", "ஸ்பான்சர்"],
    answer: "We'd love to talk. Brands reach thousands of engaged guests at our events through sponsorships and activations.",
    actions: [["Sponsors & investors", "/investor-relations"]],
  },
  {
    id: "about",
    words: ["who are you", "about", "story", "founder", "founders", "team", "කවුද", "யார்"],
    answer: "Dream Events was started in 2024 by three friends from St. Thomas' College who loved live production. Today we're an event production and artist management company from the Southern Province.",
    actions: [["Our story", "/story"]],
  },
  {
    id: "time",
    words: ["how long", "how soon", "reply", "respond", "when will", "advance notice", "months before", "කවදා", "எப்போது"],
    answer: "We reply to booking requests within one working day. For weddings and big events, six to twelve months ahead is ideal, but we also plan smaller events at shorter notice.",
  },
  {
    id: "human",
    words: ["human", "person", "agent", "call", "phone", "number", "contact", "talk", "speak", "whatsapp", "කතා", "අංකය", "பேச", "தொலைபேசி", "எண்"],
    answer: "Of course. Call Seniru on 071 071 0706, chat with us on WhatsApp, or leave your number here and we'll call you back.",
    contact: true,
  },
  {
    id: "thanks",
    words: ["thanks", "thank you", "thx", "ස්තූතියි", "ස්තුතියි", "நன்றி"],
    answer: "You're welcome! Is there anything else I can help with?",
  },
];

const CHIPS = [
  ["Check a date", "book"],
  ["Packages & prices", "price"],
  ["Weddings", "wedding"],
  ["Tickets", "tickets"],
  ["Talk to a person", "human"],
];

const norm = (s) => ` ${s.toLowerCase().normalize("NFC").replace(/[?!.,;:'"()]/g, " ").replace(/\s+/g, " ")} `;

export function match(text) {
  const q = norm(text);
  let best = null;
  let score = 0;
  for (const topic of TOPICS) {
    let s = 0;
    for (const w of topic.words) {
      const ww = w.toLowerCase();
      // Latin words must match whole words; Sinhala/Tamil can match inside words (suffixes).
      const hit = /^[\x00-\x7f]+$/.test(ww) ? q.includes(` ${ww} `) || q.includes(` ${ww}s `) : q.includes(ww);
      if (hit) s += ww.length > 4 ? 2 : 1;
    }
    if (topic.id === "greet" && s && q.trim().split(" ").length > 3) s = 0.5; // "hi, how much is a wedding" → not just a greeting
    if (s > score) {
      score = s;
      best = topic;
    }
  }
  return best;
}

export function start(wrap) {
  const log = $(".assist-log", wrap);
  const chips = $(".assist-chips", wrap);
  const form = $(".assist-form", wrap);
  const input = $("#assist-input", wrap);
  const history = [];
  let misses = 0;

  const scroll = () => (log.scrollTop = log.scrollHeight);
  const bot = (text, topic) => {
    const msg = h("div", { class: "msg msg-bot" }, h("p", {}, t(text)));
    if (topic?.actions?.length) msg.append(h("div", { class: "msg-actions" }, topic.actions.map(([label, href]) => h("a", { href: url(href) }, t(label)))));
    if (topic?.contact) msg.append(contactBlock());
    log.append(msg);
    scroll();
  };
  const me = (text) => {
    log.append(h("div", { class: "msg msg-me", translate: "no" }, h("p", {}, text)));
    scroll();
  };
  const typing = () => {
    const el = h("div", { class: "msg msg-bot", "aria-label": t("Typing") }, h("span", { class: "msg-typing" }, h("i"), h("i"), h("i")));
    log.append(el);
    scroll();
    return el;
  };

  function contactBlock() {
    const transcript = history.slice(-5).join(" / ");
    const wa = h("a", { href: waLink(`${t("Hello Dream Events!")} ${transcript}`), target: "_blank", rel: "noopener noreferrer" }, t("WhatsApp us"));
    const call = h("a", { href: "tel:+94710710706" }, t("Call 071 071 0706"));
    const name = h("input", { name: "name", placeholder: t("Your name"), autocomplete: "name", maxlength: "120", required: true, "aria-label": t("Your name") });
    const phone = h("input", { name: "phone", type: "tel", placeholder: t("Mobile number"), autocomplete: "tel", maxlength: "30", required: true, "aria-label": t("Mobile number") });
    const send = h("button", { type: "submit" }, t("Call me back"));
    const f = h("form", { class: "msg-form" }, name, phone, h("div", { class: "msg-actions", style: "margin:0" }, send));
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!f.reportValidity()) return;
      send.disabled = true;
      try {
        const saved = await saveLead({ source: "chat", name: name.value.trim(), phone: phone.value.trim(), message: `Chat: ${transcript}`.slice(0, 4000) });
        if (!saved) throw new Error("offline");
        f.replaceWith(h("p", { style: "margin-top:.5rem" }, t("Thank you, {name}! Our team will call you soon.", { name: name.value.trim().split(" ")[0] })));
      } catch {
        f.replaceWith(h("p", { style: "margin-top:.5rem" }, t("Sorry, that didn't send. Please use WhatsApp instead.")));
      }
      scroll();
    });
    return h("div", {}, h("div", { class: "msg-actions" }, wa, call), f);
  }

  function ask(text) {
    text = String(text || "").trim().slice(0, 300);
    if (!text) return;
    me(text);
    history.push(text);
    const dots = typing();
    setTimeout(() => {
      dots.remove();
      const topic = match(text);
      if (topic) {
        misses = 0;
        bot(topic.answer, topic);
      } else {
        misses++;
        bot(misses > 1 ? "I'm not sure about that one. Our team can answer you directly:" : "I didn't quite catch that. Try asking about booking, prices, packages, weddings, tickets or invitations, or talk to our team.", misses > 1 ? { contact: true } : { actions: [["Questions & answers", "/faq"]] });
      }
    }, 450 + Math.random() * 350);
  }

  CHIPS.forEach(([label, id]) => {
    const b = h("button", { type: "button" }, t(label));
    b.addEventListener("click", () => {
      me(t(label));
      history.push(label);
      const topic = TOPICS.find((x) => x.id === id);
      const dots = typing();
      setTimeout(() => (dots.remove(), bot(topic.answer, topic)), 400);
    });
    chips.append(b);
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    ask(input.value);
    input.value = "";
  });
  bot("Hello! I'm the Dream Events assistant. Ask me anything about planning your event, or pick a topic below.");
  return { ask };
}
