/* =========================================================
   The Bar Ledger — app.js
   Vanilla JS, no build step. Cocktails and shelf state live in a shared
   Supabase database (see README + schema.sql); the oz/ml/ratio display
   preference stays local to each device via localStorage.
========================================================= */

/* ---------------------------------------------------------
   Config: units & dynamic category coloring
--------------------------------------------------------- */
// 1 US fl oz treated as 30ml — the standard bartending rounding, not the
// precise 29.57ml conversion. Good enough for pouring, see README.
const OZ_TO_ML = 30;

const UNITS = {
  oz:       { label: 'oz',   volume: true },
  ml:       { label: 'ml',   volume: true },
  cl:       { label: 'cl',   volume: true },
  dash:     { label: 'dash', pluralLabel: 'dashes',    volume: false },
  tsp:      { label: 'tsp',  volume: false },
  tbsp:     { label: 'tbsp', volume: false },
  barspoon: { label: 'barspoon', pluralLabel: 'barspoons', volume: false },
  pinch:    { label: 'pinch', pluralLabel: 'pinches',  volume: false },
  whole:    { label: '', freeform: true, volume: false },
  top:      { label: 'top with', topUp: true, volume: false },
};

// Spirit/base-ingredient categories are NOT a fixed list — they grow as you
// tag new ones on the Add Cocktail form. This palette just gives each
// category name a stable, distinct color (via a simple string hash) so the
// same category always looks the same without us having to store a color
// per category ourselves.
const CATEGORY_PALETTE = [
  '#C6992F', '#7A8B99', '#8B3A2B', '#A5672B', '#7C8B4A',
  '#6E2430', '#6B4C7A', '#1E4D3B', '#4E7A8C', '#9C5A46',
];

function hashCategoryColor(label) {
  const key = (label || 'Other').trim().toLowerCase();
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CATEGORY_PALETTE[hash % CATEGORY_PALETTE.length];
}

// A category's color: whatever was explicitly chosen for it (persisted in
// Supabase, see state.categoryColors), falling back to the same computed
// hash every category started out with. Wherever a category's color is
// shown, it goes through this — never hashCategoryColor directly — so a
// manual choice actually sticks.
function categoryColorFor(label) {
  const key = categoryKey(label);
  return (state.categoryColors && state.categoryColors[key]) || hashCategoryColor(label);
}

/* ---------------------------------------------------------
   Glass types — a fixed set, each with a small line-art icon.
   viewBox is consistent (0 0 24 32) so icons align neatly.
--------------------------------------------------------- */
const GLASS_TYPES = {
  coupe:      { label: 'Coupe',              paths: '<path d="M4 6 Q12 18 20 6"/><path d="M4 6 L20 6"/><path d="M12 15 L12 26"/><path d="M7 27 L17 27"/>' },
  martini:    { label: 'Martini / Nick & Nora', paths: '<path d="M4 6 L12 16 L20 6"/><path d="M4 6 L20 6"/><path d="M12 16 L12 26"/><path d="M7 27 L17 27"/>' },
  wine:       { label: 'Wine Glass',         paths: '<path d="M6 6 C6 14 7 17 12 17 C17 17 18 14 18 6"/><path d="M6 6 L18 6"/><path d="M12 17 L12 26"/><path d="M7 27 L17 27"/>' },
  flute:      { label: 'Champagne Flute',    paths: '<path d="M10 4 L14 4 L13.3 18 C13.3 20 10.7 20 10.7 18 Z"/><path d="M12 20 L12 26"/><path d="M7 27 L17 27"/>' },
  rocks:      { label: 'Rocks / Old Fashioned', paths: '<path d="M6 10 L18 10 L17 26 L7 26 Z"/>' },
  highball:   { label: 'Highball',           paths: '<path d="M8 5 L16 5 L15.3 27 L8.7 27 Z"/>' },
  collins:    { label: 'Collins',            paths: '<path d="M9 4 L15 4 L14.5 28 L9.5 28 Z"/>' },
  shot:       { label: 'Shot',               paths: '<path d="M9 14 L15 14 L14.5 24 L9.5 24 Z"/>' },
  copper_mug: { label: 'Copper Mug',         paths: '<path d="M6 8 L15 8 L15 26 L6 26 Z"/><path d="M15 12 C20 12 20 20 15 20"/>' },
  hurricane:  { label: 'Hurricane',          paths: '<path d="M8 5 C6 10 9 13 9 16 C9 20 6 22 6 26 L18 26 C18 22 15 20 15 16 C15 13 18 10 16 5 Z"/>' },
  julep:      { label: 'Julep Tin',          paths: '<path d="M8 8 L16 8 L15.3 26 L8.7 26 Z"/><path d="M8.3 12 L15.7 12"/>' },
  other:      { label: 'Other',              paths: '<path d="M7 6 L17 6 L15.5 26 L8.5 26 Z" stroke-dasharray="2.2 2.2"/>' },
};

// A single-colour pushpin icon — same markup for pinned/unpinned, like
// the star: outline when off, filled when on, switched purely by CSS via
// .card-pin-btn.is-active so it never clashes with the parchment/gold
// theme the way a colour emoji would.
const PIN_ICON_SVG = '<svg class="pin-icon" viewBox="-4 -4 108 108" aria-hidden="true"><g transform="rotate(45 50 50)"><path class="pin-icon-head" d="M34 8H66a4 4 0 0 1 4 4v4a4 4 0 0 1-4 4h-4C60 30 62 40 72 46a4 4 0 0 1 2 4v4a4 4 0 0 1-4 4H30a4 4 0 0 1-4-4v-4a4 4 0 0 1 2-4C38 40 40 30 38 20h-4a4 4 0 0 1-4-4v-4a4 4 0 0 1 4-4Z"/><path class="pin-icon-needle" d="M47 62L50 95L53 62Z"/></g></svg>';

function renderGlassIcon(glassTypeId, size) {
  const def = GLASS_TYPES[glassTypeId];
  if (!def) return '';
  const px = size || 20;
  return `<svg viewBox="0 0 24 32" width="${px}" height="${px}" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${def.paths}</svg>`;
}

// Retired glass-type ids get mapped forward, so a cocktail saved (or
// imported from an old backup) before a merge like this still resolves
// to a real icon instead of showing nothing.
const GLASS_TYPE_ALIASES = { nick_nora: 'martini' };

function getGlassLabel(cocktail) {
  if (!cocktail.glassType) return '';
  if (cocktail.glassType === 'other') return cocktail.glassCustom ? cocktail.glassCustom.trim() : 'Other';
  return (GLASS_TYPES[cocktail.glassType] || {}).label || '';
}

// Back-compat: older saved/exported cocktails used a free-text `glass`
// string. Map it onto the new glassType/glassCustom fields so old backups
// still import cleanly and show an icon.
function normalizeGlass(cocktail) {
  if (cocktail.glassType !== undefined) {
    if (cocktail.glassCustom === undefined) cocktail.glassCustom = '';
    if (GLASS_TYPE_ALIASES[cocktail.glassType]) cocktail.glassType = GLASS_TYPE_ALIASES[cocktail.glassType];
    return cocktail;
  }
  const old = (cocktail.glass || '').trim();
  if (!old) {
    cocktail.glassType = '';
    cocktail.glassCustom = '';
    return cocktail;
  }
  const match = Object.entries(GLASS_TYPES).find(([, def]) => def.label.toLowerCase() === old.toLowerCase());
  if (match) {
    cocktail.glassType = match[0];
    cocktail.glassCustom = '';
  } else {
    cocktail.glassType = 'other';
    cocktail.glassCustom = old;
  }
  delete cocktail.glass;
  return cocktail;
}

// ---------------------------------------------------------
// Supabase connection (shared, multi-device storage)
// ---------------------------------------------------------
// Fill in SUPABASE_URL / SUPABASE_ANON_KEY in config.js (loaded before this
// file, see README). The anon/public key is *meant* to be exposed in
// client-side code — it isn't a secret — access is governed by the table
// policies set up in schema.sql (left open there, since this is a personal,
// low-stakes app; lock it down later with real Row Level Security if wanted).
const SUPABASE_CONFIGURED =
  typeof SUPABASE_URL === 'string' && SUPABASE_URL && !SUPABASE_URL.includes('YOUR_') &&
  typeof SUPABASE_ANON_KEY === 'string' && SUPABASE_ANON_KEY && !SUPABASE_ANON_KEY.includes('YOUR_');

const supabaseClient = SUPABASE_CONFIGURED
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

function showBanner(message, isError) {
  const banner = document.getElementById('status-banner');
  if (!banner) return;
  if (!message) { banner.hidden = true; return; }
  banner.textContent = message;
  banner.className = 'status-banner' + (isError ? ' is-error' : '');
  banner.hidden = false;
}

// Postgres columns are snake_case; the rest of the app works in the
// camelCase shape it always has. These two functions are the only place
// that needs to know about that difference.
function rowToCocktail(row) {
  return {
    id: row.id,
    name: row.name,
    glassType: row.glass_type || '',
    glassCustom: row.glass_custom || '',
    ingredients: row.ingredients || [],
    instructions: row.instructions || '',
    garnish: row.garnish || '',
    notes: row.notes || '',
    isFavorite: !!row.is_favorite,
    isMade: !!row.is_made,
    variantOf: row.variant_of || null,
    variantNote: row.variant_note || '',
    traitOverrides: row.trait_overrides || {},
  };
}
function cocktailToRow(cocktail) {
  return {
    id: cocktail.id,
    name: cocktail.name,
    glass_type: cocktail.glassType || '',
    glass_custom: cocktail.glassCustom || '',
    ingredients: cocktail.ingredients || [],
    instructions: cocktail.instructions || '',
    garnish: cocktail.garnish || '',
    notes: cocktail.notes || '',
    is_favorite: !!cocktail.isFavorite,
    is_made: !!cocktail.isMade,
    variant_of: cocktail.variantOf || null,
    variant_note: cocktail.variantNote || '',
    trait_overrides: cocktail.traitOverrides || {},
  };
}

const UNIT_STORAGE_KEY = 'barledger.unit.v1'; // display preference only — kept per-device on purpose
const PINNED_STORAGE_KEY = 'barledger.pinnedCocktails.v1'; // shortlist for comparing — per-device, persists until manually reset

/* ---------------------------------------------------------
   Seed data — replace / extend freely from the Add Cocktail tab
--------------------------------------------------------- */
function seedCocktails() {
  return [
    {
      id: 'seed-negroni', name: 'Negroni', glassType: 'rocks', glassCustom: '',
      ingredients: [
        { name: 'London Dry Gin', amount: 1, unit: 'oz', isBase: true, category: 'Gin' },
        { name: 'Campari', amount: 1, unit: 'oz', isBase: true, category: 'Liqueur' },
        { name: 'Sweet Vermouth', amount: 1, unit: 'oz', isBase: true, category: 'Vermouth' },
      ],
      instructions: 'Stir all ingredients with ice. Strain into a rocks glass over fresh ice.',
      garnish: 'Orange peel', notes: '',
    },
    {
      id: 'seed-daiquiri', name: 'Daiquiri', glassType: 'coupe', glassCustom: '',
      ingredients: [
        { name: 'White Rum', amount: 2, unit: 'oz', isBase: true, category: 'Rum' },
        { name: 'Lime Juice', amount: 0.75, unit: 'oz', isBase: false },
        { name: 'Simple Syrup', amount: 0.75, unit: 'oz', isBase: false },
      ],
      instructions: 'Shake all ingredients hard with ice. Double strain into a chilled coupe.',
      garnish: 'Lime wheel', notes: '',
    },
    {
      id: 'seed-old-fashioned', name: 'Old Fashioned', glassType: 'rocks', glassCustom: '',
      ingredients: [
        { name: 'Bourbon', amount: 2, unit: 'oz', isBase: true, category: 'Whiskey' },
        { name: 'Simple Syrup', amount: 0.25, unit: 'oz', isBase: false },
        { name: 'Angostura Bitters', amount: 2, unit: 'dash', isBase: true, category: 'Bitters' },
      ],
      instructions: 'Stir all ingredients with ice until chilled. Strain over one large ice cube.',
      garnish: 'Orange peel', notes: '',
    },
    {
      id: 'seed-margarita', name: 'Margarita', glassType: 'coupe', glassCustom: '',
      ingredients: [
        { name: 'Blanco Tequila', amount: 2, unit: 'oz', isBase: true, category: 'Tequila' },
        { name: 'Triple Sec', amount: 1, unit: 'oz', isBase: true, category: 'Liqueur' },
        { name: 'Lime Juice', amount: 1, unit: 'oz', isBase: false },
      ],
      instructions: 'Shake all ingredients with ice. Strain into a salt-rimmed glass over ice.',
      garnish: 'Lime wheel', notes: '',
    },
    {
      id: 'seed-moscow-mule', name: 'Moscow Mule', glassType: 'copper_mug', glassCustom: '',
      ingredients: [
        { name: 'Vodka', amount: 2, unit: 'oz', isBase: true, category: 'Vodka' },
        { name: 'Lime Juice', amount: 0.5, unit: 'oz', isBase: false },
        { name: 'Ginger Beer', amount: 4, unit: 'oz', isBase: false },
      ],
      instructions: 'Build over ice in a copper mug. Top with ginger beer and stir gently.',
      garnish: 'Mint sprig, lime wheel', notes: '',
    },
    {
      id: 'seed-whiskey-sour', name: 'Whiskey Sour', glassType: 'rocks', glassCustom: '',
      ingredients: [
        { name: 'Bourbon', amount: 2, unit: 'oz', isBase: true, category: 'Whiskey' },
        { name: 'Lemon Juice', amount: 0.75, unit: 'oz', isBase: false },
        { name: 'Simple Syrup', amount: 0.75, unit: 'oz', isBase: false },
        { name: 'Egg White (optional)', amount: 1, unit: 'whole', isBase: false },
      ],
      instructions: 'Dry shake without ice, then shake again with ice. Strain into a rocks glass over ice.',
      garnish: 'Angostura dashes on the foam', notes: '',
    },
    {
      id: 'seed-martini', name: 'Martini', glassType: 'martini', glassCustom: '',
      ingredients: [
        { name: 'London Dry Gin', amount: 2.5, unit: 'oz', isBase: true, category: 'Gin' },
        { name: 'Dry Vermouth', amount: 0.5, unit: 'oz', isBase: true, category: 'Vermouth' },
      ],
      instructions: 'Stir with ice until very cold. Strain into a chilled coupe or martini glass.',
      garnish: 'Lemon twist or olive', notes: '',
    },
    {
      id: 'seed-mojito', name: 'Mojito', glassType: 'highball', glassCustom: '',
      ingredients: [
        { name: 'White Rum', amount: 2, unit: 'oz', isBase: true, category: 'Rum' },
        { name: 'Lime Juice', amount: 1, unit: 'oz', isBase: false },
        { name: 'Sugar', amount: 2, unit: 'tsp', isBase: false },
        { name: 'Mint Leaves', amount: 8, unit: 'whole', isBase: false },
        { name: 'Soda Water', amount: 1, unit: 'top', isBase: false },
      ],
      instructions: 'Muddle mint with sugar and lime juice. Add rum and ice, top with soda water, stir gently.',
      garnish: 'Mint sprig', notes: '',
    },
  ];
}

/* ---------------------------------------------------------
   State
--------------------------------------------------------- */
const state = {
  cocktails: [],
  shelf: {},        // normalized ingredient name -> boolean
  unit: 'oz',        // 'oz' | 'ml' | 'ratio'
  browseCategory: 'all',
  shelfCategory: 'all',
  browseSearch: '',
  shelfSearch: '',
  browseMadeFilter: 'all', // 'all' | 'made' | 'unmade'
  shelfMadeFilter: 'all',
  editingId: null,   // id of the cocktail currently being edited, or null
  editingReturnView: null, // view to return to once editing finishes ('browse'/'shelf')
  categoryColors: {}, // category key -> manually-chosen hex color, from Supabase
  editingCategoryKey: null,  // category key currently expanded for rename/recolor in the shelf manager, or null
  editingCategoryDraftColor: null, // color picked so far in that panel, before Save
  editingShelfItemKey: null, // ingredient-name key currently expanded for rename in the shelf manager, or null
  pinnedIds: new Set(),      // cocktail ids pinned for shortlisting/comparing — shared between Browse and My Shelf
};

// Reserved rail key for the pinned "★ Favorites" entry — distinct from any
// real category key so a user-created category can never collide with it.
const FAVORITES_KEY = '__favorites__';

function normalize(name) {
  return name.trim().toLowerCase();
}

function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : 'c-' + Date.now() + '-' + Math.random().toString(16).slice(2));
}

/* ---------------------------------------------------------
   Persistence — Supabase (shared across every device you open this on)
--------------------------------------------------------- */
async function loadState() {
  const rawUnit = localStorage.getItem(UNIT_STORAGE_KEY);
  if (rawUnit === 'oz' || rawUnit === 'ml' || rawUnit === 'ratio') state.unit = rawUnit;

  if (!SUPABASE_CONFIGURED) {
    showBanner('Setup needed: add your Supabase project URL and anon key to config.js (see README).', true);
    state.cocktails = [];
    state.shelf = {};
    return;
  }

  try {
    const { data: existingRows, error: countError } = await supabaseClient.from('cocktails').select('id');
    if (countError) throw countError;

    if (existingRows.length === 0) {
      const seedRows = seedCocktails().map(cocktailToRow);
      const { error: seedError } = await supabaseClient.from('cocktails').insert(seedRows);
      if (seedError) throw seedError;
    }

    const { data: cocktailRows, error: fetchError } = await supabaseClient.from('cocktails').select('*').order('name');
    if (fetchError) throw fetchError;
    state.cocktails = cocktailRows.map(rowToCocktail);
    state.cocktails.forEach(normalizeGlass);

    const { data: shelfRows, error: shelfError } = await supabaseClient.from('shelf').select('*');
    if (shelfError) throw shelfError;
    state.shelf = {};
    (shelfRows || []).forEach(r => { state.shelf[r.key] = r.is_stocked; });

    // Its own try/catch: on a project that hasn't run the migration for
    // this table yet, custom category colors just aren't available —
    // that shouldn't take down cocktails/shelf loading too.
    state.categoryColors = {};
    try {
      const { data: colorRows, error: colorError } = await supabaseClient.from('category_colors').select('*');
      if (colorError) throw colorError;
      (colorRows || []).forEach(r => { state.categoryColors[r.key] = r.color; });
    } catch (err) {
      console.warn('category_colors not available yet (see schema.sql) — categories will use their default colors:', err);
    }

    showBanner(null);
  } catch (err) {
    console.error('Supabase load failed:', err);
    showBanner("Couldn't reach the database — check your connection and the keys in config.js.", true);
    state.cocktails = [];
    state.shelf = {};
  }
}

