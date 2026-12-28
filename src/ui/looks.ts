// What the board and the pieces can look like. The first of each is what everybody starts with.

/** Each has a folder in public/pieces, where the README says who drew it. */
export const PIECE_SETS = [
  { id: 'cburnett', name: 'Classic' },
  { id: 'merida', name: 'Merida' },
  { id: 'celtic', name: 'Celtic' },
  { id: 'mpchess', name: 'Modern' },
  { id: 'rhosgfx', name: 'Terracotta' },
];

export const BOARDS = [
  { id: 'vinyl', name: 'Vinyl' },
  { id: 'walnut', name: 'Walnut' },
  { id: 'slate', name: 'Slate' },
  { id: 'club', name: 'Club green' },
];

/** The one that was chosen, or the first when it is not there any more. */
export const oneOf = (choices: readonly { id: string }[], chosen: string | undefined) => (choices.find(({ id }) => id === chosen) ?? choices[0]!).id;
