/* ==========================================================================
   PSG CALENDAR - config.js
   Everything a CTO might need to change lives in this file.

   1. Time zone
   2. Categories (the "Body" filter, colors and labels)
   3. Campuses
   4. Link types (Legislation, Minutes and votes, ...)
   5. Site settings (where events are stored, sign-in, day panel hours)
   ========================================================================== */


/* 1. TIME ZONE
   Both campuses use Eastern time. Every event time is entered and shown in
   this zone, whatever time zone a visitor's device is set to. */
export const TIME_ZONE = 'America/Indiana/Indianapolis';
export const TIME_ZONE_LABEL = 'ET';


/* 2. CATEGORIES
   Each top-level entry is a filter option, a color and a feed.
   - id:       short code saved with each event. Never change it once events
               use it (rename "name" instead).
   - name:     shown to visitors.
   - short:    1-2 letters used in the month grid on phones (with a legend).
   - color:    background of the category tag and day-panel blocks.
   - text:     text color on top of "color" (keep contrast high).
   - children: optional sub-categories. When a category has children, every
               event must pick one of them, and the filter menu shows them
               only while the parent is selected.
               A child with  tag: ''  shows just the parent's name on events
               (for example, full Senate meetings are tagged "Senate").

   Only add bodies whose meetings the governing documents open to the public.
   To add the Board of Directors once its meetings are confirmed public:
     { id: 'bod', name: 'Board of Directors', short: 'B',
       color: '#555960', text: '#ffffff',
       children: [ { id: 'bod-general', name: 'General meeting', tag: '' },
                   { id: 'bod-...', name: '... committee' } ] },
   ========================================================================== */
export const CATEGORIES = [
  {
    id: 'senate',
    name: 'Senate',
    short: 'S',
    color: '#CFB991',
    text: '#000000',
    children: [
      { id: 'senate-full', name: 'Full Senate', tag: '' },
      { id: 'senate-uaa', name: 'University and Academic Affairs' },
      { id: 'senate-ia', name: 'Internal Affairs' },
      { id: 'senate-csra', name: 'Campus and Student Resource Affairs' },
      { id: 'senate-fa', name: 'Financial Affairs' }
      /* Ad hoc committees change each year. Add them here, for example:
         { id: 'senate-adhoc-safety', name: 'Safety Ad Hoc Committee' } */
    ]
  },
  {
    id: 'psg-wide',
    name: 'PSG-wide',
    short: 'P',
    color: '#0e0d0b',
    text: '#CFB991'
  },
  {
    // Open to all students (announced on PSG's Instagram).
    id: 'cabinet-office-hours',
    name: 'Cabinet office hours',
    short: 'C',
    color: '#8E6F3E',
    text: '#ffffff'
  }
];


/* 3. CAMPUSES
   Events can also use "all" (shown as "All campuses"). */
export const CAMPUSES = [
  { id: 'west-lafayette', name: 'West Lafayette' },
  { id: 'indianapolis', name: 'Indianapolis' }
];


/* 4. LINK TYPES
   Optional links an admin can attach to an event or to one date of a
   repeating event. "help" is the explanation admins see in the editor. */
export const LINK_TYPES = [
  {
    id: 'legislation',
    name: 'Legislation',
    help: 'Bills and resolutions on this meeting’s agenda. The Senate Standing Rules (Art. IV, Sec. 1) require pending legislation to be posted within 24 hours of being sent to senators.'
  },
  {
    id: 'agenda',
    name: 'Agenda',
    help: 'The meeting agenda, if it is published separately from the legislation.'
  },
  {
    id: 'minutes',
    name: 'Minutes and votes',
    help: 'Approved minutes, including how each senator voted. The Bylaws (Art. II, Sec. V) require Senate minutes and votes to be public on the PSG website.'
  },
  {
    id: 'recording',
    name: 'Recording',
    help: 'The video on PSG’s public YouTube playlist. Closed portions of meetings are left out.'
  },
  {
    id: 'rsvp',
    name: 'RSVP',
    help: 'A registration or RSVP page for an event.'
  },
  {
    id: 'other',
    name: 'Other',
    help: 'Any other public link. Give it a short label, like “Slides.”'
  }
];


/* 5. SITE SETTINGS */
export const SETTINGS = {
  /* Where the public calendar reads events from. If events move to a
     separate data site later, put its full address here. */
  eventsUrl: 'data/events.json',

  /* Made-up events for trying the calendar on your own computer. Only used
     on localhost, by adding ?sample to the calendar address. */
  sampleEventsUrl: 'data/events.sample.json',

  /* The public address of the calendar page, used for links inside
     subscription feeds. Fill in once the site's address is final,
     for example 'https://purduestudentgov.org/calendar.html'. */
  calendarPageUrl: '',

  /* Where admin mode saves events. Admins need write access to this repo. */
  github: {
    owner: 'ssarurka',
    repo: 'PSG-Website',
    branch: 'main',
    path: 'data/events.json'
  },

  /* One-click "Sign in with GitHub" needs the small sign-in service in
     admin-auth/ (see docs/calendar.md). Paste its address here once it is
     running. Until then, admins sign in with a GitHub token. */
  authServiceUrl: '',

  /* The day panel shows these hours (24-hour clock) and stretches to fit
     anything earlier or later. */
  panelStartHour: 12,
  panelEndHour: 21,

  /* How many events the Upcoming view loads at a time. */
  upcomingPageSize: 20
};