function saveUnit() {
  localStorage.setItem(UNIT_STORAGE_KEY, state.unit);
}

// Pinned cocktails — a local shortlist for comparing options, shared
// between Browse and My Shelf, kept on this device only until the user
// clears it (no Supabase sync: it's a scratch tool, not collection data).
function loadPinnedIds() {
  try {
    const raw = localStorage.getItem(PINNED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch (err) {
    return new Set();
  }
}

function savePinnedIds() {
  try {
    localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(Array.from(state.pinnedIds)));
  } catch (err) {
    // Private browsing / storage disabled / quota — pins just won't survive a reload.
  }
}

function isPinned(id) {
  return state.pinnedIds.has(id);
}

function togglePinned(cocktail) {
  if (state.pinnedIds.has(cocktail.id)) state.pinnedIds.delete(cocktail.id);
  else state.pinnedIds.add(cocktail.id);
  savePinnedIds();
  renderBrowse();
  renderShelf();
  refreshModalIfShowing(cocktail.id);
}

function clearAllPins() {
  if (state.pinnedIds.size === 0) return;
  state.pinnedIds.clear();
  savePinnedIds();
  renderBrowse();
  renderShelf();
}

function wirePins() {
  document.getElementById('pin-ribbon-clear').addEventListener('click', clearAllPins);
}

async function insertCocktailRemote(cocktail) {
  const { error } = await supabaseClient.from('cocktails').insert([cocktailToRow(cocktail)]);
  if (error) throw error;
}
async function updateCocktailRemote(cocktail) {
  const { error } = await supabaseClient.from('cocktails').update(cocktailToRow(cocktail)).eq('id', cocktail.id);
  if (error) throw error;
}
async function deleteCocktailRemote(id) {
  const { error } = await supabaseClient.from('cocktails').delete().eq('id', id);
  if (error) throw error;
}
async function upsertShelfRemote(key, isStocked) {
  const { error } = await supabaseClient.from('shelf').upsert({ key, is_stocked: isStocked });
  if (error) throw error;
}
async function deleteShelfRowRemote(key) {
  const { error } = await supabaseClient.from('shelf').delete().eq('key', key);
  if (error) throw error;
}
async function upsertCategoryColorRemote(key, color) {
  const { error } = await supabaseClient.from('category_colors').upsert({ key, color });
  if (error) throw error;
}
async function deleteCategoryColorRemote(key) {
  const { error } = await supabaseClient.from('category_colors').delete().eq('key', key);
  if (error) throw error;
}
async function upsertCocktailsRemote(cocktails) {
  const { error } = await supabaseClient.from('cocktails').upsert(cocktails.map(cocktailToRow));
  if (error) throw error;
}
async function updateFavoriteRemote(id, isFavorite) {
  const { error } = await supabaseClient.from('cocktails').update({ is_favorite: isFavorite }).eq('id', id);
  if (error) throw error;
}
async function updateMadeRemote(id, isMade) {
  const { error } = await supabaseClient.from('cocktails').update({ is_made: isMade }).eq('id', id);
  if (error) throw error;
}

/* ---------------------------------------------------------
   Ingredient / cocktail helpers
--------------------------------------------------------- */
function getBaseIngredients(cocktail) {
  return cocktail.ingredients.filter(i => i.isBase);
}

// An ingredient "slot" can list alternatives it'll equally accept (e.g. a
// Moscow Mule's Vodka slot might also accept Vanilla Vodka) — old
// ingredients simply have none. These two helpers are the only place that
// needs to know that; everything else works off their output.
function ingredientNames(ingredient) {
  const alts = (ingredient.alternatives || []).map(a => a.name).filter(Boolean);
  return [ingredient.name, ...alts];
}
function ingredientVariants(ingredient) {
  const alts = (ingredient.alternatives || []);
  return [{ name: ingredient.name, category: ingredient.category }, ...alts];
}

// Display text for a slot's name(s) — e.g. "Vodka (or Vanilla Vodka)".
// Ratio-mode's own ratio line deliberately skips this (primary name only,
// so "8 Vodka : 3 Lime" stays compact) — everywhere else uses it.
function ingredientDisplayName(ingredient) {
  const alts = (ingredient.alternatives || []).map(a => a.name).filter(Boolean);
  if (alts.length === 0) return ingredient.name;
  return `${ingredient.name} (or ${alts.join(', ')})`;
}

// A "shelf slot" is a base ingredient that isn't optional — the one unit
// every makeable check, count and Next Bottles list works against, so the
// numbers everywhere can never disagree with each other. Optional
// ingredients are ignored here and nowhere else needs to re-derive that.
function shelfSlots(cocktail) {
  return getBaseIngredients(cocktail).filter(i => !i.optional);
}

// A slot counts as covered if its primary name OR any alternative is on
// the shelf — you only need one of them.
function isSlotCovered(slot) {
  return ingredientNames(slot).some(n => state.shelf[normalize(n)]);
}

function missingBaseIngredients(cocktail) {
  return shelfSlots(cocktail).filter(slot => !isSlotCovered(slot));
}

function isMakeable(cocktail) {
  const bases = getBaseIngredients(cocktail);
  if (bases.length === 0) return true; // nothing tagged to check against
  return missingBaseIngredients(cocktail).length === 0;
}

// The single slot standing between this cocktail and makeable, or null if
// it's already makeable or still missing more than one thing.
function oneBottleAwaySlot(cocktail) {
  const missing = missingBaseIngredients(cocktail);
  return missing.length === 1 ? missing[0] : null;
}

// Groups ingredient names that are genuinely the same bottle under two
// different labels — e.g. some recipes call for "Champagne" with
// "Prosecco" as the alternative, others call for "Prosecco" with
// "Champagne" as the alternative. Only merges a pair when that usage is
// *symmetric* (each one is listed as the other's alternative somewhere) —
// a one-off substitution like Gin-with-Vodka-as-alternative in a single
// recipe does NOT merge Gin and Vodka into one bottle, since nothing
// elsewhere calls for Vodka with Gin as its alternative. Returns
// `find(normalizedName)` -> a stable root key, and `displayNamesFor(root)`
// -> the Set of every display-cased name sharing that root.
function buildBottleEquivalenceGroups() {
  const adjacency = new Map(); // normalized name -> Set of normalized names it lists as alternatives
  const displayNames = new Map(); // normalized name -> display-cased name (first seen)
  const remember = (name) => {
    const key = normalize(name);
    if (!displayNames.has(key)) displayNames.set(key, name);
    return key;
  };
  for (const c of state.cocktails) {
    for (const slot of shelfSlots(c)) {
      const pKey = remember(slot.name);
      for (const alt of (slot.alternatives || [])) {
        if (!alt.name) continue;
        const aKey = remember(alt.name);
        if (!adjacency.has(pKey)) adjacency.set(pKey, new Set());
        adjacency.get(pKey).add(aKey);
      }
    }
  }

  const parent = new Map();
  const find = (x) => {
    if (!parent.has(x)) parent.set(x, x);
    while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const [a, alts] of adjacency) {
    for (const b of alts) {
      if (adjacency.has(b) && adjacency.get(b).has(a)) union(a, b);
    }
  }

  const namesByRoot = new Map(); // root -> Set<display name>
  const keysByRoot = new Map(); // root -> Set<normalized key>
  for (const key of displayNames.keys()) {
    const root = find(key);
    if (!namesByRoot.has(root)) { namesByRoot.set(root, new Set()); keysByRoot.set(root, new Set()); }
    namesByRoot.get(root).add(displayNames.get(key));
    keysByRoot.get(root).add(key);
  }
  return {
    find,
    namesFor: (root) => Array.from(namesByRoot.get(root) || []),
    keysFor: (root) => Array.from(keysByRoot.get(root) || []),
  };
}

// A stable id for a merged bottle group, for data-bottle-key sync across
// every place it's rendered (one-away row, compact list, most-used row).
function bottleGroupKey(keys) {
  return keys.slice().sort().join('+');
}

// Every one-bottle-away cocktail, grouped by the bottle you'd need to
// buy — merging names that are genuinely the same bottle (see
// buildBottleEquivalenceGroups) so "buy Champagne or Prosecco" shows up
// as one row with the true combined count, not split across two. Sorted
// by how many cocktails it unlocks (highest first), then alphabetically.
function collectOneBottleAway() {
  const equiv = buildBottleEquivalenceGroups();
  const buckets = new Map(); // root -> cocktail[]
  for (const c of state.cocktails) {
    const slot = oneBottleAwaySlot(c);
    if (!slot) continue;
    const root = equiv.find(normalize(slot.name));
    if (!buckets.has(root)) buckets.set(root, []);
    buckets.get(root).push(c);
  }
  const list = Array.from(buckets.entries()).map(([root, cocktails]) => {
    const names = equiv.namesFor(root);
    const keys = equiv.keysFor(root);
    return {
      key: bottleGroupKey(keys),
      keys,
      name: names[0],
      allNames: names,
      label: names.join(' or '),
      cocktails: cocktails.slice().sort(compareCocktails),
    };
  });
  list.sort((a, b) => b.cocktails.length - a.cocktails.length || a.name.localeCompare(b.name));
  return list;
}

// How many currently-not-makeable cocktails would become makeable if every
// (already-normalized) name in namesToTick were ticked on the shelf, on top
// of what's already there — never mutates state.shelf, just simulates
// against a Set overlay. Used for the "best single/pair bottle" math.
function cocktailsNewlyMakeableIfTicked(namesToTick) {
  const extra = namesToTick instanceof Set ? namesToTick : new Set(namesToTick);
  const wouldBeCovered = (slot) => ingredientNames(slot).some(n => {
    const k = normalize(n);
    return state.shelf[k] || extra.has(k);
  });
  return state.cocktails.filter(c => !isMakeable(c) && shelfSlots(c).every(wouldBeCovered));
}
function countNewlyMakeableIfTicked(namesToTick) {
  return cocktailsNewlyMakeableIfTicked(namesToTick).length;
}

function categoryKey(label) {
  return (label || 'Other').trim().toLowerCase();
}

function cocktailMatchesCategory(cocktail, activeKey) {
  if (activeKey === 'all') return true;
  if (activeKey === FAVORITES_KEY) return !!cocktail.isFavorite;
  return getBaseIngredients(cocktail).some(i =>
    ingredientVariants(i).some(v => categoryKey(v.category) === activeKey)
  );
}

// Category keys with no currently-makeable cocktail — used to declutter
// the shelf view's rail (a "Rum" tab is noise while nothing rum-based is
// makeable). "Favorites" and "All cocktails" are exempt: they're
// standing filters, not per-category tabs, so they're never hidden here.
// The browse rail doesn't call this — every category always shows there.
function shelfHiddenCategoryKeys() {
  const makeable = state.cocktails.filter(isMakeable);
  const hidden = new Set();
  for (const cat of collectCategories()) {
    if (!makeable.some(c => cocktailMatchesCategory(c, cat.key))) hidden.add(cat.key);
  }
  return hidden;
}

// Search matches against everything on the recipe: its name, ingredient
// names (base or not), garnish, and notes — e.g. "campari" surfaces the
// Negroni, "mint" surfaces the Mojito via its garnish, and a word from a
// personal note surfaces whatever cocktail it's jotted on. Case-insensitive
// substring match, no fuzzy matching.
function cocktailMatchesSearch(cocktail, query) {
  const q = (query || '').trim().toLowerCase();
  if (!q) return true;
  if (cocktail.name.toLowerCase().includes(q)) return true;
  if (cocktail.ingredients.some(i => ingredientNames(i).some(n => n.toLowerCase().includes(q)))) return true;
  if ((cocktail.garnish || '').toLowerCase().includes(q)) return true;
  return (cocktail.notes || '').toLowerCase().includes(q);
}

// The made/unmade toolbar filter — combined with the category rail and
// search via AND, same pattern as cocktailMatchesCategory/Search.
function cocktailMatchesMadeFilter(cocktail, filter) {
  if (filter === 'made') return !!cocktail.isMade;
  if (filter === 'unmade') return !cocktail.isMade;
  return true; // 'all'
}

// The noun phrase after a Browse result count, e.g. "cocktails", "favourite
// cocktails", "gin cocktails" — singular only when n (the number it's
// immediately trailing) is 1, so it's never "1 cocktails".
function categoryCountNoun(key, n) {
  const word = n === 1 ? 'cocktail' : 'cocktails';
  if (key === 'all') return word;
  if (key === FAVORITES_KEY) return `favourite ${word}`;
  const cat = collectCategories().find(c => c.key === key);
  return `${(cat ? cat.label : 'Other').toLowerCase()} ${word}`;
}

// "26 gin cocktails" (no search) or "2 of 26 gin cocktails" (searching) —
// the second number is always the category/favourites population *before*
// search, per the shared result-count rules.
function browseCountText() {
  const categoryPop = state.cocktails.filter(c => cocktailMatchesCategory(c, state.browseCategory));
  const n = categoryPop.length;
  const query = (state.browseSearch || '').trim();
  const noun = categoryCountNoun(state.browseCategory, n);
  if (!query) return `${n} ${noun}`;
  const m = categoryPop.filter(c => cocktailMatchesSearch(c, query)).length;
  return `${m} of ${n} ${noun}`;
}

// "46 of 88 cocktails makeable" (no search — the baseline ratio) or
// "3 of 46 makeable" (searching — narrows *within* the makeable set, so
// the denominator becomes however many were makeable a moment ago, not
// the category's full total).
function shelfCountText() {
  const categoryPop = state.cocktails.filter(c => cocktailMatchesCategory(c, state.shelfCategory));
  const total = categoryPop.length;
  const makeableCount = categoryPop.filter(isMakeable).length;
  const query = (state.shelfSearch || '').trim();
  if (!query) {
    const word = total === 1 ? 'cocktail' : 'cocktails';
    return `${makeableCount} of ${total} ${word} makeable`;
  }
  const matches = categoryPop.filter(c => isMakeable(c) && cocktailMatchesSearch(c, query)).length;
  return `${matches} of ${makeableCount} makeable`;
}

// Favorited cocktails first (A-Z among themselves), then everything else
// (A-Z) — used everywhere a grid of cocktails gets sorted.
function compareCocktails(a, b) {
  if (!!a.isFavorite !== !!b.isFavorite) return a.isFavorite ? -1 : 1;
  return a.name.localeCompare(b.name);
}

function primaryTabLabel(cocktail) {
  const bases = getBaseIngredients(cocktail);
  return bases.length ? (bases[0].category || 'Other').trim() : 'Uncategorized';
}

// Every distinct category currently in use, across all cocktails, sorted.
function collectCategories() {
  const byKey = new Map();
  for (const c of state.cocktails) {
    for (const ing of getBaseIngredients(c)) {
      for (const v of ingredientVariants(ing)) {
        const label = (v.category || 'Other').trim();
        const key = categoryKey(label);
        if (!byKey.has(key)) byKey.set(key, label);
      }
    }
  }
  return Array.from(byKey.entries())
    .map(([key, label]) => ({ key, label, color: categoryColorFor(label) }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

// Unique base-ingredient names across the whole collection (each
// alternative counts as its own name/category, same as a primary would),
// grouped by category.
function collectShelfIngredients() {
  const groups = new Map(); // categoryKey -> { label, color, items: [{name,key}] }
  const seenNames = new Set();
  for (const c of state.cocktails) {
    for (const ing of getBaseIngredients(c)) {
      for (const v of ingredientVariants(ing)) {
        if (!v.name) continue;
        const nameKey = normalize(v.name);
        const catLabel = (v.category || 'Other').trim();
        const catKey = categoryKey(catLabel);
        const dedupeKey = catKey + '::' + nameKey;
        if (seenNames.has(dedupeKey)) continue;
        seenNames.add(dedupeKey);
        if (!groups.has(catKey)) groups.set(catKey, { key: catKey, label: catLabel, color: categoryColorFor(catLabel), items: [] });
        groups.get(catKey).items.push({ name: v.name.trim(), key: nameKey });
      }
    }
  }
  const list = Array.from(groups.values());
  for (const g of list) g.items.sort((a, b) => a.name.localeCompare(b.name));
  list.sort((a, b) => a.label.localeCompare(b.label));
  return list;
}

// Every distinct ingredient name in use anywhere (base or not, plus
// alternatives) — feeds the autocomplete on the recipe form's ingredient
// name fields, same pattern as collectCategories() feeds the category one.
function collectIngredientNames() {
  const seen = new Set();
  for (const c of state.cocktails) {
    for (const ing of c.ingredients) {
      for (const name of ingredientNames(ing)) {
        if (name && name.trim()) seen.add(name.trim());
      }
    }
  }
  return Array.from(seen).sort((a, b) => a.localeCompare(b));
}

// The category already on record for a given ingredient name, wherever
// it's been used as a primary "on my shelf" ingredient or one of its
// alternatives (first match wins) — feeds the alt-name autofill in
// createAlternativeRow, so picking an existing bottle as an alternative
// doesn't also require retyping which shelf/category it's already in.
function findKnownIngredientCategory(name) {
  const key = normalize(name);
  if (!key) return null;
  for (const c of state.cocktails) {
    for (const ing of getBaseIngredients(c)) {
      for (const variant of ingredientVariants(ing)) {
        if (variant.category && normalize(variant.name) === key) return variant.category;
      }
    }
  }
  return null;
}

// Renames a category (every base ingredient tagged with it, on every
// cocktail) and/or gives it a chosen color. A rename that collides with
// an existing different category merges into it — confirmed first, since
// that folds two categories into one. Returns false if the user declined
// that confirmation (not an error, just an abort); throws on a genuine
// remote failure so the caller can show that separately.
async function saveCategoryEdit(oldKey, oldLabel, newLabelRaw, newColor) {
  const newLabel = newLabelRaw.trim();
  const newKey = categoryKey(newLabel);
  const nameChanged = newKey !== oldKey;

  if (nameChanged) {
    const existing = collectCategories().find(c => c.key === newKey);
    if (existing) {
      const ok = confirm(`A category named "${existing.label}" already exists. Merge "${oldLabel}" into it?`);
      if (!ok) return false;
    }
  }

  // A slot "has" a category if its primary name or any of its alternatives
  // is tagged with it — renaming touches whichever of those match, leaving
  // the rest of that same slot alone.
  const slotHasCategoryKey = (i) => i.isBase && ingredientVariants(i).some(v => categoryKey(v.category) === oldKey);

  const affected = nameChanged
    ? state.cocktails.filter(c => c.ingredients.some(slotHasCategoryKey))
    : [];

  if (affected.length > 0) {
    const updated = affected.map(c => ({
      ...c,
      ingredients: c.ingredients.map(i => {
        if (!slotHasCategoryKey(i)) return i;
        const newIng = { ...i };
        if (categoryKey(i.category) === oldKey) newIng.category = newLabel;
        if (i.alternatives && i.alternatives.length) {
          newIng.alternatives = i.alternatives.map(a =>
            categoryKey(a.category) === oldKey ? { ...a, category: newLabel } : a
          );
        }
        return newIng;
      }),
    }));
    await upsertCocktailsRemote(updated);
    const byId = new Map(state.cocktails.map(c => [c.id, c]));
    for (const c of updated) byId.set(c.id, c);
    state.cocktails = Array.from(byId.values());
  }

  await upsertCategoryColorRemote(newKey, newColor);
  state.categoryColors[newKey] = newColor;
  if (nameChanged && oldKey !== newKey) {
    delete state.categoryColors[oldKey];
    deleteCategoryColorRemote(oldKey).catch(err => console.error('Failed to clean up old category color:', err));
  }

  // Clear this before rendering, not after — renderBrowse()/renderShelf()
  // below read it to decide whether to show a category's normal row or
  // its edit panel, so clearing it only in the caller (after this
  // function returns) would make these very renders reopen the panel
  // for the category that was just saved.
  state.editingCategoryKey = null;
  state.editingCategoryDraftColor = null;

  updateCategoryDatalist();
  renderBrowse();
  renderShelfManager();
  renderShelf();
  return true;
}

// Renames a base ingredient everywhere it appears — as a primary name or
// as an alternative, on every cocktail — and carries its shelf-stocked
// state over to the new name. A rename that collides with an existing
// different ingredient merges the two (confirmed first, since two shelf
// items become one). Returns false if the user declined that
// confirmation; throws on a genuine remote failure.
async function saveShelfItemRename(oldKey, oldName, newNameRaw) {
  const newName = newNameRaw.trim();
  const newKey = normalize(newName);
  const nameChanged = newKey !== oldKey;

  if (nameChanged) {
    const existing = collectShelfIngredients().flatMap(g => g.items).find(it => it.key === newKey);
    if (existing) {
      const ok = confirm(`An ingredient named "${existing.name}" already exists. Merge "${oldName}" into it?`);
      if (!ok) return false;
    }
  }

  const slotMatches = (i) => i.isBase && (normalize(i.name) === oldKey || (i.alternatives || []).some(a => normalize(a.name) === oldKey));
  const affected = state.cocktails.filter(c => c.ingredients.some(slotMatches));

  if (affected.length > 0) {
    const updated = affected.map(c => ({
      ...c,
      ingredients: c.ingredients.map(i => {
        if (!slotMatches(i)) return i;
        const newIng = { ...i };
        if (normalize(i.name) === oldKey) newIng.name = newName;
        if (i.alternatives && i.alternatives.length) {
          newIng.alternatives = i.alternatives.map(a =>
            normalize(a.name) === oldKey ? { ...a, name: newName } : a
          );
        }
        return newIng;
      }),
    }));
    await upsertCocktailsRemote(updated);
    const byId = new Map(state.cocktails.map(c => [c.id, c]));
    for (const c of updated) byId.set(c.id, c);
    state.cocktails = Array.from(byId.values());
  }

  if (nameChanged) {
    const wasStocked = !!state.shelf[oldKey];
    await upsertShelfRemote(newKey, wasStocked);
    state.shelf[newKey] = wasStocked;
    delete state.shelf[oldKey];
    deleteShelfRowRemote(oldKey).catch(err => console.error('Failed to clean up old shelf row:', err));
  }

  // Clear before rendering, same reasoning as saveCategoryEdit — the
  // renders below read this to decide whether to show a normal row or
  // the edit panel for a given item.
  state.editingShelfItemKey = null;

  renderBrowse();
  renderShelfManager();
  renderShelf();
  return true;
}

/* ---------------------------------------------------------
   Unit conversion & formatting
--------------------------------------------------------- */
function toMl(amount, unit) {
  if (unit === 'ml') return amount;
  if (unit === 'cl') return amount * 10;
  if (unit === 'oz') return amount * OZ_TO_ML;
  return null;
}
function fromMl(ml, unit) {
  if (unit === 'ml') return ml;
  if (unit === 'cl') return ml / 10;
  if (unit === 'oz') return ml / OZ_TO_ML;
  return null;
}

function trimNumber(n) {
  const rounded = Math.round(n * 100) / 100;
  return String(rounded);
}

const OZ_FRACTIONS = { 0.25: '¼', 0.5: '½', 0.75: '¾', 0.125: '⅛', 0.375: '⅜', 0.625: '⅝', 0.875: '⅞' };

function formatOz(n) {
  const whole = Math.floor(n + 1e-6);
  let frac = Math.round((n - whole) * 8) / 8;
  let w = whole;
  if (frac >= 1) { w += 1; frac = 0; }
  const fracStr = OZ_FRACTIONS[frac];
  if (fracStr) return w > 0 ? `${w} ${fracStr}` : fracStr;
  if (w === 0 && frac === 0) return '0';
  return trimNumber(n);
}

function formatMl(n) {
  return String(Math.round(n));
}

function formatGeneric(n) {
  return trimNumber(n);
}

function formatVolumeLine(ingredient, unitMode) {
  let amt;
  if (ingredient.unit === unitMode) {
    amt = ingredient.amount;
  } else {
    const ml = toMl(ingredient.amount, ingredient.unit);
    amt = fromMl(ml, unitMode);
  }
  const display = unitMode === 'oz' ? formatOz(amt) : formatMl(amt);
  return `${display} ${unitMode} ${ingredientDisplayName(ingredient)}`;
}

function formatNonVolumeLine(ingredient) {
  const u = UNITS[ingredient.unit] || { label: ingredient.unit };
  const name = ingredientDisplayName(ingredient);
  if (u.topUp) return `Top with ${name}`;
  if (u.freeform) return `${formatGeneric(ingredient.amount)} ${name}`;
  const label = ingredient.amount === 1 ? u.label : (u.pluralLabel || u.label + 's');
  return `${formatGeneric(ingredient.amount)} ${label} ${name}`;
}

function gcd(a, b) { return b ? gcd(b, a % b) : a; }
function gcdArray(arr) { return arr.reduce((a, b) => gcd(a, b)); }

// Only genuinely measured, non-optional liquids (oz/ml/cl) participate in
// the ratio — it's meant to describe the core drink. Dashes, spoons,
// whole items, and any optional ingredient (volume or not) are listed
// separately, each in its own native unit (no oz/ml conversion, same as
// a dash always was). `keys` on every line is the set of normalized
// ingredient names it represents — a plain line has just its own, the
// combined ratio line has one per ingredient folded into it — so a
// caller (the Next Bottles missing-ingredient highlight) can tell
// whether a given line is the one that needs highlighting without
// re-parsing the formatted text.
function buildRatioLines(cocktail) {
  const core = cocktail.ingredients.filter(i => !i.optional && (UNITS[i.unit] || {}).volume);
  const extras = cocktail.ingredients.filter(i => i.optional || !(UNITS[i.unit] || {}).volume);
  const extraLines = extras.map(i => ({
    text: (UNITS[i.unit] || {}).volume ? formatVolumeLine(i, i.unit) : formatNonVolumeLine(i),
    isOptional: !!i.optional,
    keys: [normalize(i.name)],
  }));

  if (core.length === 0) {
    return { ratioLine: null, extraLines, coreKeys: [] };
  }
  const mls = core.map(i => toMl(i.amount, i.unit));
  // Scale to integers (rounded to 0.01ml) so GCD reduction finds the true
  // simplest ratio, e.g. 60ml:22.5ml:22.5ml -> 8:3:3.
  const scaled = mls.map(v => Math.round(v * 100));
  const g = gcdArray(scaled) || 1;
  const ints = scaled.map(v => Math.round(v / g));
  const ratioLine = core.map((ing, idx) => `${ints[idx]} ${ing.name}`).join(' : ');
  return { ratioLine, extraLines, coreKeys: core.map(i => normalize(i.name)) };
}

function buildIngredientLines(cocktail, unitMode) {
  if (unitMode === 'ratio') {
    const { ratioLine, extraLines, coreKeys } = buildRatioLines(cocktail);
    const lines = [];
    if (ratioLine) lines.push({ text: ratioLine, isRatio: true, isOptional: false, keys: coreKeys });
    for (const l of extraLines) lines.push({ text: l.text, isRatio: false, isOptional: l.isOptional, keys: l.keys });
    return lines;
  }
  return cocktail.ingredients.map(ing => {
    const isVol = (UNITS[ing.unit] || {}).volume;
    const text = isVol ? formatVolumeLine(ing, unitMode) : formatNonVolumeLine(ing);
    return { text, isRatio: false, isOptional: !!ing.optional, keys: [normalize(ing.name)] };
  });
}

/* ---------------------------------------------------------
   Rendering: category rails
--------------------------------------------------------- */
// hiddenKeys (optional) lets a caller suppress specific category rows —
// used by the shelf rail to hide categories with no currently-makeable
// cocktail, while the browse rail (which passes nothing) always shows
// every category regardless of how many cocktails currently match it.
// The rail shows just the icon and the category name — the result count
// next to the search bar (browseCountText/shelfCountText) is the only
// count on either page now.
function renderCategoryRail(containerEl, activeKey, onSelect, hiddenKeys) {
  const hidden = hiddenKeys || new Set();
  containerEl.innerHTML = '';
  const favBtn = document.createElement('button');
  favBtn.className = 'category-btn category-btn-favorites' + (activeKey === FAVORITES_KEY ? ' is-active' : '');
  favBtn.innerHTML = `<span class="dot star-dot">★</span> Favorites`;
  favBtn.addEventListener('click', () => onSelect(FAVORITES_KEY));
  containerEl.appendChild(favBtn);

  const allBtn = document.createElement('button');
  allBtn.className = 'category-btn' + (activeKey === 'all' ? ' is-active' : '');
  allBtn.innerHTML = `<span class="dot" style="--dot-color:#C6992F"></span> All cocktails`;
  allBtn.addEventListener('click', () => onSelect('all'));
  containerEl.appendChild(allBtn);

  for (const cat of collectCategories()) {
    if (hidden.has(cat.key)) continue;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'category-btn' + (activeKey === cat.key ? ' is-active' : '');
    btn.innerHTML = `<span class="dot" style="--dot-color:${cat.color}"></span> ${cat.label}`;
    btn.addEventListener('click', () => onSelect(cat.key));
    containerEl.appendChild(btn);
  }
}

/* ---------------------------------------------------------
   Rendering: cocktail card
--------------------------------------------------------- */
function renderCard(cocktail, unitMode, opts) {
  const { showAvailability, expanded, inModal, missingBottleLabel, missingHighlightKey, missingHighlightKeys, showPin } = opts;
  // Either a single key (one-away rows) or several (the best-pair row,
  // where a card might still need one or both of the pair's bottles).
  const highlightKeys = missingHighlightKeys || (missingHighlightKey ? [missingHighlightKey] : []);
  const card = document.createElement('article');
  card.className = 'cocktail-card' + (inModal ? ' cocktail-card-modal' : ' is-clickable');
  const tabLabel = primaryTabLabel(cocktail);
  card.style.setProperty('--tab-color', categoryColorFor(tabLabel));

  const bases = getBaseIngredients(cocktail);

  const tab = document.createElement('div');
  tab.className = 'card-tab';
  tab.textContent = tabLabel;
  card.appendChild(tab);

  const topActions = document.createElement('div');
  topActions.className = 'card-top-actions';

  if (showPin) {
    const pinned = isPinned(cocktail.id);
    const pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'card-pin-btn' + (pinned ? ' is-active' : '');
    pinBtn.setAttribute('aria-label', pinned ? 'Unpin' : 'Pin for comparison');
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.innerHTML = PIN_ICON_SVG;
    pinBtn.addEventListener('click', () => togglePinned(cocktail));
    topActions.appendChild(pinBtn);
  }

  const favBtn = document.createElement('button');
  favBtn.type = 'button';
  favBtn.className = 'card-favorite-btn' + (cocktail.isFavorite ? ' is-active' : '');
  favBtn.setAttribute('aria-label', cocktail.isFavorite ? 'Remove from favorites' : 'Add to favorites');
  favBtn.setAttribute('aria-pressed', String(!!cocktail.isFavorite));
  favBtn.textContent = cocktail.isFavorite ? '★' : '☆';
  favBtn.addEventListener('click', () => toggleFavorite(cocktail));
  topActions.appendChild(favBtn);

  card.appendChild(topActions);

  if (missingBottleLabel) {
    const missingTag = document.createElement('p');
    missingTag.className = 'card-missing-tag';
    missingTag.textContent = `Missing · ${missingBottleLabel}`;
    card.appendChild(missingTag);
  }

  const name = document.createElement('h3');
  name.className = 'card-name';
  name.textContent = cocktail.name;

  if (inModal) {
    // The grid already sits under the page's own oz/ml/ratio toolbar, but
    // the zoom overlay has no such control nearby — without this, units
    // could only be changed by closing the overlay first. Shares
    // state.unit with everything else, so this stays in sync with (and
    // updates) the toolbar toggles too.
    const nameRow = document.createElement('div');
    nameRow.className = 'modal-name-row';
    nameRow.appendChild(name);

    const modalUnitToggle = document.createElement('div');
    modalUnitToggle.className = 'unit-toggle modal-unit-toggle';
    modalUnitToggle.setAttribute('role', 'radiogroup');
    modalUnitToggle.setAttribute('aria-label', 'Measurement units');
    modalUnitToggle.innerHTML = ['oz', 'ml', 'ratio'].map(u =>
      `<button data-unit="${u}" class="unit-btn${u === unitMode ? ' is-active' : ''}" type="button">${u}</button>`
    ).join('');
    modalUnitToggle.querySelectorAll('.unit-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.unit = btn.dataset.unit;
        saveUnit();
        renderBrowse();
        renderShelf();
        refreshModalIfShowing(cocktail.id);
      });
    });
    nameRow.appendChild(modalUnitToggle);
    card.appendChild(nameRow);
  } else {
    card.appendChild(name);
  }

  if (cocktail.variantOf) {
    const original = state.cocktails.find(o => o.id === cocktail.variantOf);
    if (original) {
      const variantDetails = document.createElement('details');
      variantDetails.className = 'card-variant-details';

      const summary = document.createElement('summary');
      summary.className = 'card-variant-of';
      summary.appendChild(document.createTextNode('Variant of '));
      const link = document.createElement('button');
      link.type = 'button';
      link.className = 'card-variant-link';
      link.textContent = original.name;
      link.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeBottleModal();
        openCocktailModal(original, { showAvailability });
      });
      summary.appendChild(link);
      variantDetails.appendChild(summary);

      const changes = formatIngredientChanges(original, cocktail);
      const changesLine = document.createElement('p');
      changesLine.className = 'card-variant-changes';
      if (changes.length > 0) {
        changesLine.appendChild(document.createTextNode('Ingredient changes: '));
        const detail = document.createElement('span');
        detail.className = 'card-variant-changes-detail';
        detail.textContent = changes.join(' · ');
        changesLine.appendChild(detail);
      } else {
        changesLine.textContent = 'Same ingredients, different method.';
      }
      variantDetails.appendChild(changesLine);

      if (cocktail.variantNote) {
        const noteEl = document.createElement('p');
        noteEl.className = 'card-variant-note';
        noteEl.textContent = cocktail.variantNote;
        variantDetails.appendChild(noteEl);
      }

      card.appendChild(variantDetails);
    }
  }

  const variantChildren = state.cocktails.filter(c => c.variantOf === cocktail.id);
  if (variantChildren.length > 0) {
    const variantsLink = document.createElement('button');
    variantsLink.type = 'button';
    variantsLink.className = 'card-variants-link';
    variantsLink.textContent = `${variantChildren.length} ${variantChildren.length === 1 ? 'variant' : 'variants'}`;
    variantsLink.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openVariantCardsModal(cocktail, variantChildren);
    });
    card.appendChild(variantsLink);
  }

  const glassLabel = getGlassLabel(cocktail);
  if (glassLabel) {
    const glass = document.createElement('p');
    glass.className = 'card-glass';
    glass.innerHTML = `${renderGlassIcon(cocktail.glassType, 18)}<span>${glassLabel}</span>`;
    card.appendChild(glass);
  }

  const list = document.createElement('ul');
  list.className = 'card-ingredients';
  for (const line of buildIngredientLines(cocktail, unitMode)) {
    const li = document.createElement('li');
    if (line.isRatio) li.className = 'ratio-line';
    if (line.keys && highlightKeys.some(k => line.keys.includes(k))) {
      li.className = (li.className ? li.className + ' ' : '') + 'ingredient-missing';
    }
    li.appendChild(document.createTextNode(line.text));
    if (line.isOptional) {
      const tag = document.createElement('span');
      tag.className = 'ingredient-optional-tag';
      tag.textContent = 'optional';
      li.appendChild(tag);
    }
    list.appendChild(li);
  }
  card.appendChild(list);

  if (cocktail.garnish) {
    const g = document.createElement('p');
    g.className = 'card-garnish';
    g.textContent = 'Garnish: ' + cocktail.garnish;
    card.appendChild(g);
  }

  if (showAvailability) {
    const missing = missingBaseIngredients(cocktail);
    const note = document.createElement('p');
    if (bases.length === 0) {
      note.className = 'card-availability';
      note.textContent = '';
    } else if (missing.length === 0) {
      note.className = 'card-availability is-ready';
      note.textContent = 'On the shelf';
    } else {
      note.className = 'card-availability is-missing';
      note.textContent = 'Missing: ' + missing.map(i => ingredientDisplayName(i)).join(', ');
    }
    card.appendChild(note);
  }

  const details = document.createElement('details');
  details.className = 'card-instructions';
  if (expanded) details.open = true;
  const summary = document.createElement('summary');
  summary.textContent = 'Instructions';
  details.appendChild(summary);
  const p = document.createElement('p');
  p.textContent = cocktail.instructions;
  details.appendChild(p);
  card.appendChild(details);

  if (cocktail.notes) {
    const n = document.createElement('p');
    n.className = 'card-notes';
    n.textContent = cocktail.notes;
    card.appendChild(n);
  }

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  const editBtn = document.createElement('button');
  editBtn.className = 'card-action-btn';
  editBtn.type = 'button';
  editBtn.textContent = 'Edit';
  editBtn.addEventListener('click', () => {
    if (inModal) closeCocktailModal();
    startEdit(cocktail);
  });
  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'card-action-btn is-delete';
  deleteBtn.type = 'button';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', () => {
    if (inModal) closeCocktailModal();
    deleteCocktail(cocktail.id);
  });
  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  const madeBtn = document.createElement('button');
  madeBtn.type = 'button';
  madeBtn.className = 'card-made-btn' + (cocktail.isMade ? ' is-active' : '');
  madeBtn.setAttribute('aria-pressed', String(!!cocktail.isMade));
  madeBtn.innerHTML = cocktail.isMade ? '&#10003; Made' : 'Mark as made';
  madeBtn.addEventListener('click', () => toggleMade(cocktail));
  actions.appendChild(madeBtn);

  card.appendChild(actions);

  if (!inModal) {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.card-actions') || e.target.closest('.card-favorite-btn') || e.target.closest('.card-made-btn') || e.target.closest('.card-pin-btn') || e.target.closest('summary')) return;
      openCocktailModal(cocktail, { showAvailability, showPin });
    });
  }

  return card;
}

