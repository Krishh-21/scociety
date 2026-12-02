type TourStep = { label: string; text: string };
type TourStop = {
  label: string;
  place: string;
  title: string;
  steps: [TourStep, TourStep, TourStep];
};

// A stop describes the same place the courtyard highlights. All examples are illustrative.
const stops = {
  gate: {
    label: "Visitors & passes", place: "Main gate", title: "A delivery for B-1204",
    steps: [
      { label: "Log arrival", text: "The guard enters Ravi’s name, selects Delivery and sends the request to flat B-1204. Guests and home help use the same gate log." },
      { label: "Answer the gate", text: "The resident sees Ravi’s request in JODO and approves or denies entry. For an expected guest, the flat can share a one-use pass in advance." },
      { label: "Record the visit", text: "With approval or a valid guest pass, the guard checks Ravi in and records when he leaves. The committee can review the day’s visits." },
    ],
  },
  community: {
    label: "Notices & meetings", place: "Notice board", title: "Should we resurface the court?",
    steps: [
      { label: "Post a notice", text: "The secretary pins a notice about the court and schedules a meeting with the proposal on its agenda." },
      { label: "RSVP or vote", text: "Residents RSVP to the meeting and cast one vote each in the committee’s poll. Everyone can see the tally." },
      { label: "Publish minutes", text: "After the meeting the secretary records attendance and publishes the minutes, so residents can read what was decided." },
    ],
  },
  dues: {
    label: "Dues & accounts", place: "Accounts desk", title: "A month of maintenance",
    steps: [
      { label: "Issue dues", text: "The committee sends itemised bills to the flats. B-1204 can see what it owes, and the secretary can remind flats with an outstanding balance." },
      { label: "Record payment", text: "B-1204 pays the society by UPI, bank transfer, cash or cheque. The committee records the payment and the resident opens the receipt in JODO." },
      { label: "Close the month", text: "The secretary records expenses and vendor bills, notes the bank balance and prints the monthly income and expense statement." },
    ],
  },
  helpdesk: {
    label: "Helpdesk", place: "Maintenance desk", title: "The lift has stopped on seven",
    steps: [
      { label: "Report an issue", text: "A resident reports the Tower A lift under the lift category. Their complaint appears in the committee’s queue." },
      { label: "Assign the repair", text: "The committee assigns it to the lift maintenance team and updates the status when work starts." },
      { label: "Follow the repair", text: "The resident can follow the complaint from Open through In progress to Resolved and read the updates on its record." },
    ],
  },
  amenities: {
    label: "Amenities", place: "Clubhouse & court", title: "The court at six",
    steps: [
      { label: "List a space", text: "The committee adds the badminton court as a shared amenity. Residents can see the space and the times already reserved." },
      { label: "Reserve a slot", text: "A resident books the court from 6 to 7 pm. An overlapping reservation is refused, so the same court has one booking at a time." },
      { label: "Change plans", text: "The resident cancels before the booking starts. Another flat can now reserve that hour." },
    ],
  },
  office: {
    label: "Society office", place: "Committee office", title: "A new family in Tower A",
    steps: [
      { label: "Join a flat", text: "A resident requests their flat. The secretary reviews the request and manages resident access when someone moves out." },
      { label: "Staff the gate", text: "The secretary adds a guard by mobile number and manages their gate access. On signing in, the guard goes straight to the visitor log." },
      { label: "Review the day", text: "The committee dashboard brings together today’s visitor count, open complaints, monthly collections and outstanding dues." },
    ],
  },
  updates: {
    label: "Resident account", place: "Tower B", title: "Back home in B-1204",
    steps: [
      { label: "See what’s due", text: "The resident home brings together waiting visitors, dues, complaints and upcoming meetings or amenity bookings." },
      { label: "Open an update", text: "The in-app notification centre holds visitor requests, notices and dues reminders. A resident can open the relevant record from an update." },
      { label: "Find a neighbour", text: "The society directory lists verified neighbours by flat. In Account, residents can check their own flat, switch app labels between Hindi and English, and change appearance." },
    ],
  },
  services: {
    label: "Home services", place: "Service entrance", title: "One visit for several flats",
    steps: [
      { label: "Start a group", text: "A resident picks a service and date. The committee reviews groups that need approval, and neighbours can join and select a time slot." },
      { label: "Track a booking", text: "The group price follows the published price tiers as neighbours join. Residents can find their booking, visit code and receipt in My bookings." },
      { label: "Run the visit", text: "The vendor works from a route sheet and confirms visits by code. The operations team can review service issues and arrange revisits." },
    ],
  },
} satisfies Record<string, TourStop>;

export type StoryKey = keyof typeof stops;
export const tourStops = (demo: boolean): (TourStop & { id: StoryKey })[] =>
  (Object.keys(stops) as StoryKey[])
    .filter((id) => demo || id !== "services")
    .map((id) => {
      const stop = stops[id];
      if (demo && id === "office") {
        return {
          ...stop, id,
          steps: [
            { label: "Join a flat", text: "In the demo a resident picks a society and claims an available flat. The society directory lists each verified resident with their flat." },
            stop.steps[1], stop.steps[2],
          ],
        };
      }
      return { ...stop, id };
    });
