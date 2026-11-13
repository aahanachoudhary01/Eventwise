export type VendorStatus = "shortlisted" | "booked" | "cancelled";

export type Quote = { id: string; vendorId: string; amount: number; inclusions: string; exclusions: string };

export type Vendor = {
  id: string;
  name: string;
  category: string;
  contactName: string;
  phone: string;
  email: string;
  notes: string;
  status: VendorStatus;
  budgetItemId: string | null;
  bookedQuoteId: string | null;
  quotes: Quote[];
};

export type Replacement = {
  id: string;
  name: string;
  contactName: string;
  phone: string;
  status: VendorStatus;
  lowestQuote: number | null;
  vsReference: number | null;
};
export type Replacements = { reference: number | null; vendors: Replacement[] };

export type AiCompare = { summary: string; bestValueVendorId: string | null; points: string[] };

export const SUGGESTED_CATEGORIES = [
  "Venue",
  "Catering",
  "Photography",
  "Decoration",
  "Music / DJ",
  "Makeup",
  "Mehendi",
  "Transport",
  "Invitations",
  "Other",
];

export const lowestQuote = (v: Vendor) => (v.quotes.length > 0 ? Math.min(...v.quotes.map((q) => q.amount)) : null);