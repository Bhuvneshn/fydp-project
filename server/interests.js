// Interests students pick after signing up. Each one lists words that mark an event as a match
// and the WUSA club categories it fits, which Home uses to put the right things first.
export const INTEREST_GROUPS = [
  {
    name: 'Sports and fitness',
    interests: [
      { name: 'Pickup sports', words: ['basketball', 'soccer', 'volleyball', 'badminton', 'hockey', 'frisbee', 'pickup', 'intramural', 'sport'], clubs: ['Games, Recreational and Social'] },
      { name: 'Varsity games', words: ['warriors', 'varsity'], layers: ['athletics'], clubs: [] },
      { name: 'Running', words: ['run', 'running', 'cross country', 'track and field', '5k'], clubs: ['Health Promotion'] },
      { name: 'Gym and fitness', words: ['fitness', 'gym', 'yoga', 'workout', 'wellness', 'swim'], clubs: ['Health Promotion'] },
      { name: 'Dance', words: ['dance', 'dancing'], clubs: ['Creative Arts, Dance and Music'] },
      { name: 'Outdoors', words: ['outdoor', 'outdoors', 'hike', 'hiking', 'ski', 'climbing', 'camping', 'bike'], clubs: ['Environmental and Sustainability'] },
    ],
  },
  {
    name: 'Creative',
    interests: [
      { name: 'Music', words: ['music', 'concert', 'choir', 'band', 'sing', 'singing', 'a cappella', 'jam'], clubs: ['Creative Arts, Dance and Music'] },
      { name: 'Art and design', words: ['art', 'arts', 'design', 'paint', 'painting', 'drawing', 'craft', 'crafts'], clubs: ['Creative Arts, Dance and Music'] },
      { name: 'Photo and film', words: ['photo', 'photography', 'film', 'movie', 'video'], clubs: ['Media, Publications and Web Development'] },
      { name: 'Writing', words: ['writing', 'poetry', 'book', 'books', 'zine', 'journalism'], clubs: ['Media, Publications and Web Development'] },
      { name: 'Theatre and comedy', words: ['theatre', 'theater', 'improv', 'comedy', 'drama', 'musical'], clubs: ['Creative Arts, Dance and Music'] },
    ],
  },
  {
    name: 'Tech and building',
    interests: [
      { name: 'Coding', words: ['coding', 'code', 'programming', 'software', 'developer', 'web'], clubs: ['Media, Publications and Web Development', 'Academic'] },
      { name: 'Hackathons', words: ['hackathon', 'hack', 'hacks', 'buildathon'], clubs: ['Academic'] },
      { name: 'Startups', words: ['startup', 'startups', 'entrepreneur', 'entrepreneurship', 'pitch', 'venture', 'business'], clubs: ['Business and Entrepreneurial'] },
      { name: 'Robotics and engineering', words: ['robot', 'robotics', 'engineering', 'design team', 'build'], clubs: ['Academic'] },
      { name: 'Science and research', words: ['science', 'research', 'physics', 'chemistry', 'biology', 'math', 'talk', 'seminar'], clubs: ['Academic'] },
    ],
  },
  {
    name: 'Social',
    interests: [
      { name: 'Board games', words: ['board game', 'board games', 'games night', 'game night', 'chess', 'trivia', 'games'], clubs: ['Games, Recreational and Social'] },
      { name: 'Food', words: ['food', 'pizza', 'lunch', 'dinner', 'snack', 'snacks', 'coffee', 'meal', 'bake', 'baking', 'cooking'], clubs: ['Cultural'] },
      { name: 'Cultural clubs', words: ['cultural', 'culture', 'heritage', 'international', 'gala', 'festival', 'diwali', 'lunar'], clubs: ['Cultural'] },
      { name: 'Volunteering', words: ['volunteer', 'volunteering', 'charity', 'fundraiser', 'fundraising', 'community service', 'donate'], clubs: ['Charitable, Community Service & International Development'] },
      { name: 'Faith', words: ['faith', 'prayer', 'church', 'mosque', 'bible', 'religious', 'spiritual'], clubs: ['Religious and Spiritual'] },
      { name: 'Politics and activism', words: ['politics', 'political', 'election', 'elections', 'advocacy', 'debate', 'activism', 'sustainability'], clubs: ['Political and Social Awareness', 'Environmental and Sustainability'] },
    ],
  },
];

export const INTEREST_NAMES = new Set(INTEREST_GROUPS.flatMap((g) => g.interests.map((i) => i.name)));
export const MIN_INTERESTS = 3;