/* ---------------------------------------------------------
   Favorites — persisted to Supabase so they follow the collection
   across devices, not just this browser.
--------------------------------------------------------- */
async function toggleFavorite(cocktail) {
  const newVal = !cocktail.isFavorite;
  cocktail.isFavorite = newVal;
  renderBrowse();
  renderShelf();
  refreshModalIfShowing(cocktail.id);
  try {
    await updateFavoriteRemote(cocktail.id, newVal);
  } catch (err) {
    console.error('Failed to save favorite:', err);
    cocktail.isFavorite = !newVal;
    renderBrowse();
    renderShelf();
    refreshModalIfShowing(cocktail.id);
    alert("Couldn't save that — check your connection and try again.");
  }
}

/* ---------------------------------------------------------
   Made/unmade tracker — persisted to Supabase, same optimistic-update
   pattern as toggleFavorite.
--------------------------------------------------------- */
async function toggleMade(cocktail) {
  const newVal = !cocktail.isMade;
  cocktail.isMade = newVal;
  renderBrowse();
  renderShelf();
  refreshModalIfShowing(cocktail.id);
  try {
    await updateMadeRemote(cocktail.id, newVal);
  } catch (err) {
    console.error('Failed to save made status:', err);
    cocktail.isMade = !newVal;
    renderBrowse();
    renderShelf();
    refreshModalIfShowing(cocktail.id);
    alert("Couldn't save that — check your connection and try again.");
  }
}

