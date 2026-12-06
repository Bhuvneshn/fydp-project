// Year of study as students say it. 5 means fifth year or later.
export const YEARS = [
  [1, '1st year'],
  [2, '2nd year'],
  [3, '3rd year'],
  [4, '4th year'],
  [5, '5th year or later'],
];

export const yearLabel = (year) => YEARS.find(([y]) => y === year)?.[1] ?? null;
