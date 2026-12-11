export interface Photo {
  src: string;
  alt: string;
  caption: string;
  x: number;
  y: number;
  w: number;
  r: number;
  ratio: string;
  depth: number;
  z: number;
  arch: boolean;
  c1: string;
  c2: string;
}

export interface Note {
  main: string;
  sub: string;
  x: number;
  y: number;
  w: number;
  r: number;
  depth: number;
}

export interface Fact {
  k: string;
  v: string;
}

export interface Chapter {
  year: string;
  phase: string;
  tagName: string;
  titleWords: string[];
  textWords: string[];
  facts: Fact[];
  photos: Photo[];
  note: Note;
}

export interface Leaf {
  index: number;
  text?: Chapter;
  photos?: Chapter;
}

export interface Bean {
  x: number;
  y: number;
  s: number;
  r: number;
  o: number;
  b: number;
  depth: number;
}

export const BEANS: Bean[] = [
  { x: 6, y: 14, s: 22, r: -30, o: 0.55, b: 0, depth: 0.8 },
  { x: 92, y: 20, s: 30, r: 40, o: 0.4, b: 2, depth: 1.4 },
  { x: 14, y: 78, s: 36, r: 20, o: 0.35, b: 3, depth: 1.6 },
  { x: 88, y: 74, s: 20, r: -50, o: 0.6, b: 0, depth: 0.6 },
  { x: 48, y: 6, s: 16, r: 70, o: 0.35, b: 1, depth: 1 },
  { x: 70, y: 90, s: 26, r: -20, o: 0.45, b: 1.5, depth: 1.2 },
  { x: 30, y: 92, s: 14, r: 10, o: 0.5, b: 0, depth: 0.5 },
  { x: 3, y: 46, s: 18, r: 55, o: 0.4, b: 1, depth: 0.9 },
];

export function buildAlbumLeaves(chapters: Chapter[]): Leaf[] {
  if (!chapters.length) return [];
  const leaves: Leaf[] = [{ index: 0, photos: chapters[0] }];
  for (let i = 1; i < chapters.length; i++) {
    leaves.push({ index: i, text: chapters[i - 1], photos: chapters[i] });
  }
  leaves.push({ index: chapters.length, text: chapters[chapters.length - 1] });
  return leaves;
}
