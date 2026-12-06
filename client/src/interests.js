// Matching events and clubs to a student's interests (see server/interests.js for the list).

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One matcher per interest the student picked.
export function interestMatchers(groups, picked) {
  const chosen = new Set(picked ?? []);
  return groups
    .flatMap((g) => g.interests)
    .filter((i) => chosen.has(i.name))
    .map((i) => ({
      name: i.name,
      words: new RegExp(`\\b(${i.words.map(escape).join('|')})\\b`, 'i'),
      layers: new Set(i.layers ?? []),
      clubs: new Set(i.clubs),
    }));
}

// How many of the student's interests an event matches.
export function eventScore(event, matchers) {
  const text = [event.title, event.organizer, event.host, ...event.categories].filter(Boolean).join(' · ');
  return matchers.filter((m) => m.layers.has(event.layer) || m.words.test(text)).length;
}

// How many of the student's interests a club's WUSA categories fit.
export function clubScore(club, matchers) {
  return matchers.filter((m) => club.categories.some((c) => m.clubs.has(c))).length;
}