/* ---------------------------------------------------------
   Full-size cocktail view ("zoom") — an overlay showing the same card,
   just bigger and with instructions expanded, not a new route.
--------------------------------------------------------- */
let activeModal = null; // { cocktailId, opts } while the overlay is open

function renderModalContent(cocktail) {
  const slot = document.getElementById('modal-card-slot');
  slot.innerHTML = '';
  // Always the live state.unit, not whatever was current when the modal
  // opened — otherwise the in-modal unit toggle couldn't update its own
  // card (only the toolbar/grid behind it).
  slot.appendChild(renderCard(cocktail, state.unit, { ...activeModal.opts, expanded: true, inModal: true }));
}

function openCocktailModal(cocktail, opts) {
  activeModal = { cocktailId: cocktail.id, opts };
  renderModalContent(cocktail);
  document.getElementById('cocktail-modal-overlay').hidden = false;
  document.body.classList.add('modal-open');
}

function closeCocktailModal() {
  if (!activeModal) return;
  activeModal = null;
  document.getElementById('cocktail-modal-overlay').hidden = true;
  document.getElementById('modal-card-slot').innerHTML = '';
  document.body.classList.remove('modal-open');
}

function refreshModalIfShowing(cocktailId) {
  if (!activeModal || activeModal.cocktailId !== cocktailId) return;
  const cocktail = state.cocktails.find(c => c.id === cocktailId);
  if (!cocktail) { closeCocktailModal(); return; }
  renderModalContent(cocktail);
}

function wireModal() {
  const overlay = document.getElementById('cocktail-modal-overlay');
  document.getElementById('modal-close-btn').addEventListener('click', closeCocktailModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeCocktailModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeModal) closeCocktailModal();
  });
}

/* ---------------------------------------------------------
   Bottle overlay — opened from any bottle name on Next Bottles, grouping
   the cocktails behind it into what it would unlock alone, what else it
   still needs, and where a substitute already covers it; clicking one
   opens its normal zoom view (above). Same modal chrome/behavior as the
   cocktail zoom, just different content.
--------------------------------------------------------- */
let activeBottleModal = false;

// Natural "A, B and C" phrasing for a short list of names.
function joinWithAnd(names) {
  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}

// A cocktail name as it appears throughout Next Bottles and its overlays,
// clickable straight to that cocktail's normal zoom view. Closes the
// bottle overlay first if one's open, so there's never a modal stacked
// behind another.
function makeCocktailNameLink(cocktail) {
  const link = document.createElement('button');
  link.type = 'button';
  link.className = 'cocktail-name-link';
  link.textContent = cocktail.name;
  link.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeBottleModal();
    openCocktailModal(cocktail, { showAvailability: false });
  });
  return link;
}

// `keys` is one normalized name or an array (a merged group like
// Champagne/Prosecco shares one overlay). Only ever considers this
// bottle as a slot's *main* ingredient — never as an alternative.
// Alternatives never "unlock" anything on their own; a cocktail that's
// already makeable thanks to an owned alternative shows up under the
// slot's actual main ingredient's own overlay instead, in "Making with
// a substitute" — unless that "alternative" is itself just another name
// for this same merged bottle, in which case owning it means you simply
// already have this bottle, full stop.
function categorizeBottleOverlay(keys) {
  const keyList = Array.isArray(keys) ? keys : [keys];
  const unlockedAlone = [];
  const needsOthers = [];
  const withSubstitute = [];
  for (const c of state.cocktails) {
    const slot = shelfSlots(c).find(s => keyList.includes(normalize(s.name)));
    if (!slot) continue;
    if (isSlotCovered(slot)) {
      // Covered either because the user now owns this exact bottle (not
      // interesting here — they already have it) or via an alternative.
      if (!keyList.some(k => state.shelf[k]) && isMakeable(c)) {
        const owned = (slot.alternatives || []).find(alt => state.shelf[normalize(alt.name)]);
        withSubstitute.push({ cocktail: c, substituteName: owned ? owned.name : '' });
      }
      continue;
    }
    const others = missingBaseIngredients(c).filter(s => !keyList.includes(normalize(s.name))).map(s => s.name);
    if (others.length === 0) unlockedAlone.push({ cocktail: c });
    else needsOthers.push({ cocktail: c, others });
  }
  const bySort = (a, b) => a.cocktail.name.localeCompare(b.cocktail.name);
  unlockedAlone.sort(bySort);
  needsOthers.sort(bySort);
  withSubstitute.sort(bySort);
  return { unlockedAlone, needsOthers, withSubstitute };
}

function renderBottleOverlayGroup(container, heading, items, buildDetail) {
  if (items.length === 0) return;
  const section = document.createElement('div');
  section.className = 'bottle-modal-group';
  const h = document.createElement('h3');
  h.className = 'bottle-modal-group-heading';
  h.textContent = heading;
  section.appendChild(h);
  const list = document.createElement('div');
  list.className = 'bottle-modal-group-list';
  for (const item of items) {
    const row = document.createElement('div');
    row.className = 'bottle-modal-group-row';
    row.appendChild(makeCocktailNameLink(item.cocktail));
    const detailText = buildDetail ? buildDetail(item) : '';
    if (detailText) {
      const span = document.createElement('span');
      span.className = 'bottle-modal-group-detail';
      span.textContent = detailText;
      row.appendChild(span);
    }
    list.appendChild(row);
  }
  section.appendChild(list);
  container.appendChild(section);
}

function renderBottleOverlayContent(keys, label) {
  const slotEl = document.getElementById('bottle-modal-slot');
  slotEl.innerHTML = '';
  const heading = document.createElement('h2');
  heading.className = 'bottle-modal-heading';
  heading.textContent = label;
  slotEl.appendChild(heading);

  const { unlockedAlone, needsOthers, withSubstitute } = categorizeBottleOverlay(keys);
  if (unlockedAlone.length === 0 && needsOthers.length === 0 && withSubstitute.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'bottle-modal-empty';
    empty.textContent = 'No cocktails use this bottle yet.';
    slotEl.appendChild(empty);
    return;
  }

  renderBottleOverlayGroup(slotEl, 'Unlocked by this bottle alone', unlockedAlone, null);
  renderBottleOverlayGroup(slotEl, 'Also needs other bottles', needsOthers, (item) => `also needs ${joinWithAnd(item.others)}`);
  renderBottleOverlayGroup(slotEl, 'Making with a substitute', withSubstitute, (item) => item.substituteName ? `using ${item.substituteName}` : '');
}

function openBottleModal(keys, label) {
  activeBottleModal = true;
  const dialog = document.getElementById('bottle-modal-dialog');
  dialog.classList.remove('is-card-view');
  dialog.setAttribute('aria-label', label);
  renderBottleOverlayContent(keys, label);
  document.getElementById('bottle-modal-overlay').hidden = false;
  document.body.classList.add('modal-open');
}

// Same overlay chrome, but with full cards instead of name/status rows —
// used for an original cocktail's "N variants" link.
function openVariantCardsModal(original, variants) {
  activeBottleModal = true;
  const dialog = document.getElementById('bottle-modal-dialog');
  dialog.classList.add('is-card-view');
  const title = `Variants of ${original.name}`;
  dialog.setAttribute('aria-label', title);
  const slot = document.getElementById('bottle-modal-slot');
  slot.innerHTML = '';
  const heading = document.createElement('h2');
  heading.className = 'bottle-modal-heading';
  heading.textContent = title;
  slot.appendChild(heading);
  const grid = document.createElement('div');
  grid.className = 'card-grid bottle-modal-card-grid';
  for (const c of variants) {
    const card = renderCard(c, state.unit, { showAvailability: false });
    card.addEventListener('click', (e) => {
      if (e.target.closest('.card-actions') || e.target.closest('.card-favorite-btn') || e.target.closest('.card-made-btn') || e.target.closest('.card-pin-btn') || e.target.closest('summary')) return;
      closeBottleModal();
    });
    grid.appendChild(card);
  }
  slot.appendChild(grid);
  document.getElementById('bottle-modal-overlay').hidden = false;
  document.body.classList.add('modal-open');
}

function closeBottleModal() {
  if (!activeBottleModal) return;
  activeBottleModal = false;
  document.getElementById('bottle-modal-overlay').hidden = true;
  document.getElementById('bottle-modal-slot').innerHTML = '';
  document.body.classList.remove('modal-open');
}

function wireBottleModal() {
  const overlay = document.getElementById('bottle-modal-overlay');
  document.getElementById('bottle-modal-close-btn').addEventListener('click', closeBottleModal);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeBottleModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeBottleModal) closeBottleModal();
  });
}

// A bottle name as it appears throughout Next Bottles, clickable to open
// the overlay above. preventDefault/stopPropagation because this often
// sits inside a <summary> (one-away row), whose native click would
// otherwise also toggle the row open/closed.
function makeBottleNameButton(label, keys) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'bottle-name bottle-name-link';
  btn.textContent = label;
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    openBottleModal(keys, label);
  });
  return btn;
}

/* ---------------------------------------------------------
   Rendering: Browse view
--------------------------------------------------------- */
// Zero results while a search is active gets its own message + a "Clear
// search" button, instead of the view's generic "nothing here" copy — el
// is the existing <p class="empty-state"> for that grid (rebuilt from
// scratch each call, since it swaps between the two states).
function renderSearchEmptyState(el, query, defaultMessage, onClear) {
  const q = (query || '').trim();
  el.innerHTML = '';
  if (!q) {
    el.textContent = defaultMessage;
    return;
  }
  el.appendChild(document.createTextNode(`No cocktails match "${q}". `));
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'link-btn';
  btn.textContent = 'Clear search';
  btn.addEventListener('click', onClear);
  el.appendChild(btn);
}

// Pinned cocktails — a shortlist for comparing, frozen to the bottom of
// the screen (not tied to either view's own scroll position) so they
// stay reachable while scrolling, searching, switching category tabs,
// or filtering by Made/Unmade. Only shown on Browse and My Shelf, since
// that's where pinning happens; recomputed on every render of either so
// a chip's greyed-out state always reflects whichever view is active.
// Publishes the pinned bar's current height as --pin-ribbon-height, so
// the zoom overlays can stop just above it instead of sliding underneath
// (its height varies with the chips' content and wraps on mobile).
function watchPinRibbonHeight() {
  const ribbon = document.getElementById('pin-ribbon');
  const update = () => {
    const h = ribbon.hidden ? 0 : ribbon.offsetHeight;
    document.documentElement.style.setProperty('--pin-ribbon-height', h + 'px');
  };
  new ResizeObserver(update).observe(ribbon);
  update();
}

function renderPinRibbon() {
  const ribbon = document.getElementById('pin-ribbon');
  const view = getActiveViewName();
  const pinned = state.cocktails.filter(c => state.pinnedIds.has(c.id)).sort(compareCocktails);

  if (pinned.length === 0 || (view !== 'browse' && view !== 'shelf')) {
    ribbon.hidden = true;
    document.body.classList.remove('has-pin-ribbon');
    return;
  }
  document.body.classList.add('has-pin-ribbon');
  ribbon.hidden = false;

  // Greyed when a pin wouldn't otherwise appear in the current view's
  // filtered results — a clear "this is outside what you're looking at
  // right now" signal — and, on My Shelf only, also when not currently
  // makeable (Browse never greys a pin for that reason).
  const matchesCurrentFilters = view === 'browse'
    ? (c) => cocktailMatchesCategory(c, state.browseCategory) &&
             cocktailMatchesSearch(c, state.browseSearch) &&
             cocktailMatchesMadeFilter(c, state.browseMadeFilter)
    : (c) => cocktailMatchesCategory(c, state.shelfCategory) &&
             cocktailMatchesSearch(c, state.shelfSearch) &&
             cocktailMatchesMadeFilter(c, state.shelfMadeFilter);

  const chips = document.getElementById('pin-ribbon-chips');
  chips.innerHTML = '';
  for (const c of pinned) {
    const greyed = !matchesCurrentFilters(c) || (view === 'shelf' && !isMakeable(c));

    const chip = document.createElement('div');
    chip.className = 'pin-chip' + (greyed ? ' is-greyed' : '');

    const header = document.createElement('div');
    header.className = 'pin-chip-header';

    const name = document.createElement('span');
    name.className = 'pin-chip-name';
    name.textContent = c.name;
    header.appendChild(name);

    const unpinBtn = document.createElement('button');
    unpinBtn.type = 'button';
    unpinBtn.className = 'pin-chip-unpin';
    unpinBtn.textContent = '×';
    unpinBtn.setAttribute('aria-label', `Unpin ${c.name}`);
    header.appendChild(unpinBtn);

    chip.appendChild(header);

    const glassLabel = getGlassLabel(c);
    if (glassLabel) {
      const glass = document.createElement('p');
      glass.className = 'pin-chip-glass';
      glass.innerHTML = `${renderGlassIcon(c.glassType, 14)}<span>${glassLabel}</span>`;
      chip.appendChild(glass);
    }

    // Ingredients/garnish only — no instructions, no buttons — hidden
    // below the mobile breakpoint, where the chip collapses back to a
    // name-only pill (see the mobile override in style.css).
    const ingList = document.createElement('ul');
    ingList.className = 'pin-chip-ingredients';
    for (const line of buildIngredientLines(c, state.unit)) {
      const li = document.createElement('li');
      li.textContent = line.text;
      ingList.appendChild(li);
    }
    chip.appendChild(ingList);

    if (c.garnish) {
      const garnish = document.createElement('p');
      garnish.className = 'pin-chip-garnish';
      garnish.textContent = 'Garnish: ' + c.garnish;
      chip.appendChild(garnish);
    }

    chip.addEventListener('click', (e) => {
      if (e.target.closest('.pin-chip-unpin')) { togglePinned(c); return; }
      openCocktailModal(c, { showAvailability: true, showPin: true });
    });
    chips.appendChild(chip);
  }
}


