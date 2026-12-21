// Street names as the player sees them. The street dataset keeps its own
// names; this maps the ones that must change to the fictional city.

const RENAMES = {
  'Market St': 'SoMarket Ave',
  'Telegraph Hill Blvd': 'Beacon Hill Blvd',
  'The Embarcadero': 'The Bayfront',
  'Lombard St': 'Switchback St',
  'California St': 'Golden St',
  'Columbus Ave': 'Founders Ave',
  'Van Ness Ave': 'Venturo Ave',
  'CoSpace Drive': "Ray's Drive",
  // Streets named after real people take names from the game's cast.
  'Dashiell Hammett St': 'Nova St',
  'Ambrose Bierce St': 'Rivera St',
  'Frank Norris St': 'Park St',
  'Via Ferlinghetti': 'Via Hale',
  'Via Bufano': 'Via Ray',
  'Al Scoma Way': 'Sea Lion Way',
};

/** The name to show for a street of the dataset; names without a rename pass through unchanged. */
export function displayStreet(name) {
  return RENAMES[name] ?? name;
}

/** The renames, dataset name → display name (for tools and tests). */
export const STREET_RENAMES = RENAMES;
