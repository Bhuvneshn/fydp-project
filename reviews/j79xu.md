# Peer Critique: Off the Board – W Clubs

## Summary

Team Off the Board developed W Clubs, a web application that helps University of Waterloo students, particularly first-year students, discover campus activities and connect with people who share similar interests. After pivoting from MP1, Off the Board built a working application that aggregates events from university sources, provides a searchable directory of 315 student clubs, and supports event creation and intramural team finding. The buddy-matching system pairs students attending the same event, while initial testing with six first-year students resulted in three user-created events.

## Strengths

- **The team identified a specific problem that existing campus platforms do not adequately address.** Students can discover clubs and events through WUSA, university calendars, and social media, but these resources are fragmented and offer little help with finding someone to attend with. W Clubs addresses both event discovery and the social barriers to participation, giving the project a clearer purpose than event consolidation alone.

- **The team delivered a substantial working product within a relatively short development period.** Integrating events from three university sources, consolidating 315 clubs into a searchable directory, and developing intramural team finding and buddy matching represent considerable progress over four weeks. Real campus data also makes the application immediately useful and supports more realistic user feedback.

- **The buddy-matching feature responds directly to user feedback and the needs of the target audience.** Introduced after a user suggestion, the feature addresses the discomfort that first-year students may experience when attending events alone. A specified meeting point and time also makes the match more actionable than a simple messaging connection.

- **The team demonstrated awareness of the limitations of AI-assisted development.** AI-generated code passed 77 database checks but still contained six additional bugs, showing the importance of human review and testing. Requiring team review before merging is sensible, especially given the rapid development pace.

## Weaknesses and Suggestions for Improvement

- **The buddy-matching system introduces safety and privacy concerns that require further consideration.** Restricting registration to university email addresses establishes an affiliation with Waterloo, but does not guarantee identity or trustworthiness. Exposing matched students' email addresses also creates unnecessary privacy concerns. For MP3, Off the Board could use verified university authentication, keep communication within W Clubs, and add reporting or blocking functionality. Such safeguards are important for a feature that connects strangers in person.

- **The buddy-matching algorithm may not work effectively when participation is limited.** The current first-come, first-served approach is reasonable for an initial implementation, but usefulness depends on several students opting into pairing for the same event. At smaller events, a user may never receive a match and may avoid the feature afterward. Off the Board could test alternatives such as groups of three or more, match notifications, or an indicator showing interest from other students. Testing with a larger user base would show whether buddy matching remains useful at realistic participation levels.

- **The user-testing results are promising but provide limited evidence of an impact on event attendance.** Six first-year students created three events, demonstrating engagement with the event-hosting functionality. However, the central objective is to help students discover and attend activities that might otherwise be avoided. Future testing could measure actual attendance from W Clubs, changes in willingness to participate after buddy matching, and continued use over time. These outcomes would provide stronger evidence that W Clubs solves the intended problem.

- **The team could explain how event data is synchronized and maintained across university sources.** Event details such as times, locations, and cancellations may change after the initial import. The presentation should explain refresh frequency, duplicate handling, and how W Clubs reflects updates or cancellations. A reliable synchronization process would make the consolidated listings more trustworthy.

- **The presentation could provide more detail about the technical challenges and testing process.** The overview covered the technology stack, AI-assisted development, and bugs discovered after testing, but did not explain the bugs or resolutions. A concrete issue that passed automated checks but failed during manual review would demonstrate the engineering decisions and lessons learned. The same example could also explain planned improvements to the MP3 testing strategy.