function renderBrowse() {
  renderCategoryRail(document.getElementById('browse-categories'), state.browseCategory, (key) => {
    state.browseCategory = key;
    renderBrowse();
  });
  syncUnitToggle('unit-toggle-browse');
  syncMadeFilterToggle('made-filter-browse', state.browseMadeFilter);
  document.getElementById('count-browse').textContent = browseCountText();

  const matchesCurrentFilters = (c) =>
    cocktailMatchesCategory(c, state.browseCategory) &&
    cocktailMatchesSearch(c, state.browseSearch) &&
    cocktailMatchesMadeFilter(c, state.browseMadeFilter);
  renderPinRibbon();

  const grid = document.getElementById('browse-grid');
  const empty = document.getElementById('browse-empty');
  grid.innerHTML = '';

  const matches = state.cocktails.filter(matchesCurrentFilters);
  matches.sort(compareCocktails);

  if (matches.length === 0) {
    renderSearchEmptyState(empty, state.browseSearch, 'No cocktails in this category yet. Add one from the "Add Cocktail" tab.', () => {
      state.browseSearch = '';
      document.getElementById('search-browse').value = '';
      renderBrowse();
    });
    empty.hidden = false;
  } else {
    empty.hidden = true;
    for (const c of matches) {
      grid.appendChild(renderCard(c, state.unit, { showAvailability: true, showPin: true }));
    }
  }
}

/* ---------------------------------------------------------
   Rendering: Shelf view
--------------------------------------------------------- */
function renderShelfGroup(group) {
  const groupEl = document.createElement('div');
  groupEl.className = 'shelf-group';

  if (state.editingCategoryKey === group.key) {
    groupEl.appendChild(renderShelfCategoryEditPanel(group));
  } else {
    const heading = document.createElement('div');
    heading.className = 'shelf-group-heading';

    const h4 = document.createElement('h4');
    h4.style.setProperty('--dot-color', group.color);
    h4.textContent = group.label;
    heading.appendChild(h4);

    const pencilBtn = document.createElement('button');
    pencilBtn.type = 'button';
    pencilBtn.className = 'edit-pencil-btn';
    pencilBtn.setAttribute('aria-label', `Rename or recolor "${group.label}"`);
    pencilBtn.title = 'Rename or recolor';
    pencilBtn.innerHTML = '&#9998;';
    pencilBtn.addEventListener('click', () => {
      state.editingCategoryKey = group.key;
      state.editingCategoryDraftColor = group.color;
      renderShelfManager();
    });
    heading.appendChild(pencilBtn);

    groupEl.appendChild(heading);
  }

  for (const item of group.items) {
    if (state.editingShelfItemKey === item.key) {
      groupEl.appendChild(renderShelfItemEditPanel(item));
      continue;
    }

    const row = document.createElement('label');
    row.className = 'shelf-item';
    const isOn = !!state.shelf[item.key];
    row.innerHTML = `
      <span class="switch">
        <input type="checkbox" ${isOn ? 'checked' : ''} data-key="${item.key}" />
        <span class="track"></span>
        <span class="thumb"></span>
      </span>
      <span class="shelf-item-name">${item.name}</span>
    `;
    row.querySelector('input').addEventListener('change', async (e) => {
      const checked = e.target.checked;
      state.shelf[item.key] = checked;
      renderShelf();
      renderBrowse();
      try {
        await upsertShelfRemote(item.key, checked);
      } catch (err) {
        console.error('Failed to save shelf toggle:', err);
        state.shelf[item.key] = !checked;
        renderShelfManager();
        renderShelf();
        renderBrowse();
        alert("Couldn't save that — check your connection and try again.");
      }
    });

    const pencilBtn = document.createElement('button');
    pencilBtn.type = 'button';
    pencilBtn.className = 'edit-pencil-btn';
    pencilBtn.setAttribute('aria-label', `Rename "${item.name}"`);
    pencilBtn.title = 'Rename';
    pencilBtn.innerHTML = '&#9998;';
    pencilBtn.addEventListener('click', (e) => {
      // Nested buttons don't forward clicks to the label's checkbox per
      // spec, but stop it explicitly too — this shouldn't toggle stock.
      e.preventDefault();
      e.stopPropagation();
      state.editingShelfItemKey = item.key;
      renderShelfManager();
    });
    row.appendChild(pencilBtn);

    groupEl.appendChild(row);
  }
  return groupEl;
}

// The rename/recolor panel that replaces a category's heading in place
// when its pencil is clicked — lives here in the shelf manager rather
// than the category rail sidebar (where it used to be) so it's next to
// the ingredient renames, which affect the same categories. A text
// field pre-filled with the current name, and a fixed 10-swatch palette
// (no free-form color picker) with the current color ringed. The
// ingredient toggles below stay visible and untouched while editing.
function renderShelfCategoryEditPanel(group) {
  const panel = document.createElement('div');
  panel.className = 'category-edit-panel';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'category-edit-name';
  input.value = group.label;
  panel.appendChild(input);

  let selectedColor = state.editingCategoryDraftColor || group.color;
  const swatchGrid = document.createElement('div');
  swatchGrid.className = 'swatch-grid';
  for (const color of CATEGORY_PALETTE) {
    const swatch = document.createElement('button');
    swatch.type = 'button';
    swatch.className = 'swatch' + (color === selectedColor ? ' is-selected' : '');
    swatch.style.background = color;
    swatch.setAttribute('aria-label', `Use ${color} for this category`);
    swatch.addEventListener('click', () => {
      selectedColor = color;
      state.editingCategoryDraftColor = color;
      swatchGrid.querySelectorAll('.swatch').forEach(s => s.classList.remove('is-selected'));
      swatch.classList.add('is-selected');
    });
    swatchGrid.appendChild(swatch);
  }
  panel.appendChild(swatchGrid);

  const statusEl = document.createElement('p');
  statusEl.className = 'category-edit-status';
  panel.appendChild(statusEl);

  const actions = document.createElement('div');
  actions.className = 'category-edit-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => {
    state.editingCategoryKey = null;
    state.editingCategoryDraftColor = null;
    renderShelfManager();
  });
  actions.appendChild(cancelBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'save';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', async () => {
    const newLabel = input.value.trim();
    if (!newLabel) {
      statusEl.textContent = "Name can't be empty.";
      return;
    }
    saveBtn.disabled = true;
    cancelBtn.disabled = true;
    statusEl.textContent = 'Saving…';
    try {
      const saved = await saveCategoryEdit(group.key, group.label, newLabel, selectedColor);
      if (!saved) {
        // Declined a merge confirmation — stay in edit mode, nothing changed.
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        statusEl.textContent = '';
        return;
      }
      // saveCategoryEdit already clears the editing state and re-renders
      // the rails/grids on success.
    } catch (err) {
      console.error('Failed to save category:', err);
      statusEl.textContent = "Couldn't save — check your connection and try again.";
      saveBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);

  panel.appendChild(actions);
  return panel;
}

// The rename panel that replaces a shelf item's row in place when its
// pencil is clicked — same shape as the category rail's edit panel, just
// a name field (no color, ingredients don't have one) and no category
// scoping: renaming here affects every cocktail using that name, in
// whichever category it was tagged.
function renderShelfItemEditPanel(item) {
  const panel = document.createElement('div');
  panel.className = 'category-edit-panel shelf-item-edit-panel';

  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'category-edit-name';
  input.value = item.name;
  panel.appendChild(input);

  const statusEl = document.createElement('p');
  statusEl.className = 'category-edit-status';
  panel.appendChild(statusEl);

  const actions = document.createElement('div');
  actions.className = 'category-edit-actions';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.textContent = 'Cancel';
  cancelBtn.addEventListener('click', () => {
    state.editingShelfItemKey = null;
    renderShelfManager();
  });
  actions.appendChild(cancelBtn);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'button';
  saveBtn.className = 'save';
  saveBtn.textContent = 'Save';
  saveBtn.addEventListener('click', async () => {
    const newName = input.value.trim();
    if (!newName) {
      statusEl.textContent = "Name can't be empty.";
      return;
    }
    saveBtn.disabled = true;
    cancelBtn.disabled = true;
    statusEl.textContent = 'Saving…';
    try {
      const saved = await saveShelfItemRename(item.key, item.name, newName);
      if (!saved) {
        // Declined a merge confirmation — stay in edit mode, nothing changed.
        saveBtn.disabled = false;
        cancelBtn.disabled = false;
        statusEl.textContent = '';
        return;
      }
      // saveShelfItemRename already clears the editing state and
      // re-renders on success.
    } catch (err) {
      console.error('Failed to rename ingredient:', err);
      statusEl.textContent = "Couldn't save — check your connection and try again.";
      saveBtn.disabled = false;
      cancelBtn.disabled = false;
    }
  });
  actions.appendChild(saveBtn);

  panel.appendChild(actions);
  return panel;
}

// The shelf manager's column count is driven entirely from here (not
// from a CSS media query) because the JS side pre-sorts categories into
// specific column buckets — if CSS were free to show a different number
// of columns than JS bucketed for, the grid would auto-wrap those
// buckets in a way that could knock the featured category out of the
// rightmost position. 780px matches the app's existing mobile
// breakpoint (nav, forms, etc. all collapse there too); 1100px is a
// tablet-ish middle tier so a merely-narrow desktop window doesn't
// squeeze 3 columns down to unreadable widths.
function maxShelfColumnsForViewport() {
  const w = window.innerWidth;
  if (w <= 780) return 1;
  if (w <= 1100) return 2;
  return 3;
}

function renderShelfManager() {
  const container = document.getElementById('shelf-groups');
  container.innerHTML = '';
  const groups = collectShelfIngredients();

  if (groups.length === 0) {
    container.innerHTML = '<p class="field-hint">No base ingredients tagged yet. Tag spirits/liqueurs/vermouths/bitters as "on my shelf" when adding a cocktail.</p>';
    return;
  }

  // Whichever category has the most items (not hardcoded — it's
  // "Liqueur" today but won't always be) is pinned to the rightmost of
  // up to 3 equal-width columns. Everything else stays in its normal
  // alphabetical order (collectShelfIngredients already sorts it) and is
  // sliced into consecutive chunks, one per remaining column — column 1
  // gets the alphabetically-first run, column 2 the next, and so on —
  // sized so the chunks are as close to even (by item count) as
  // possible without breaking up that alphabetical run.
  let featuredIdx = 0;
  for (let i = 1; i < groups.length; i++) {
    if (groups[i].items.length > groups[featuredIdx].items.length) featuredIdx = i;
  }
  const featured = groups[featuredIdx];
  const rest = groups.filter((_, i) => i !== featuredIdx);

  const columnCount = Math.min(maxShelfColumnsForViewport(), groups.length);
  container.style.setProperty('--shelf-column-count', columnCount);

  // Only one column fits — there's no separate "rightmost" column to pin
  // the featured category into, so everything just stacks together in
  // reading order, with the featured category still last.
  if (columnCount === 1) {
    const colEl = document.createElement('div');
    colEl.className = 'shelf-column';
    for (const group of rest) colEl.appendChild(renderShelfGroup(group));
    colEl.appendChild(renderShelfGroup(featured));
    container.appendChild(colEl);
    return;
  }

  const mainColumnCount = columnCount - 1;
  const mainColumns = Array.from({ length: mainColumnCount }, () => ({ itemCount: 0, groups: [] }));
  let remainingItems = rest.reduce((sum, g) => sum + g.items.length, 0);
  let remainingColumns = mainColumnCount;
  let colIdx = 0;
  for (const group of rest) {
    const current = mainColumns[colIdx];
    const target = remainingItems / remainingColumns;
    // Move on to the next column once this one already has something in
    // it and adding this category would overshoot the even split more
    // than starting the next column with it would undershoot.
    if (colIdx < mainColumnCount - 1 && current.itemCount > 0 &&
        (current.itemCount + group.items.length - target) > (target - current.itemCount)) {
      remainingItems -= current.itemCount;
      remainingColumns--;
      colIdx++;
    }
    mainColumns[colIdx].groups.push(group);
    mainColumns[colIdx].itemCount += group.items.length;
  }

  for (const col of mainColumns) {
    const colEl = document.createElement('div');
    colEl.className = 'shelf-column';
    for (const group of col.groups) colEl.appendChild(renderShelfGroup(group));
    container.appendChild(colEl);
  }

  const featuredCol = document.createElement('div');
  featuredCol.className = 'shelf-column';
  featuredCol.appendChild(renderShelfGroup(featured));
  container.appendChild(featuredCol);
}

// The "N more cocktails are one bottle away →" line at the top of the
// "Manage what's on your shelf" panel, linking to Next Bottles — hidden
// entirely at 0 since there's nothing useful to link to. Wired once
// (see wireNav) rather than re-attaching a listener on every render.
function updateNextBottlesIndicators() {
  const wrap = document.getElementById('next-bottles-line');
  const link = document.getElementById('next-bottles-link');
  const n = state.cocktails.filter(c => oneBottleAwaySlot(c) !== null).length;
  if (n === 0) {
    wrap.hidden = true;
    return;
  }
  const verb = n === 1 ? 'cocktail is' : 'cocktails are';
  link.textContent = `${n} more ${verb} one bottle away →`;
  wrap.hidden = false;
}

function renderShelf() {
  const hiddenCategories = shelfHiddenCategoryKeys();
  // The active tab just lost its only makeable cocktail (e.g. its last
  // ingredient got unchecked) and disappeared from the rail — fall back
  // to "All cocktails" rather than leaving the view stuck on a filter
  // with no visible way back to it.
  if (hiddenCategories.has(state.shelfCategory)) {
    state.shelfCategory = 'all';
  }
  renderCategoryRail(document.getElementById('shelf-categories'), state.shelfCategory, (key) => {
    state.shelfCategory = key;
    renderShelf();
  }, hiddenCategories);
  syncUnitToggle('unit-toggle-shelf');
  syncMadeFilterToggle('made-filter-shelf', state.shelfMadeFilter);
  document.getElementById('count-shelf').textContent = shelfCountText();
  updateNextBottlesIndicators();

  const matchesCurrentFilters = (c) =>
    cocktailMatchesCategory(c, state.shelfCategory) &&
    cocktailMatchesSearch(c, state.shelfSearch) &&
    cocktailMatchesMadeFilter(c, state.shelfMadeFilter);
  renderPinRibbon();

  const grid = document.getElementById('shelf-grid');
  const empty = document.getElementById('shelf-empty');
  grid.innerHTML = '';

  const makeable = state.cocktails.filter(isMakeable);
  const matches = makeable.filter(matchesCurrentFilters);
  matches.sort(compareCocktails);

  const shelfQuery = (state.shelfSearch || '').trim();
  if (matches.length === 0 && shelfQuery && state.cocktails.some(c => cocktailMatchesSearch(c, shelfQuery))) {
    // Nothing makeable matches, but the full collection does — point the
    // user at Browse with the same search instead of a dead end. Browse's
    // category/Made filters are reset so the matches are guaranteed to show.
    empty.innerHTML = '';
    empty.appendChild(document.createTextNode(`Nothing on your shelf matches "${shelfQuery}", try `));
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'link-btn';
    btn.textContent = 'browsing everything?';
    btn.addEventListener('click', () => {
      state.browseSearch = shelfQuery;
      state.browseCategory = 'all';
      state.browseMadeFilter = 'all';
      document.getElementById('search-browse').value = shelfQuery;
      switchView('browse');
    });
    empty.appendChild(btn);
    empty.hidden = false;
  } else if (matches.length === 0) {
    renderSearchEmptyState(empty, state.shelfSearch, 'Nothing fully makeable yet. Toggle a few spirits above to see what you can pour.', () => {
      state.shelfSearch = '';
      document.getElementById('search-shelf').value = '';
      renderShelf();
    });
    empty.hidden = false;
  } else {
    empty.hidden = true;
    for (const c of matches) {
      grid.appendChild(renderCard(c, state.unit, { showAvailability: false, showPin: true }));
    }
  }
}

/* ---------------------------------------------------------
   Rendering: Next Bottles view
--------------------------------------------------------- */
// Next Bottles freezes its own rows/counts for the duration of a single
// viewing — ticking/unticking a bottle from here never reshuffles or
// recalculates the page; only the button(s) for that exact bottle update,
// wherever they appear. The page recomputes fresh only when re-entered
// (see renderNextBottles/switchView).
function setGotItButtonVisual(btn, isAdded) {
  btn.classList.toggle('is-added', isAdded);
  btn.textContent = isAdded ? 'Added · Undo?' : 'Got it';
  btn.setAttribute('aria-pressed', String(isAdded));
}

// Low-level: sets exactly `changedKeys` to `newVal` on the shelf, saves
// each remotely, and syncs every "Got it"/"Added · Undo?" button for the
// whole group (`groupKeys`) — a merged group (Champagne/Prosecco) reads
// as "added" the moment ANY of its names is stocked, not just the one
// that was actually just changed. Same optimistic-save/rollback pattern
// as the shelf manager's own toggle. Refreshes Browse/My Shelf/the shelf
// manager, but deliberately never Next Bottles' own rows (see above).
async function setBottleShelfKeys(changedKeys, newVal, groupKeys, groupKey) {
  for (const k of changedKeys) state.shelf[k] = newVal;
  const isAdded = groupKeys.some(k => state.shelf[k]);
  document.querySelectorAll(`.got-it-btn[data-bottle-key="${CSS.escape(groupKey)}"]`)
    .forEach(btn => setGotItButtonVisual(btn, isAdded));
  renderBrowse();
  renderShelfManager();
  renderShelf();
  try {
    await Promise.all(changedKeys.map(k => upsertShelfRemote(k, newVal)));
  } catch (err) {
    console.error('Failed to save shelf toggle:', err);
    for (const k of changedKeys) state.shelf[k] = !newVal;
    const revertedIsAdded = groupKeys.some(k => state.shelf[k]);
    document.querySelectorAll(`.got-it-btn[data-bottle-key="${CSS.escape(groupKey)}"]`)
      .forEach(btn => setGotItButtonVisual(btn, revertedIsAdded));
    renderBrowse();
    renderShelfManager();
    renderShelf();
    alert("Couldn't save that — check your connection and try again.");
  }
}

