# UW Clubs — Peer Critique

## Summary

UW Clubs helps first-year students find campus events, clubs, and intramurals in one place, and helps them not go alone. During MP2, the team pivoted to this idea and built a working app with real data: about 97 events on a 3D campus map, a directory of 315 WUSA clubs, a team finder, and a buddy pairing feature. Six first-years tried it and created three events.

## Strengths

- The problem is specific. I like how the team explained what each existing tool misses, like WUSA listing clubs but not what's on this week.
- Using real campus data from three sources makes the app useful right away, not just a demo.
- The buddy pairing idea came from a real user, and it goes after the hard part, which is showing up alone.
- The team was honest about AI code. Their checks passed, but another review still found six bugs.

## Weaknesses and Risks

- Pairing shows a stranger your email and sends you to meet them in person. Real verification emails are not sent yet, so the "only UW students" trust is not fully there.
- Six users is a small test. Pairing needs two solo people at the same event, and I'm not sure anyone was actually matched yet.
- The events come from three outside sites. If one of them changes its layout, the event list could break or go out of date.

## Suggestions for Improvement

- Finish email verification before inviting more users. Supabase Auth can send a magic link and you can limit sign-ups to @uwaterloo.ca.
- Show a first name and program instead of the full email, and add a simple report or unpair button.
- Launch around a few specific events or one residence, so enough solo people are at the same event to get paired.
- Run the data import on a schedule and send an alert if a source returns zero events.