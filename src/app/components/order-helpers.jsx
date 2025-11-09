// helpers + constants shared by page and components

export const CATALOG = [
  { name: "NFC Digital Business Card", icons: 0 },
 
  { name: "2-in-1 QR Horizontal Standee with Payment QR", icons: 3 },
  { name: "Smart NFC 2 QR Table Top Standee - Icon Edition", icons: 2 },
  { name: "1 QR Smart Google Review Standee", icons: 1 },
  { name: "4 QR Premium Horizontal Standee", icons: 4 },
  { name: "1 QR Smart Payment Standee", icons: 1 },
];

// short list you’re using in UI
export const ALL_ICONS = [
  "Google",
  "Instagram",
  "Facebook",
  "WhatsApp",
  "YouTube",
  "Twitter",
  "UPI",
  "Other",
];

export const BUSINESS_CARD_SET = new Set(
  CATALOG.filter((x) => x.icons === 0).map((x) => x.name.toLowerCase())
);

export const isBusinessCard = (prod) =>
  Array.from(BUSINESS_CARD_SET).some((n) =>
    (prod || "").toLowerCase().includes(n)
  );

export const isEmptyCol = (v) =>
  v == null ||
  String(v).trim() === "" ||
  String(v).trim().toLowerCase() === "null" ||
  String(v).trim() === "[]";