// A small picker for a merged bottle group (e.g. Champagne/Prosecco) —
// buying one of them doesn't mean you own both, so "Got it" on a group
// asks which one you actually got rather than ticking every name in it.
// Reuses the bottle-detail modal's shell for the dialog chrome.
function openGotItPicker(names, keys, groupKey) {
  activeBottleModal = true;
  const dialog = document.getElementById('bottle-modal-dialog');
  dialog.classList.remove('is-card-view');
  dialog.setAttribute('aria-label', 'Which one did you get?');
  const slot = document.getElementById('bottle-modal-slot');
  slot.innerHTML = '';

  const heading = document.createElement('h2');
  heading.className = 'bottle-modal-heading';
  heading.textContent = 'Which one did you get?';
  slot.appendChild(heading);

  const choices = document.createElement('div');
  choices.className = 'got-it-picker-choices';
  names.forEach((name, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'primary-btn got-it-picker-choice';
    btn.textContent = name;
    btn.addEventListener('click', () => {
      closeBottleModal();
      setBottleShelfKeys([keys[i]], true, keys, groupKey);
    });
    choices.appendChild(btn);
  });
  slot.appendChild(choices);

  document.getElementById('bottle-modal-overlay').hidden = false;
  document.body.classList.add('modal-open');
}

// Ticks/unticks a bottle (or, for a merged group like Champagne/Prosecco,
// asks which specific one — see openGotItPicker) on the shelf in place.
// `names` is one display name or an array of them.
async function toggleBottleGotInPlace(names) {
  const list = Array.isArray(names) ? names : [names];
  const keys = list.map(normalize);
  const groupKey = bottleGroupKey(keys);
  const onKeys = keys.filter(k => state.shelf[k]);

  if (onKeys.length > 0) {
    // Undo: untick whichever of this group's bottles are currently on.
    await setBottleShelfKeys(onKeys, false, keys, groupKey);
    return;
  }
  if (list.length === 1) {
    await setBottleShelfKeys(keys, true, keys, groupKey);
    return;
  }
  openGotItPicker(list, keys, groupKey);
}

function makeGotItButton(names) {
  const list = Array.isArray(names) ? names : [names];
  const keys = list.map(normalize);
  const groupKey = bottleGroupKey(keys);
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ghost-btn got-it-btn';
  btn.dataset.bottleKey = groupKey;
  setGotItButtonVisual(btn, keys.some(k => state.shelf[k]));
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleBottleGotInPlace(list);
  });
  return btn;
}

function renderOneAwayRow(group) {
  const row = document.createElement('div');
  row.className = 'one-away-row';

  const details = document.createElement('details');
  details.className = 'one-away-details';
  const summary = document.createElement('summary');

  summary.appendChild(makeBottleNameButton(group.label, group.keys));

  const badge = document.createElement('span');
  badge.className = 'unlocks-badge';
  badge.textContent = `unlocks ${group.cocktails.length}`;
  summary.appendChild(badge);

  const names = document.createElement('span');
  names.className = 'one-away-names';
  group.cocktails.forEach((c, i) => {
    if (i > 0) names.appendChild(document.createTextNode(' · '));
    names.appendChild(makeCocktailNameLink(c));
  });
  summary.appendChild(names);

  details.appendChild(summary);

  const body = document.createElement('div');
  body.className = 'one-away-body card-grid';
  for (const c of group.cocktails) {
    body.appendChild(renderCard(c, state.unit, {
      showAvailability: false,
      missingHighlightKeys: group.keys,
      missingBottleLabel: group.label,
    }));
  }
  details.appendChild(body);
  row.appendChild(details);
  row.appendChild(makeGotItButton(group.allNames));
  return row;
}

function renderUnlocksOneItem(group) {
  const item = document.createElement('div');
  item.className = 'unlocks-one-item';

  const text = document.createElement('span');
  text.className = 'unlocks-one-text';
  text.appendChild(makeBottleNameButton(group.label, group.keys));
  text.appendChild(document.createTextNode(' → '));
  const cocktailLink = makeCocktailNameLink(group.cocktails[0]);
  cocktailLink.classList.add('unlocks-one-cocktail');
  text.appendChild(cocktailLink);
  item.appendChild(text);
  item.appendChild(makeGotItButton(group.allNames));
  return item;
}

function renderOneBottleAwayFromSnapshot(groups) {
  const emptyEl = document.getElementById('one-away-empty');
  const rowsEl = document.getElementById('one-away-rows');
  const unlocksBlock = document.getElementById('unlocks-one-block');
  const unlocksGrid = document.getElementById('unlocks-one-grid');
  rowsEl.innerHTML = '';
  unlocksGrid.innerHTML = '';

  if (groups.length === 0) {
    emptyEl.hidden = false;
    rowsEl.hidden = true;
    unlocksBlock.hidden = true;
    return;
  }
  emptyEl.hidden = true;
  rowsEl.hidden = false;

  const multi = groups.filter(g => g.cocktails.length > 1);
  const single = groups.filter(g => g.cocktails.length === 1);
  for (const g of multi) rowsEl.appendChild(renderOneAwayRow(g));

  if (single.length > 0) {
    unlocksBlock.hidden = false;
    for (const g of single) unlocksGrid.appendChild(renderUnlocksOneItem(g));
  } else {
    unlocksBlock.hidden = true;
  }
}

// Every unticked bottle that's the main ingredient of at least one
// uncovered (non-optional) slot somewhere — the candidate pool for
// "best single/pair bottle to buy next".
function collectCandidateBottles() {
  const seen = new Map(); // normalized name -> original-cased name
  for (const c of state.cocktails) {
    for (const slot of missingBaseIngredients(c)) {
      const key = normalize(slot.name);
      if (!state.shelf[key] && !seen.has(key)) seen.set(key, slot.name);
    }
  }
  return Array.from(seen.entries()).map(([key, name]) => ({ key, name }));
}

function bestSingleBottle(candidates) {
  let best = null;
  for (const cand of candidates) {
    const count = countNewlyMakeableIfTicked([cand.key]);
    if (!best || count > best.count || (count === best.count && cand.name.localeCompare(best.name) < 0)) {
      best = { name: cand.name, count };
    }
  }
  return best;
}

// Brute force over every pair — fine at this collection size. Ties break
// alphabetically by the pair's own combined label.
function bestPairBottles(candidates) {
  let best = null;
  for (let i = 0; i < candidates.length; i++) {
    for (let j = i + 1; j < candidates.length; j++) {
      const a = candidates[i], b = candidates[j];
      const count = countNewlyMakeableIfTicked([a.key, b.key]);
      const names = [a.name, b.name].sort((x, y) => x.localeCompare(y));
      const label = names.join(' + ');
      if (!best || count > best.count || (count === best.count && label.localeCompare(best.label) < 0)) {
        best = { names, keys: [a.key, b.key], label, count };
      }
    }
  }
  return best;
}

// Styled and structured exactly like a one-away row (expandable, same
// summary layout), but for the pair of bottles that together unlock more
// than any single bottle would alone. No "Got it" button of its own —
// each bottle name opens its own overlay, same as everywhere else, and
// is ticked from there or from its own one-away/most-used row.
function renderBestPairRow(pair) {
  const row = document.createElement('div');
  row.className = 'one-away-row best-pair-row';

  const details = document.createElement('details');
  details.className = 'one-away-details';
  const summary = document.createElement('summary');

  const label = document.createElement('span');
  label.className = 'best-pair-label';
  label.textContent = 'Best two bottles to buy next';
  summary.appendChild(label);

  pair.names.forEach((name, i) => {
    if (i > 0) {
      const plus = document.createElement('span');
      plus.className = 'best-pair-plus';
      plus.textContent = '+';
      summary.appendChild(plus);
    }
    summary.appendChild(makeBottleNameButton(name, normalize(name)));
  });

  const badge = document.createElement('span');
  badge.className = 'unlocks-badge';
  badge.textContent = `unlocks ${pair.cocktails.length}`;
  summary.appendChild(badge);

  details.appendChild(summary);

  const body = document.createElement('div');
  body.className = 'one-away-body card-grid';
  for (const c of pair.cocktails) {
    const stillMissing = missingBaseIngredients(c).filter(s => pair.keys.includes(normalize(s.name)));
    body.appendChild(renderCard(c, state.unit, {
      showAvailability: false,
      missingHighlightKeys: stillMissing.map(s => normalize(s.name)),
      missingBottleLabel: joinWithAnd(stillMissing.map(s => s.name)),
    }));
  }
  details.appendChild(body);
  row.appendChild(details);
  return row;
}

function renderBestPairFromSnapshot(pair) {
  const section = document.getElementById('best-pair-section');
  const container = document.getElementById('best-pair-row-container');
  container.innerHTML = '';
  if (!pair) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  container.appendChild(renderBestPairRow(pair));
}

// Every shelf bottle not currently ticked, ranked by how many cocktails
// use it as a slot's *main* ingredient (never just as an alternative) —
// see collectMostUsedMissing's own comments for the substitute-vs-
// straight-away distinction. Merges names that are genuinely the same
// bottle under two labels (see buildBottleEquivalenceGroups), so owning
// either one counts as "you have it" rather than splitting into two
// separate entries each showing the other as a "substitute".
function collectMostUsedMissing() {
  const equiv = buildBottleEquivalenceGroups();
  const buckets = new Map(); // root -> cocktail[]
  for (const c of state.cocktails) {
    for (const slot of shelfSlots(c)) {
      const root = equiv.find(normalize(slot.name));
      if (equiv.keysFor(root).some(k => state.shelf[k])) continue; // you already have this bottle
      if (!buckets.has(root)) buckets.set(root, []);
      buckets.get(root).push(c);
    }
  }
  const list = Array.from(buckets.entries()).map(([root, cocktails]) => {
    const keys = equiv.keysFor(root);
    const names = equiv.namesFor(root);
    return {
      key: bottleGroupKey(keys),
      keys,
      name: names[0],
      allNames: names,
      label: names.join(' or '),
      cocktails: cocktails.slice().sort(compareCocktails),
      n: cocktails.length,
      // How many of these would newly become makeable from ticking just
      // this bottle (or group), versus how many already are (via some
      // other, non-equivalent substitute) despite it being unticked.
      m: countNewlyMakeableIfTicked(keys),
      substituteCount: cocktails.filter(isMakeable).length,
    };
  });
  list.sort((a, b) => b.n - a.n || b.m - a.m || a.name.localeCompare(b.name));
  return list;
}

function renderMostUsedRow(item) {
  const row = document.createElement('div');
  row.className = 'most-used-row';

  const textWrap = document.createElement('div');
  textWrap.className = 'most-used-text-wrap';

  const text = document.createElement('span');
  text.className = 'most-used-text';
  text.appendChild(makeBottleNameButton(item.label, item.keys));
  let rest = ` · in ${item.n} ${item.n === 1 ? 'cocktail' : 'cocktails'} · ${item.m} makeable straight away`;
  if (item.substituteCount > 0) {
    rest += ` · ${item.substituteCount} you're making with a substitute`;
  }
  text.appendChild(document.createTextNode(rest));
  textWrap.appendChild(text);

  const names = document.createElement('span');
  names.className = 'most-used-names';
  item.cocktails.forEach((c, i) => {
    if (i > 0) names.appendChild(document.createTextNode(' · '));
    names.appendChild(makeCocktailNameLink(c));
  });
  textWrap.appendChild(names);

  row.appendChild(textWrap);
  row.appendChild(makeGotItButton(item.allNames));
  return row;
}

function renderMostUsedFromSnapshot(list) {
  const section = document.getElementById('most-used-section');
  const rowsEl = document.getElementById('most-used-rows');
  const showAllBtn = document.getElementById('most-used-show-all');
  rowsEl.innerHTML = '';

  if (list.length === 0) {
    section.hidden = true;
    return;
  }
  section.hidden = false;

  const showAll = section.dataset.showAll === 'true';
  const visible = showAll ? list : list.slice(0, 6);
  for (const item of visible) rowsEl.appendChild(renderMostUsedRow(item));

  if (list.length > 6) {
    showAllBtn.hidden = false;
    showAllBtn.textContent = showAll ? 'Show fewer' : 'Show all';
  } else {
    showAllBtn.hidden = true;
  }
}

// Next Bottles freezes everything about its own display for the duration
// of a single viewing — this snapshot is computed once per entry (see
// renderNextBottles/switchView) and every row/count on the page is drawn
// from it, never recomputed while the user is looking at it. Ticking a
// bottle from here (toggleBottleGotInPlace) only ever updates that
// bottle's own button in place; it deliberately never touches this.
let nextBottlesSnapshot = null;

function computeNextBottlesSnapshot() {
  const notMakeable = state.cocktails.filter(c => !isMakeable(c));
  if (notMakeable.length === 0) return { allMakeable: true };

  const groups = collectOneBottleAway();
  const candidates = collectCandidateBottles();
  const single = bestSingleBottle(candidates);
  const pairRaw = candidates.length >= 2 ? bestPairBottles(candidates) : null;
  const pair = (pairRaw && single && pairRaw.count > single.count) ? pairRaw : null;
  if (pair) pair.cocktails = cocktailsNewlyMakeableIfTicked(pair.keys).sort(compareCocktails);
  const mostUsed = collectMostUsedMissing();

  return { allMakeable: false, groups, pair, mostUsed };
}

function renderNextBottlesFromSnapshot() {
  const snap = nextBottlesSnapshot;
  const allMakeableEmpty = document.getElementById('next-all-makeable-empty');
  const sectionsWrap = document.getElementById('next-bottles-sections');

  if (!snap || snap.allMakeable) {
    allMakeableEmpty.hidden = false;
    sectionsWrap.hidden = true;
    return;
  }
  allMakeableEmpty.hidden = true;
  sectionsWrap.hidden = false;

  renderOneBottleAwayFromSnapshot(snap.groups);
  renderBestPairFromSnapshot(snap.pair);
  renderMostUsedFromSnapshot(snap.mostUsed);
}

// Only this entry point recomputes the snapshot — called when the user
// switches into the Next Bottles tab (switchView), which covers leaving
// and coming back, and a fresh page load always computes fresh anyway.
function renderNextBottles() {
  nextBottlesSnapshot = computeNextBottlesSnapshot();
  renderNextBottlesFromSnapshot();
}

/* ---------------------------------------------------------
   Unit toggle (shared state, two toolbars to keep in sync)
--------------------------------------------------------- */
function syncUnitToggle(containerId) {
  const container = document.getElementById(containerId);
  container.querySelectorAll('.unit-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.unit === state.unit);
  });
}

function wireUnitToggles() {
  document.querySelectorAll('.unit-toggle').forEach(container => {
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('.unit-btn');
      if (!btn) return;
      state.unit = btn.dataset.unit;
      saveUnit();
      renderBrowse();
      renderShelf();
    });
  });
}

/* ---------------------------------------------------------
   Made/unmade filter toggle — same segmented-toggle look as the unit
   toggle, but Browse and My Shelf each keep their own selection.
--------------------------------------------------------- */
function syncMadeFilterToggle(containerId, value) {
  const container = document.getElementById(containerId);
  container.querySelectorAll('.made-toggle-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.made === value);
  });
}

function wireMadeFilterToggles() {
  document.getElementById('made-filter-browse').addEventListener('click', (e) => {
    const btn = e.target.closest('.made-toggle-btn');
    if (!btn) return;
    state.browseMadeFilter = btn.dataset.made;
    renderBrowse();
  });
  document.getElementById('made-filter-shelf').addEventListener('click', (e) => {
    const btn = e.target.closest('.made-toggle-btn');
    if (!btn) return;
    state.shelfMadeFilter = btn.dataset.made;
    renderShelf();
  });
}

/* ---------------------------------------------------------
   Search — filters live as you type, combined (AND) with whichever
   category-rail filter is active.
--------------------------------------------------------- */
function wireSearchInputs() {
  document.getElementById('search-browse').addEventListener('input', (e) => {
    state.browseSearch = e.target.value;
    renderBrowse();
  });
  document.getElementById('search-shelf').addEventListener('input', (e) => {
    state.shelfSearch = e.target.value;
    renderShelf();
  });
}

/* ---------------------------------------------------------
   Navigation between views
--------------------------------------------------------- */
function getActiveViewName() {
  const activeBtn = document.querySelector('.nav-btn.is-active');
  return activeBtn ? activeBtn.dataset.view : 'browse';
}

