export type Template = { title: string; category: string };

export const ecoTemplates = (): Template[] => [
  { title: "Plan catering for the confirmed headcount plus a small buffer, not the full invite list", category: "Food" },
  { title: "Ask the caterer for smaller starting portions with free refills", category: "Food" },
  { title: "Line up a local NGO or food bank to collect surplus food after the event", category: "Food" },
  { title: "Arrange clean containers and a volunteer to pack and hand over leftovers", category: "Food" },
  { title: "Choose reusable or rented decor over single-use items", category: "Decor" },
  { title: "Use potted plants or flowers that guests can take home or replant", category: "Decor" },
  { title: "Prefer LED lighting to save power", category: "Decor" },
  { title: "Use steel or ceramic plates and glasses instead of disposable ones", category: "Waste" },
  { title: "Set up separate bins for wet, dry and recyclable waste with a volunteer in charge", category: "Waste" },
  { title: "Offer refill water stations instead of plastic bottles", category: "Waste" },
  { title: "Send digital invitations and RSVP links instead of printed cards", category: "Invitations" },
  { title: "Suggest carpooling or arrange shared transport for guests", category: "Travel" },
];

export type AccessNeeds = {
  wheelchair: number;
  elderly: number;
  children: number;
  vegan: number;
  jain: number;
  notes: number;
};

// Sirf wahi items jo tumhari guest list ke hisaab se kaam ke hain
export function accessTemplates(n: AccessNeeds): Template[] {
  const out: Template[] = [
    { title: "Walk through the venue and note steps, slopes, lifts and restrooms", category: "Venue" },
    { title: "Share the address, parking and entry details with all guests", category: "Communication" },
    { title: "Keep a first-aid kit and a volunteer who knows where it is", category: "Safety" },
  ];
  if (n.wheelchair > 0) {
    out.push(
      { title: "Confirm step-free entry or a ramp at the venue", category: "Wheelchair access" },
      { title: "Reserve accessible parking close to the entrance", category: "Wheelchair access" },
      { title: "Check that there is an accessible restroom", category: "Wheelchair access" },
      { title: "Keep a clear, wide path between tables and to the stage", category: "Wheelchair access" },
    );
  }
  if (n.elderly > 0) {
    out.push(
      { title: "Arrange comfortable chairs with armrests near the entrance", category: "Elderly guests" },
      { title: "Reserve seats close to restrooms and the food counters", category: "Elderly guests" },
      { title: "Assign a volunteer to help elderly guests with seating and food", category: "Elderly guests" },
    );
  }
  if (n.children > 0) {
    out.push(
      { title: "Set up a safe kids' corner with simple activities", category: "Children" },
      { title: "Plan child-friendly food and keep hot dishes out of reach", category: "Children" },
      { title: "Make sure stairs, wires and decor are safe for children", category: "Children" },
    );
  }
  if (n.vegan + n.jain > 0) {
    out.push({ title: "Label food counters clearly: vegetarian, vegan and Jain", category: "Food" });
  }
  if (n.notes > 0) {
    out.push({ title: "Read guest notes for allergies and share them with the caterer", category: "Food" });
  }
  return out;
}