function switchView(viewName) {
  closeCocktailModal();
  document.querySelectorAll('.nav-btn').forEach(b => {
    const active = b.dataset.view === viewName;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.view').forEach(v => v.classList.remove('is-active'));
  document.getElementById('view-' + viewName).classList.add('is-active');

  if (viewName === 'browse') renderBrowse();
  if (viewName === 'shelf') {
    // Start collapsed every time the tab is opened, so the makeable
    // cocktails are what you see first.
    document.getElementById('shelf-manager').open = false;
    renderShelfManager();
    renderShelf();
  }
  if (viewName === 'next') renderNextBottles();
  if (viewName === 'quiz') renderQuiz();
  renderPinRibbon(); // hides itself on any view other than browse/shelf
}

function wireNav() {
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  document.getElementById('add-cocktail-btn-browse').addEventListener('click', startAddNew);
  document.getElementById('add-cocktail-btn-shelf').addEventListener('click', startAddNew);
  document.getElementById('next-bottles-link').addEventListener('click', (e) => {
    e.preventDefault();
    switchView('next');
  });
  document.getElementById('most-used-show-all').addEventListener('click', () => {
    const section = document.getElementById('most-used-section');
    section.dataset.showAll = section.dataset.showAll === 'true' ? 'false' : 'true';
    // Re-render from the frozen snapshot, not a fresh recompute — showing
    // more/fewer rows is just a display toggle, not new data.
    renderMostUsedFromSnapshot(nextBottlesSnapshot ? nextBottlesSnapshot.mostUsed : []);
  });
}

/* ---------------------------------------------------------
   Add / Edit Cocktail form
--------------------------------------------------------- */
function unitOptionsHtml(selected) {
  return Object.keys(UNITS).map(key => {
    const label = key === 'whole' ? 'whole/piece' : (key === 'top' ? 'top with' : key);
    return `<option value="${key}" ${key === selected ? 'selected' : ''}>${label}</option>`;
  }).join('');
}

function populateGlassSelect() {
  const select = document.getElementById('field-glass-type');
  const options = ['<option value="">— none / unspecified —</option>'];
  for (const [id, def] of Object.entries(GLASS_TYPES)) {
    if (id === 'other') continue;
    options.push(`<option value="${id}">${def.label}</option>`);
  }
  options.push(`<option value="other">Other…</option>`);
  select.innerHTML = options.join('');
}

function updateGlassPreview() {
  const select = document.getElementById('field-glass-type');
  const customField = document.getElementById('field-glass-custom');
  const preview = document.getElementById('glass-icon-preview');
  const val = select.value;
  customField.hidden = val !== 'other';
  preview.innerHTML = val ? renderGlassIcon(val, 26) : '';
}

function wireGlassField() {
  document.getElementById('field-glass-type').addEventListener('change', updateGlassPreview);
}

// A small custom suggestions dropdown for an ingredient-name field,
// filtering live as you type — replaces relying on native <datalist>
// filtering, which isn't consistent across browsers (Safari in
// particular shows every option without narrowing). `getOptions()` is
// called fresh on every keystroke so it reflects anything typed
// elsewhere in the form since the dropdown was last opened.
function wireLiveSuggestions(input, getOptions) {
  const box = document.createElement('div');
  box.className = 'live-suggest-box';
  box.hidden = true;
  document.body.appendChild(box);

  let items = [];
  let activeIndex = -1;

  function close() {
    box.hidden = true;
    box.innerHTML = '';
    items = [];
    activeIndex = -1;
  }

  function position() {
    const r = input.getBoundingClientRect();
    box.style.left = `${r.left}px`;
    box.style.top = `${r.bottom}px`;
    box.style.width = `${r.width}px`;
  }

  function setActive(index) {
    activeIndex = index;
    Array.from(box.children).forEach((el, i) => el.classList.toggle('is-active', i === activeIndex));
  }

  function choose(text) {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    close();
  }

  function renderMatches() {
    const q = input.value.trim().toLowerCase();
    if (!q) { close(); return; }
    const matches = getOptions().filter(o => o.toLowerCase().includes(q) && o.toLowerCase() !== q).slice(0, 8);
    if (matches.length === 0) { close(); return; }
    items = matches;
    box.innerHTML = '';
    for (const text of items) {
      const row = document.createElement('div');
      row.className = 'live-suggest-item';
      row.textContent = text;
      row.addEventListener('mousedown', (e) => { e.preventDefault(); choose(text); });
      box.appendChild(row);
    }
    position();
    box.hidden = false;
    setActive(-1);
  }

  input.addEventListener('input', renderMatches);
  input.addEventListener('focus', renderMatches);
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive(Math.min(activeIndex + 1, items.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive(Math.max(activeIndex - 1, 0)); }
    else if (e.key === 'Enter' && activeIndex >= 0) { e.preventDefault(); choose(items[activeIndex]); }
    else if (e.key === 'Escape') close();
  });

  // Stashed on the input (not just returned) so a row containing several
  // live-suggest inputs — an ingredient row nests its alternatives' own
  // name fields — can look them all up and clean up in one sweep when
  // the whole row is removed. See removeLiveSuggestBoxes.
  input._liveSuggestBox = box;
}

// Removes the floating suggestion box(es) for every live-suggest input
// inside `container` (including the container itself, if it is one) —
// call this when removing a row, since those boxes live in <body>, not
// inside the row, and wouldn't otherwise be cleaned up with it.
function removeLiveSuggestBoxes(container) {
  const inputs = container.matches('.ing-name, .ing-alt-name')
    ? [container]
    : Array.from(container.querySelectorAll('.ing-name, .ing-alt-name'));
  for (const input of inputs) {
    if (input._liveSuggestBox) input._liveSuggestBox.remove();
  }
}

// One alternative name a slot will also accept (e.g. "Vanilla Vodka" next
// to a primary "Vodka") — only ever shown/read while that slot is marked
// "on my shelf", same as the primary's own category field.
function createAlternativeRow(prefill) {
  const data = prefill || { name: '', category: '' };
  const row = document.createElement('div');
  row.className = 'ingredient-alt-row';
  row.innerHTML = `
    <input type="text" class="ing-alt-name" autocomplete="off" placeholder="Alternative name (e.g. Vanilla Vodka)" value="${data.name ? data.name.replace(/"/g, '&quot;') : ''}" />
    <input type="text" class="ing-alt-category" list="category-datalist" placeholder="Category" value="${data.category ? data.category.replace(/"/g, '&quot;') : ''}" />
    <button type="button" class="alt-remove" title="Remove alternative">&times;</button>
  `;
  const altNameInput = row.querySelector('.ing-alt-name');
  wireLiveSuggestions(altNameInput, collectIngredientNames);
  row.querySelector('.alt-remove').addEventListener('click', () => { removeLiveSuggestBoxes(row); row.remove(); });

  // Selecting an existing ingredient as the alternative (exact match,
  // from typing it out or picking it from the suggestions dropdown)
  // prefills the category it's already tracked under elsewhere, same
  // shelf/category it would already belong to — only while the category
  // field is still empty, so it never overwrites something the user
  // already typed.
  const altCategoryInput = row.querySelector('.ing-alt-category');
  altNameInput.addEventListener('input', () => {
    if (altCategoryInput.value.trim()) return;
    const known = findKnownIngredientCategory(altNameInput.value);
    if (known) altCategoryInput.value = known;
  });

  return row;
}

function createIngredientRow(prefill) {
  const data = prefill || { amount: '', unit: 'oz', name: '', isBase: false, category: '', alternatives: [], optional: false };
  const wrapper = document.createElement('div');
  wrapper.className = 'ingredient-row-wrapper';
  wrapper.innerHTML = `
    <div class="ingredient-row">
      <span class="drag-handle" title="Drag to reorder" aria-hidden="true">&#x283F;</span>
      <input type="number" class="ing-amount" step="0.125" min="0" placeholder="2" value="${data.amount !== '' && data.amount !== undefined ? data.amount : ''}" required />
      <select class="ing-unit">${unitOptionsHtml(data.unit || 'oz')}</select>
      <input type="text" class="ing-name" autocomplete="off" placeholder="Ingredient name" value="${data.name ? data.name.replace(/"/g, '&quot;') : ''}" required />
      <button type="button" class="row-remove" title="Remove ingredient">&times;</button>
    </div>
    <div class="ingredient-row-extra">
      <label><input type="checkbox" class="ing-isbase" ${data.isBase ? 'checked' : ''} /> on my shelf (spirit/liqueur/vermouth/bitters)</label>
      <input type="text" class="ing-category" list="category-datalist" placeholder="e.g. Gin" value="${data.category ? data.category.replace(/"/g, '&quot;') : ''}" ${data.isBase ? '' : 'disabled'} />
      <label class="ing-optional-label"><input type="checkbox" class="ing-optional" ${data.optional ? 'checked' : ''} /> optional</label>
    </div>
    <div class="ingredient-alternatives" ${data.isBase ? '' : 'hidden'}>
      <div class="ingredient-alt-rows"></div>
      <button type="button" class="ghost-btn add-alt-btn">+ Add alternative</button>
    </div>
  `;
  const isBaseCheckbox = wrapper.querySelector('.ing-isbase');
  const categoryInput = wrapper.querySelector('.ing-category');
  const altsContainer = wrapper.querySelector('.ingredient-alternatives');
  const altRowsContainer = wrapper.querySelector('.ingredient-alt-rows');

  wireLiveSuggestions(wrapper.querySelector('.ing-name'), collectIngredientNames);

  for (const alt of (data.alternatives || [])) {
    altRowsContainer.appendChild(createAlternativeRow(alt));
  }

  isBaseCheckbox.addEventListener('change', () => {
    categoryInput.disabled = !isBaseCheckbox.checked;
    altsContainer.hidden = !isBaseCheckbox.checked;
    if (isBaseCheckbox.checked) categoryInput.focus();
  });
  wrapper.querySelector('.add-alt-btn').addEventListener('click', () => {
    altRowsContainer.appendChild(createAlternativeRow());
  });
  wrapper.querySelector('.row-remove').addEventListener('click', () => {
    const rows = document.querySelectorAll('#ingredient-rows .ingredient-row-wrapper');
    if (rows.length > 1) { removeLiveSuggestBoxes(wrapper); wrapper.remove(); }
    updateVariantOfHint(); // removing a row doesn't fire input/change itself
  });
  wireIngredientRowDrag(wrapper);
  return wrapper;
}

// Drag-to-reorder for ingredient rows, via Pointer Events rather than the
// HTML5 Drag and Drop API — that API has no real touch support, and this
// needs to work on a phone. Each .ingredient-row-wrapper (main row +
// category + any alternatives, all nested inside it) is the unit that
// moves, so alternatives always travel bunched with their own ingredient.
//
// Move/up listeners live on the document for the drag's duration (classic
// mousedown/mousemove/mouseup-drag shape) rather than using
// setPointerCapture on the handle — capture didn't reliably keep routing
// events to the handle once the pointer moved over a different row.
let ingredientDragActive = false;

function wireIngredientRowDrag(wrapper) {
  const handle = wrapper.querySelector('.drag-handle');

  handle.addEventListener('pointerdown', (e) => {
    if (ingredientDragActive) return; // one drag at a time
    ingredientDragActive = true;
    e.preventDefault();
    wrapper.classList.add('is-dragging');

    const onMove = (moveEvent) => {
      const container = document.getElementById('ingredient-rows');
      const siblings = Array.from(container.querySelectorAll('.ingredient-row-wrapper')).filter(el => el !== wrapper);
      for (const sib of siblings) {
        const rect = sib.getBoundingClientRect();
        if (moveEvent.clientY >= rect.top && moveEvent.clientY <= rect.bottom) {
          const before = moveEvent.clientY < rect.top + rect.height / 2;
          container.insertBefore(wrapper, before ? sib : sib.nextSibling);
          break;
        }
      }
    };
    const onUp = () => {
      ingredientDragActive = false;
      wrapper.classList.remove('is-dragging');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
  });
}

function resetIngredientRows() {
  const container = document.getElementById('ingredient-rows');
  removeLiveSuggestBoxes(container);
  container.innerHTML = '';
  container.appendChild(createIngredientRow());
  container.appendChild(createIngredientRow());
}

function updateCategoryDatalist() {
  const datalist = document.getElementById('category-datalist');
  datalist.innerHTML = collectCategories().map(c => `<option value="${c.label.replace(/"/g, '&quot;')}"></option>`).join('');
}

/* ---------------------------------------------------------
   Cocktail variants — a cocktail optionally points at another via
   variantOf (one level only: variantOf never itself points to a
   cocktail that has variantOf set — see resolveVariantOf).
--------------------------------------------------------- */
function cocktailHasVariants(id) {
  return state.cocktails.some(c => c.variantOf === id);
}

function findCocktailByNameExcept(name, excludeId) {
  const key = normalize(name);
  if (!key) return null;
  return state.cocktails.find(c => c.id !== excludeId && normalize(c.name) === key) || null;
}

// Resolves what a "Variant of" field's raw text should actually link to:
// picking a cocktail that is itself a variant redirects one level up, to
// that cocktail's own original.
function resolveVariantOf(rawName, excludeId) {
  const matched = findCocktailByNameExcept(rawName, excludeId);
  if (!matched) return null;
  if (matched.variantOf) {
    const grandparent = state.cocktails.find(c => c.id === matched.variantOf);
    if (grandparent) return { target: grandparent, redirectedFrom: matched };
  }
  return { target: matched, redirectedFrom: null };
}

/* ---------------------------------------------------------
   Variant ingredient diff — worked out live from the two ingredient
   lists, never stored, so it always stays correct when either cocktail
   is edited. Ignores instructions, garnish, alternatives and the
   optional flag; only name/amount/unit/category are compared.
--------------------------------------------------------- */
const DIFF_FRESH_WORDS_RE = /\b(freshly squeezed|fresh)\b/g;
// Case-insensitive, with "fresh"/"freshly squeezed" stripped, so "Fresh
// Lime Juice" matches "Lime Juice".
function diffIngredientKey(name) {
  return normalize(name).replace(DIFF_FRESH_WORDS_RE, '').replace(/\s+/g, ' ').trim();
}

// True only when the two amounts are genuinely comparable and equal:
// both volume units (compared via the app's oz<->ml conversion) or the
// exact same non-volume unit. Different, non-comparable units (e.g. a
// dash vs. a barspoon) are never "equal" — they fall through to the
// "amount changed" case so the difference is still shown, just with
// each side in its own unit.
function diffAmountsEqual(a, b) {
  const aVol = (UNITS[a.unit] || {}).volume;
  const bVol = (UNITS[b.unit] || {}).volume;
  if (aVol && bVol) return Math.abs(toMl(a.amount, a.unit) - toMl(b.amount, b.unit)) < 0.5;
  if (!aVol && !bVol && a.unit === b.unit) return Math.abs(a.amount - b.amount) < 1e-9;
  return false;
}

// "15 ml" / "2 dashes" — amount and unit only, no name. Volume amounts
// display in the user's current oz/ml preference (ratio mode has no
// meaning for a single added/removed ingredient, so it falls back to oz).
function diffFormatAmount(ing) {
  const isVol = (UNITS[ing.unit] || {}).volume;
  if (isVol) {
    const volUnit = state.unit === 'ml' ? 'ml' : 'oz';
    const ml = toMl(ing.amount, ing.unit);
    const amt = volUnit === 'ml' ? ml : fromMl(ml, 'oz');
    const display = volUnit === 'oz' ? formatOz(amt) : formatMl(amt);
    return `${display} ${volUnit}`;
  }
  const u = UNITS[ing.unit] || { label: ing.unit };
  if (u.topUp) return 'top with';
  if (u.freeform) return formatGeneric(ing.amount);
  const label = ing.amount === 1 ? u.label : (u.pluralLabel || u.label + 's');
  return `${formatGeneric(ing.amount)} ${label}`;
}

// Categorizes every ingredient into: changed (same ingredient, different
// amount), swaps (a clean one-for-one removed+added pair in the same
// shelf category, at the same amount), or plain added/removed.
function computeIngredientChanges(original, variant) {
  const origMap = new Map(original.ingredients.map(ing => [diffIngredientKey(ing.name), ing]));
  const varMap = new Map(variant.ingredients.map(ing => [diffIngredientKey(ing.name), ing]));

  const changed = [];
  const removedOnly = [];
  const addedOnly = [];

  for (const [key, origIng] of origMap) {
    if (varMap.has(key)) {
      const varIng = varMap.get(key);
      if (!diffAmountsEqual(origIng, varIng)) changed.push({ varIng, origIng });
    } else {
      removedOnly.push(origIng);
    }
  }
  for (const [key, varIng] of varMap) {
    if (!origMap.has(key)) addedOnly.push(varIng);
  }

  // Only a clean 1:1 match per category counts as a swap — anything
  // messier (two removed, one added, etc.) is left as plain added/removed.
  const removedByCategory = new Map();
  for (const ing of removedOnly) {
    if (!ing.category) continue;
    if (!removedByCategory.has(ing.category)) removedByCategory.set(ing.category, []);
    removedByCategory.get(ing.category).push(ing);
  }
  const addedByCategory = new Map();
  for (const ing of addedOnly) {
    if (!ing.category) continue;
    if (!addedByCategory.has(ing.category)) addedByCategory.set(ing.category, []);
    addedByCategory.get(ing.category).push(ing);
  }

  const swaps = [];
  const swappedRemoved = new Set();
  const swappedAdded = new Set();
  for (const [category, removedList] of removedByCategory) {
    const addedList = addedByCategory.get(category) || [];
    if (removedList.length === 1 && addedList.length === 1 && diffAmountsEqual(removedList[0], addedList[0])) {
      swaps.push({ removed: removedList[0], added: addedList[0] });
      swappedRemoved.add(removedList[0]);
      swappedAdded.add(addedList[0]);
    }
  }

  return {
    changed,
    swaps,
    removed: removedOnly.filter(ing => !swappedRemoved.has(ing)),
    added: addedOnly.filter(ing => !swappedAdded.has(ing)),
  };
}

// The "Ingredient changes:" line's parts, in a stable order (swaps,
// amount changes, additions, removals). Empty when nothing differs.
function formatIngredientChanges(original, variant) {
  const { changed, swaps, removed, added } = computeIngredientChanges(original, variant);
  const parts = [];
  for (const s of swaps) parts.push(`${s.added.name} instead of ${s.removed.name}`);
  for (const c of changed) parts.push(`${c.varIng.name} ${diffFormatAmount(c.varIng)} (was ${diffFormatAmount(c.origIng)})`);
  for (const a of added) parts.push(`+ ${diffFormatAmount(a)} ${a.name}`);
  for (const r of removed) parts.push(`− ${r.name}`);
  return parts;
}

function updateVariantOfDatalist() {
  const datalist = document.getElementById('variant-of-datalist');
  datalist.innerHTML = state.cocktails
    .filter(c => c.id !== state.editingId)
    .map(c => `<option value="${c.name.replace(/"/g, '&quot;')}"></option>`)
    .join('');
}

function updateVariantOfHint() {
  const input = document.getElementById('field-variant-of');
  const hint = document.getElementById('variant-of-hint');
  const noteField = document.getElementById('variant-note-field');
  const preview = document.getElementById('variant-changes-preview');
  const raw = input.value.trim();
  if (!raw) {
    hint.hidden = true;
    hint.textContent = '';
    noteField.hidden = true;
    preview.textContent = '';
    return;
  }
  const resolved = resolveVariantOf(raw, state.editingId);
  if (!resolved) {
    hint.hidden = true;
    hint.textContent = '';
    noteField.hidden = true;
    preview.textContent = '';
    return;
  }
  noteField.hidden = false;
  if (resolved.redirectedFrom) {
    hint.hidden = false;
    hint.textContent = `"${resolved.redirectedFrom.name}" is itself a variant of "${resolved.target.name}" — this will link to "${resolved.target.name}" instead.`;
  } else {
    hint.hidden = true;
    hint.textContent = '';
  }

  // Live preview of the automatic "Ingredient changes" line, from the
  // form's current draft ingredients vs. the chosen original's — so it's
  // obvious what the note field doesn't need to repeat.
  const { ingredients } = collectIngredientsFromForm();
  const changes = formatIngredientChanges(resolved.target, { ingredients });
  preview.textContent = changes.length > 0
    ? `Ingredient changes: ${changes.join(' · ')}`
    : 'Same ingredients, different method.';
}

function resetVariantFields() {
  document.getElementById('variant-locked-message').hidden = true;
  document.getElementById('variant-of-field').hidden = false;
  document.getElementById('field-variant-of').value = '';
  document.getElementById('variant-note-field').hidden = true;
  document.getElementById('field-variant-note').value = '';
  document.getElementById('variant-of-hint').hidden = true;
  document.getElementById('variant-of-hint').textContent = '';
  document.getElementById('variant-changes-preview').textContent = '';
}

function setFormMode(mode, cocktail) {
  const heading = document.getElementById('add-form-heading');
  const submitBtn = document.getElementById('form-submit-btn');
  const cancelBtn = document.getElementById('cancel-edit-btn');
  if (mode === 'edit') {
    heading.textContent = `Edit "${cocktail.name}"`;
    submitBtn.textContent = 'Save changes';
    cancelBtn.hidden = false;
  } else {
    heading.textContent = 'Add a cocktail';
    submitBtn.textContent = 'Save cocktail';
    cancelBtn.hidden = true;
  }
}

function resetGlassField() {
  document.getElementById('field-glass-type').value = '';
  document.getElementById('field-glass-custom').value = '';
  updateGlassPreview();
}

function startEdit(cocktail) {
  state.editingId = cocktail.id;
  state.editingReturnView = getActiveViewName();
  switchView('add');

  document.getElementById('field-name').value = cocktail.name || '';
  document.getElementById('field-instructions').value = cocktail.instructions || '';
  document.getElementById('field-garnish').value = cocktail.garnish || '';
  document.getElementById('field-notes').value = cocktail.notes || '';

  document.getElementById('field-glass-type').value = cocktail.glassType || '';
  document.getElementById('field-glass-custom').value = cocktail.glassCustom || '';
  updateGlassPreview();

  const rowsContainer = document.getElementById('ingredient-rows');
  removeLiveSuggestBoxes(rowsContainer);
  rowsContainer.innerHTML = '';
  const ingredients = cocktail.ingredients.length ? cocktail.ingredients : [{}];
  for (const ing of ingredients) {
    rowsContainer.appendChild(createIngredientRow({
      amount: ing.amount, unit: ing.unit, name: ing.name, isBase: ing.isBase, category: ing.category,
      alternatives: ing.alternatives || [], optional: !!ing.optional,
    }));
  }

  updateVariantOfDatalist();
  const hasVariants = cocktailHasVariants(cocktail.id);
  document.getElementById('variant-locked-message').hidden = !hasVariants;
  document.getElementById('variant-of-field').hidden = hasVariants;
  if (hasVariants) {
    document.getElementById('field-variant-of').value = '';
    document.getElementById('field-variant-note').value = '';
  } else {
    const original = cocktail.variantOf ? state.cocktails.find(c => c.id === cocktail.variantOf) : null;
    document.getElementById('field-variant-of').value = original ? original.name : '';
    document.getElementById('field-variant-note').value = cocktail.variantNote || '';
  }
  updateVariantOfHint();
  resetQuizTraitsForm(cocktail.traitOverrides);

  setFormMode('edit', cocktail);
  document.getElementById('form-status').textContent = '';
  document.getElementById('view-add').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Opens the Add/Edit view fresh for creating a new cocktail — used by the
// "+ Add Cocktail" buttons in Browse and My Shelf (there's no standalone
// nav tab for it; it remembers which view to return to on save/cancel).
function startAddNew() {
  state.editingId = null;
  state.editingReturnView = getActiveViewName();
  document.getElementById('add-form').reset();
  resetIngredientRows();
  resetGlassField();
  resetVariantFields();
  resetQuizTraitsForm();
  updateVariantOfDatalist();
  setFormMode('add');
  document.getElementById('form-status').textContent = '';
  switchView('add');
}

function cancelEdit() {
  state.editingId = null;
  document.getElementById('add-form').reset();
  resetIngredientRows();
  resetGlassField();
  resetVariantFields();
  resetQuizTraitsForm();
  updateVariantOfDatalist();
  setFormMode('add');
  document.getElementById('form-status').textContent = '';

  const returnView = state.editingReturnView;
  state.editingReturnView = null;
  // Only auto-navigate when this is actually finishing an edit from the
  // Add view — deleteCocktail() also calls cancelEdit() as cleanup when
  // the cocktail being edited gets deleted from elsewhere, and that
  // shouldn't yank the user to a different view than the one they're on.
  const onAddView = document.getElementById('view-add').classList.contains('is-active');
  if (returnView && onAddView) switchView(returnView);
}

async function deleteCocktail(id) {
  const cocktail = state.cocktails.find(c => c.id === id);
  if (!cocktail) return;
  const ok = confirm(`Delete "${cocktail.name}"? This can't be undone.`);
  if (!ok) return;
  try {
    await deleteCocktailRemote(id);
  } catch (err) {
    console.error('Failed to delete cocktail:', err);
    alert("Couldn't delete that — check your connection and try again.");
    return;
  }
  state.cocktails = state.cocktails.filter(c => c.id !== id);
  // The database already cleared variant_of on this cocktail's variants
  // (on delete set null) — mirror that locally so they show up as
  // standalone cocktails immediately, not after a reload.
  for (const c of state.cocktails) {
    if (c.variantOf === id) c.variantOf = null;
  }
  if (state.editingId === id) cancelEdit();
  updateCategoryDatalist();
  updateVariantOfDatalist();
  renderBrowse();
  renderShelfManager();
  renderShelf();
}

// Reads the current ingredient rows straight out of the form — shared by
// the submit handler and the live variant-of ingredient-changes preview,
// so both always see exactly the same draft ingredients.
function collectIngredientsFromForm() {
  const rows = document.querySelectorAll('#ingredient-rows .ingredient-row-wrapper');
  const ingredients = [];
  let missingCategory = false;
  rows.forEach(row => {
    const amountRaw = row.querySelector('.ing-amount').value;
    const unit = row.querySelector('.ing-unit').value;
    const ingName = row.querySelector('.ing-name').value.trim();
    const isBase = row.querySelector('.ing-isbase').checked;
    const isOptional = row.querySelector('.ing-optional').checked;
    const category = row.querySelector('.ing-category').value.trim();
    if (!ingName || amountRaw === '') return;
    if (isBase && !category) missingCategory = true;
    const ingredient = { name: ingName, amount: parseFloat(amountRaw), unit, isBase };
    if (isOptional) ingredient.optional = true;
    if (isBase) {
      ingredient.category = category;
      const alternatives = [];
      row.querySelectorAll('.ingredient-alt-row').forEach(altRow => {
        const altName = altRow.querySelector('.ing-alt-name').value.trim();
        const altCategory = altRow.querySelector('.ing-alt-category').value.trim();
        if (!altName) return; // an empty alternative row is just unused, not an error
        if (!altCategory) missingCategory = true;
        alternatives.push({ name: altName, category: altCategory });
      });
      if (alternatives.length > 0) ingredient.alternatives = alternatives;
    }
    ingredients.push(ingredient);
  });
  return { ingredients, missingCategory };
}

function wireAddForm() {
  document.getElementById('add-ingredient-btn').addEventListener('click', () => {
    document.getElementById('ingredient-rows').appendChild(createIngredientRow());
  });

  document.getElementById('cancel-edit-btn').addEventListener('click', cancelEdit);
  document.getElementById('field-variant-of').addEventListener('input', updateVariantOfHint);
  // Delegated, so it also covers ingredient rows added/removed later —
  // keeps the live ingredient-changes preview current as the draft
  // ingredients change, not just when "Variant of" itself changes.
  // Both events: 'input' for text/number fields, 'change' for the unit
  // <select> and the isBase/optional checkboxes.
  document.getElementById('ingredient-rows').addEventListener('input', updateVariantOfHint);
  document.getElementById('ingredient-rows').addEventListener('change', updateVariantOfHint);

  document.getElementById('add-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('form-status');
    const name = document.getElementById('field-name').value.trim();
    const glassType = document.getElementById('field-glass-type').value;
    const glassCustom = document.getElementById('field-glass-custom').value.trim();
    const instructions = document.getElementById('field-instructions').value.trim();
    const garnish = document.getElementById('field-garnish').value.trim();
    const notes = document.getElementById('field-notes').value.trim();

    const { ingredients, missingCategory } = collectIngredientsFromForm();

    if (!name || ingredients.length === 0 || !instructions) {
      statusEl.style.color = '#8B3A2B';
      statusEl.textContent = 'Please add a name, at least one ingredient, and instructions.';
      return;
    }
    if (missingCategory) {
      statusEl.style.color = '#8B3A2B';
      statusEl.textContent = 'Give each "on my shelf" ingredient (and any alternatives) a category (e.g. Gin, Bitters).';
      return;
    }

    let variantOf = null;
    let variantNote = '';
    const lockedByOwnVariants = state.editingId ? cocktailHasVariants(state.editingId) : false;
    if (!lockedByOwnVariants) {
      const rawVariantOf = document.getElementById('field-variant-of').value.trim();
      if (rawVariantOf) {
        const resolved = resolveVariantOf(rawVariantOf, state.editingId);
        if (resolved) {
          variantOf = resolved.target.id;
          variantNote = document.getElementById('field-variant-note').value.trim();
        }
      }
    }

    const traitOverrides = getFormTraitOverrides();
    const cocktailData = { name, glassType, glassCustom, ingredients, instructions, garnish, notes, variantOf, variantNote, traitOverrides };
    const submitBtn = document.getElementById('form-submit-btn');
    submitBtn.disabled = true;
    statusEl.style.color = '#5b4d2e';
    statusEl.textContent = 'Saving…';

    if (state.editingId) {
      const existing = state.cocktails.find(c => c.id === state.editingId);
      const cocktail = {
        id: state.editingId, ...cocktailData,
        isFavorite: existing ? existing.isFavorite : false,
        isMade: existing ? existing.isMade : false,
      };
      try {
        await updateCocktailRemote(cocktail);
      } catch (err) {
        console.error('Failed to save changes:', err);
        submitBtn.disabled = false;
        statusEl.style.color = '#8B3A2B';
        statusEl.textContent = "Couldn't save — check your connection and try again.";
        return;
      }
      const idx = state.cocktails.findIndex(c => c.id === state.editingId);
      if (idx !== -1) state.cocktails[idx] = cocktail;
      submitBtn.disabled = false;
      cancelEdit();
      statusEl.style.color = '#1E4D3B';
      statusEl.textContent = `Saved changes to "${name}".`;
    } else {
      const cocktail = { id: uid(), ...cocktailData };
      try {
        await insertCocktailRemote(cocktail);
      } catch (err) {
        console.error('Failed to save cocktail:', err);
        submitBtn.disabled = false;
        statusEl.style.color = '#8B3A2B';
        statusEl.textContent = "Couldn't save — check your connection and try again.";
        return;
      }
      state.cocktails.push(cocktail);
      submitBtn.disabled = false;
      statusEl.style.color = '#1E4D3B';
      statusEl.textContent = `Saved "${name}" to your collection.`;
      e.target.reset();
      resetIngredientRows();
      resetGlassField();
      resetVariantFields();
      resetQuizTraitsForm();
    }

    updateCategoryDatalist();
    updateVariantOfDatalist();
    renderBrowse();
    renderShelfManager();
    renderShelf();
  });
}

/* ---------------------------------------------------------
   Export / Import
--------------------------------------------------------- */
function wireExportImport() {
  document.getElementById('export-btn').addEventListener('click', () => {
    // variantOfName is derived, not stored — included so a variant link
    // can still be matched by name on import into a different install
    // where ids won't correspond to anything.
    const exportCocktails = state.cocktails.map(c => {
      if (!c.variantOf) return c;
      const original = state.cocktails.find(o => o.id === c.variantOf);
      return original ? { ...c, variantOfName: original.name } : c;
    });
    const payload = { cocktails: exportCocktails, shelf: state.shelf, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `bar-ledger-backup-${dateStr}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });

  document.getElementById('import-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      let data;
      try {
        data = JSON.parse(reader.result);
      } catch (err) {
        alert('That file is not valid JSON.');
        e.target.value = '';
        return;
      }
      if (!data || !Array.isArray(data.cocktails)) {
        alert('That file does not look like a Bar Ledger backup (expected a "cocktails" array).');
        e.target.value = '';
        return;
      }
      const existingByKey = new Map(state.cocktails.map(c => [normalize(c.name), c]));
      const toAdd = [];
      const toReplace = [];
      for (const c of data.cocktails) {
        if (!c || !c.name) continue;
        const key = normalize(c.name);
        if (existingByKey.has(key)) toReplace.push(c);
        else toAdd.push(c);
      }

      const proceed = confirm(
        `This will add ${toAdd.length} new cocktail(s)` +
        (toReplace.length > 0
          ? ` and replace ${toReplace.length} existing cocktail(s) with matching names (${toReplace.map(c => c.name).join(', ')}) with the imported version.`
          : '.') +
        ' Continue?'
      );
      if (!proceed) { e.target.value = ''; return; }

      const idRemap = new Map(); // original exported id -> final assigned id
      const prepared = [];
      for (const c of toAdd) {
        const originalId = c.id;
        if (!c.id) c.id = uid();
        if (originalId) idRemap.set(originalId, c.id);
        if (!c.notes) c.notes = '';
        normalizeGlass(c);
        prepared.push(c);
      }
      for (const c of toReplace) {
        const key = normalize(c.name);
        const existing = existingByKey.get(key);
        const originalId = c.id;
        c.id = existing.id; // keep the existing row's id so this is an update, not a duplicate
        if (originalId) idRemap.set(originalId, c.id);
        if (!c.notes) c.notes = '';
        normalizeGlass(c);
        prepared.push(c);
      }

      // Resolve variantOf for every imported cocktail: an id match wins
      // (remapped if this import reassigned it, or a live id already in the
      // collection); otherwise fall back to matching variantOfName by
      // name; otherwise the link is dropped but the cocktail is still
      // imported/kept.
      const finalIdByName = new Map(state.cocktails.map(c => [normalize(c.name), c.id]));
      for (const c of prepared) finalIdByName.set(normalize(c.name), c.id);
      const liveIds = new Set(state.cocktails.map(c => c.id));
      for (const c of prepared) {
        if (!c.variantOf) { c.variantOf = null; c.variantNote = c.variantNote || ''; continue; }
        let target = idRemap.get(c.variantOf) || (liveIds.has(c.variantOf) ? c.variantOf : null);
        if (!target && c.variantOfName) target = finalIdByName.get(normalize(c.variantOfName)) || null;
        if (target === c.id) target = null; // never a variant of itself
        c.variantOf = target || null;
        c.variantNote = target ? (c.variantNote || '') : '';
      }

      try {
        await upsertCocktailsRemote(prepared);
      } catch (err) {
        console.error('Import failed:', err);
        alert("Couldn't import — check your connection and try again.");
        e.target.value = '';
        return;
      }

      const byId = new Map(state.cocktails.map(c => [c.id, c]));
      for (const c of prepared) byId.set(c.id, c);
      state.cocktails = Array.from(byId.values());

      if (data.shelf && typeof data.shelf === 'object') {
        const shelfUpdates = Object.entries(data.shelf).filter(([, val]) => val);
        try {
          for (const [key] of shelfUpdates) {
            await upsertShelfRemote(key, true);
            state.shelf[key] = true;
          }
        } catch (err) {
          console.error('Failed to import shelf state:', err);
        }
      }

      updateCategoryDatalist();
      updateVariantOfDatalist();
      renderBrowse();
      renderShelfManager();
      renderShelf();
      e.target.value = '';
      alert(`Imported: ${toAdd.length} added, ${toReplace.length} replaced.`);
    };
    reader.readAsText(file);
  });
}

/* ---------------------------------------------------------
   Init
--------------------------------------------------------- */
async function init() {
  wireNav();
  watchPinRibbonHeight();
  wireUnitToggles();
  wireMadeFilterToggles();
  wireSearchInputs();
  wireModal();
  wireBottleModal();
  populateGlassSelect();
  wireGlassField();
  wireAddForm();
  wireExportImport();
  resetIngredientRows();
  resetGlassField();
  wireQuiz();
  wirePins();
  state.pinnedIds = loadPinnedIds();
  await loadState();
  updateCategoryDatalist();
  updateVariantOfDatalist();
  renderBrowse();
  renderShelfManager();
  renderShelf();
}

// Re-bucket the shelf manager's columns when a resize crosses one of
// maxShelfColumnsForViewport's breakpoints — debounced since 'resize'
// fires continuously while dragging a window edge.
let shelfResizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(shelfResizeTimer);
  shelfResizeTimer = setTimeout(() => {
    // Don't blow away an in-progress, unsaved rename just because the
    // window resized — leave the layout as-is until it's done.
    if (state.editingShelfItemKey === null) renderShelfManager();
  }, 150);
});

document.addEventListener('DOMContentLoaded', init);
