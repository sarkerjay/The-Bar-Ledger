/* =========================================================
   The Bar Ledger — quiz.js
   "What should I drink?" — picks one cocktail from the existing
   collection after a short multiple-choice quiz. Loaded after app.js;
   shares its global `state`, `normalize`, `UNITS`, `OZ_TO_ML`, ingredient
   helpers, the shelf/makeability checks and the card renderer.
========================================================= */

/* ---------------------------------------------------------
   Trait inference — pure, derived only from a cocktail's own data.
   Never stored; recomputed every time, then corrected field-by-field by
   that cocktail's own trait_overrides (see effectiveTraits).
--------------------------------------------------------- */
// The on-shelf "hard spirit" categories a base_spirit is picked from —
// matched against each ingredient's own `category` field (exactly how
// people already tag Bourbon/Rye/Scotch as "Whiskey", Tequila/Mezcal as
// "Tequila & Mezcal", etc.) rather than guessed from ingredient names.
// Anything else (Liqueur, Fortified Wine, Bitters, Absinthe, ...) falls
// into "Other base".
const QUIZ_SPIRIT_CATEGORIES = ['gin', 'vodka', 'rum', 'brandy', 'whiskey', 'tequila & mezcal'];
const QUIZ_SPIRIT_LABELS = {
  gin: 'Gin', vodka: 'Vodka', rum: 'Rum', brandy: 'Brandy', whiskey: 'Whiskey', 'tequila & mezcal': 'Tequila & Mezcal',
};
const QUIZ_OTHER_BASE = 'Other base';

const QUIZ_FLAVOURS = ['Sweet', 'Sour', 'Bitter', 'Herbal', 'Smoky'];
const QUIZ_STRENGTHS = ['Boozy', 'Light']; // trait values only — see QUIZ_BALANCED for the question's third answer
const QUIZ_SERVES = ['Up', 'On the rocks', 'Tall and fizzy'];
const QUIZ_EFFORTS = ['Quick build', 'Happy to shake'];

// "Balanced" is a real, selectable answer to "How strong?" (not just
// reachable via "Surprise me") — it scores a cocktail whose own strength
// trait is neutral (a sour with no long mixer), rather than contributing
// nothing like "Surprise me" does.
const QUIZ_BALANCED = 'Balanced';
const QUIZ_STRENGTH_QUESTION_OPTIONS = ['Boozy', QUIZ_BALANCED, 'Light'];

// Starting-point scoring weights — kept in one place so they're easy to
// tune without hunting through the scoring function.
const QUIZ_WEIGHTS = {
  flavour: 3,
  strength: 2,
  serve: 2,
  effort: 1,
  newFamiliar: 2,
  oneBottleAway: -2,
};

// A measured-volume amount in ml, or null for a unit that isn't one
// (dash, barspoon, "top with", a whole egg white, ...) — those never
// count toward a "largest/longest" comparison.
function quizAmountMl(ingredient) {
  const def = UNITS[ingredient.unit];
  if (!def || !def.volume) return null;
  if (ingredient.unit === 'oz') return ingredient.amount * OZ_TO_ML;
  if (ingredient.unit === 'cl') return ingredient.amount * 10;
  return ingredient.amount;
}

// Optional ingredients are ignored everywhere trait inference looks.
function quizActiveIngredients(cocktail) {
  return (cocktail.ingredients || []).filter(i => !i.optional);
}

// Case-insensitive text to match keyword rules against — the
// ingredient's own name/category plus every alternative's, since an
// alternative should trigger the same trait as its primary would.
function quizTextBlob(ingredient) {
  const alts = ingredient.alternatives || [];
  const parts = [ingredient.name, ingredient.category, ...alts.flatMap(a => [a.name, a.category])];
  return parts.filter(Boolean).join(' ').toLowerCase();
}

function inferBaseSpirit(cocktail) {
  const candidates = [];
  for (const ing of cocktail.ingredients || []) {
    if (!ing.isBase || ing.optional) continue;
    for (const variant of ingredientVariants(ing)) {
      const key = normalize(variant.category || '');
      if (QUIZ_SPIRIT_CATEGORIES.includes(key)) {
        candidates.push({ label: QUIZ_SPIRIT_LABELS[key], ml: quizAmountMl(ing) });
        break; // a slot counts once even if several alternatives are spirits
      }
    }
  }
  if (candidates.length === 0) return QUIZ_OTHER_BASE;
  let best = candidates[0];
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i];
    if ((c.ml ?? -1) > (best.ml ?? -1)) best = c;
  }
  return best.label;
}

const QUIZ_CITRUS_JUICE_RE = /\b(lemon|lime|grapefruit)\b[^,]*\bjuice\b/i;
const QUIZ_BITTER_NAME_RE = /\b(campari|aperol|cynar|fernet)\b/i;
const QUIZ_HERBAL_RE = /\b(chartreuse|b[ée]n[ée]dictine|absinthe|g[ée]n[ée]py)\b/i;
const QUIZ_SMOKY_RE = /\b(mezcal|peated)\b/i;
const QUIZ_SWEET_LIQUEUR_RE = /\b(cream liqueur|irish cream|coffee liqueur|kahl[úu]a|cr[eè]me de cacao)\b/i;
const QUIZ_SWEETENER_RE = /\b(simple syrup|honey syrup|syrup|sugar|grenadine|orgeat)\b/i;
const QUIZ_LIGHT_MIXER_RE = /\b(soda water|soda|tonic|ginger beer|ginger ale|prosecco|champagne)\b/i;
const QUIZ_JUICE_RE = /\bjuice\b/i;

function inferFlavour(cocktail) {
  const tags = new Set();
  const ingredients = quizActiveIngredients(cocktail);

  if (ingredients.some(i => QUIZ_CITRUS_JUICE_RE.test(quizTextBlob(i)))) tags.add('Sour');

  let bitterByDash = 0;
  for (const i of ingredients) {
    const blob = quizTextBlob(i);
    if (QUIZ_BITTER_NAME_RE.test(blob) || /\bamaro\b/i.test(blob)) tags.add('Bitter');
    if (/\bbitters\b/i.test(blob) && i.unit === 'dash') bitterByDash += i.amount;
  }
  if (bitterByDash >= 3) tags.add('Bitter');

  if (ingredients.some(i => QUIZ_HERBAL_RE.test(quizTextBlob(i)) || /\bherbal\b/i.test(i.category || ''))) {
    tags.add('Herbal');
  }

  if (ingredients.some(i => QUIZ_SMOKY_RE.test(quizTextBlob(i)))) tags.add('Smoky');

  if (ingredients.some(i => QUIZ_SWEET_LIQUEUR_RE.test(quizTextBlob(i)))) {
    tags.add('Sweet');
  } else if (!tags.has('Bitter')) {
    let sweetMl = 0, citrusMl = 0;
    for (const i of ingredients) {
      const ml = quizAmountMl(i);
      if (ml == null) continue;
      const blob = quizTextBlob(i);
      if (QUIZ_SWEETENER_RE.test(blob)) sweetMl += ml;
      if (QUIZ_CITRUS_JUICE_RE.test(blob)) citrusMl += ml;
    }
    if (sweetMl > 0 && sweetMl >= citrusMl) tags.add('Sweet');
  }

  return Array.from(tags);
}

function quizHasCitrusJuice(cocktail) {
  return quizActiveIngredients(cocktail).some(i => QUIZ_CITRUS_JUICE_RE.test(quizTextBlob(i)));
}

function quizHasLightMixer(cocktail) {
  const ingredients = quizActiveIngredients(cocktail);
  if (ingredients.some(i => QUIZ_LIGHT_MIXER_RE.test(quizTextBlob(i)))) return true;
  return ingredients.some(i => {
    const blob = quizTextBlob(i);
    if (!QUIZ_JUICE_RE.test(blob)) return false;
    const ml = quizAmountMl(i);
    return ml != null && ml > 60;
  });
}

function inferStrength(cocktail) {
  if (quizHasLightMixer(cocktail)) return 'Light';
  if (quizHasCitrusJuice(cocktail)) return null; // a sour with no long mixer scores neutral
  return 'Boozy';
}

function inferServe(cocktail) {
  if (quizHasLightMixer(cocktail)) return 'Tall and fizzy'; // same mixer match as Light
  if (cocktail.glassType === 'rocks') return 'On the rocks';
  if (cocktail.glassType === 'coupe' || cocktail.glassType === 'martini') return 'Up';
  return null;
}

function inferEffort(cocktail) {
  const ingredients = quizActiveIngredients(cocktail);
  const shakesInInstructions = /\bshake\b/i.test(cocktail.instructions || '');
  const hasEggWhite = ingredients.some(i => /\begg white\b/i.test(i.name || ''));
  if (shakesInInstructions || quizHasCitrusJuice(cocktail) || hasEggWhite) return 'Happy to shake';
  return 'Quick build';
}

// Pure — never reads or writes trait_overrides. See effectiveTraits.
function inferTraits(cocktail) {
  return {
    base_spirit: inferBaseSpirit(cocktail),
    flavour: inferFlavour(cocktail),
    strength: inferStrength(cocktail),
    serve: inferServe(cocktail),
    effort: inferEffort(cocktail),
  };
}

// inferTraits() plus that cocktail's own manual corrections, field by
// field. A key present in traitOverrides (including an explicit null,
// for "deliberately no tag") replaces the inferred value; a missing key
// keeps it.
function effectiveTraits(cocktail) {
  const inferred = inferTraits(cocktail);
  const overrides = cocktail.traitOverrides || {};
  const pick = (key) => (Object.prototype.hasOwnProperty.call(overrides, key) ? overrides[key] : inferred[key]);
  return {
    base_spirit: pick('base_spirit'),
    flavour: pick('flavour'),
    strength: pick('strength'),
    serve: pick('serve'),
    effort: pick('effort'),
  };
}

/* ---------------------------------------------------------
   Fresh-items checklist — "I have these in" on the quiz's first screen.
   Quiz-only: never touches shelf tracking or the main recipe list.
   Ticked by default every day; unticking one excludes any recipe that
   needs it (ingredient or garnish) until you re-tick it or the day
   rolls over. Persisted per-device in localStorage, dated so it resets
   automatically each day.
--------------------------------------------------------- */
// The word list mapping recipe ingredient/garnish text to each checklist
// item — the one place to extend if you add more items later. Matched
// only against non-base, uncategorized ingredient text (base ingredients
// always carry a shelf category — Gin, Liqueur, Bitters, etc. — so a
// liqueur that happens to share a fruit's name, like Orange Curaçao or
// Maraschino Liqueur, never reaches these patterns at all) and against
// the free-text garnish field.
const QUIZ_FRESH_ITEMS_CONFIG = {
  lemons:   { label: 'Lemons',   pattern: /\blemons?\b/i },
  limes:    { label: 'Limes',    pattern: /\blimes?\b/i },
  oranges:  { label: 'Oranges',  pattern: /\boranges?\b/i },
  cherries: { label: 'Cherries', pattern: /\bcherr(?:y|ies)\b/i },
  olives:   { label: 'Olives',   pattern: /\bolives?\b/i },
  mint:     { label: 'Mint',     pattern: /\bmint\b/i },
  eggs:     { label: 'Eggs',     pattern: /\beggs?\b/i },
};
const QUIZ_FRESH_ITEM_KEYS = Object.keys(QUIZ_FRESH_ITEMS_CONFIG);

// Text that mentions a tracked word but isn't actually fresh fruit — a
// shelf-stable flavoring product, not something that goes bad. Checked
// before the word list above, so these never consume a checklist tick
// even though they're non-base/uncategorized like a real mixer. Extend
// this if another non-base "looks fresh but isn't" ingredient shows up.
const QUIZ_FRESH_ITEM_EXCLUDE_RE = /\b(flower water|bottled)\b/i;

function quizMatchFreshItemsInText(text) {
  if (!text || QUIZ_FRESH_ITEM_EXCLUDE_RE.test(text)) return [];
  const keys = [];
  for (const key of QUIZ_FRESH_ITEM_KEYS) {
    if (QUIZ_FRESH_ITEMS_CONFIG[key].pattern.test(text)) keys.push(key);
  }
  return keys;
}

// Parses one piece of ingredient-name or garnish text into a fresh-item
// requirement: null (nothing trackable mentioned, never blocks), or
// { andKeys, orGroups } — every andKey must be ticked AND every orGroup
// must have at least one ticked key. Handles:
//  - a trailing "(optional)" on the whole string -> no requirement
//  - a comma-separated clause containing the word "optional" -> that
//    clause is dropped entirely, whether or not it has its own "or"
//  - "X and Y" / "X, Y[, and Z]" -> every one of X/Y/Z required (AND)
//  - "X or Y" / "X / Y" / "X and/or Y" / an Oxford-comma "X, Y, or Z"
//    -> the whole list becomes one OR group; if any item in that list
//      isn't itself a tracked word (e.g. "lime, cucumber, or herbs" —
//      cucumber/herbs aren't tracked), that untracked alternative is
//      always "available", so the whole requirement is dropped
// This same function is used for ingredient names and for garnish text
// — the grammar is identical either way.
function quizParseFreshItemText(text) {
  if (!text || !text.trim()) return null;
  const trimmed = text.trim();
  // A trailing parenthetical mentioning "optional" — "(optional)",
  // "(both optional)", etc. — makes the whole garnish non-blocking.
  if (/\([^)]*\boptional\b[^)]*\)\s*$/i.test(trimmed)) return null;

  const normalized = trimmed.replace(/and\/or/gi, ' or ');
  const hasAnd = /\band\b/i.test(normalized);
  const hasOrOrSlash = /\bor\b/i.test(normalized) || normalized.includes('/');

  // "Optional" drops just the and/or/comma-separated part it's attached
  // to ("Orange slice and optional lemon twist" keeps Oranges, drops the
  // lemon twist), not the whole string, whichever branch below handles it.
  const dropOptionalParts = (parts) => parts.map(s => s.trim()).filter(s => s && !/\boptional\b/i.test(s));

  if (hasAnd) {
    const parts = dropOptionalParts(normalized.split(/,|\band\b/i));
    const keys = [...new Set(parts.flatMap(quizMatchFreshItemsInText))];
    return keys.length ? { andKeys: keys, orGroups: [] } : null;
  }
  if (hasOrOrSlash) {
    const parts = dropOptionalParts(normalized.split(/,|\bor\b|\//i));
    if (parts.length === 0) return null;
    const matchedPerPart = parts.map(quizMatchFreshItemsInText);
    if (matchedPerPart.some(k => k.length === 0)) return null; // an untracked alternative exists -> never blocks
    const keys = [...new Set(matchedPerPart.flat())];
    return keys.length ? { andKeys: [], orGroups: [keys] } : null;
  }
  const parts = dropOptionalParts(normalized.split(','));
  const keys = [...new Set(parts.flatMap(quizMatchFreshItemsInText))];
  return keys.length ? { andKeys: keys, orGroups: [] } : null;
}

function quizFreshRequirementSatisfied(req, ticked) {
  if (!req) return true;
  if (req.andKeys.some(k => !ticked[k])) return false;
  return req.orGroups.every(group => group.some(k => ticked[k]));
}

// A base ingredient's own category (Gin, Liqueur, Bitters, Fortified
// Wine, ...) means it's a shelf item, never fresh-item-gated, regardless
// of what its name happens to contain.
function quizIngredientFreshRequirement(ingredient) {
  if (ingredient.category) return null;
  return quizParseFreshItemText(ingredient.name);
}

// A slot (ingredient + any alternatives) is blocked only if every one of
// its variants needs something unticked — matches the same "alternatives
// count as satisfying the slot" rule used elsewhere in this app.
function quizSlotPassesFreshItems(ingredient, ticked) {
  if (ingredient.optional) return true;
  return ingredientVariants(ingredient).some(v => {
    if (v.category) return true; // a categorized alternative isn't fresh-gated at all
    return quizFreshRequirementSatisfied(quizParseFreshItemText(v.name), ticked);
  });
}

function quizCocktailPassesFreshItems(cocktail, ticked) {
  for (const ing of cocktail.ingredients || []) {
    if (!quizSlotPassesFreshItems(ing, ticked)) return false;
  }
  return quizFreshRequirementSatisfied(quizParseFreshItemText(cocktail.garnish || ''), ticked);
}

const QUIZ_FRESH_ITEMS_STORAGE_KEY = 'barledger.quizFreshItems.v1';

function quizTodayString() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function quizAllFreshTicked() {
  return Object.fromEntries(QUIZ_FRESH_ITEM_KEYS.map(k => [k, true]));
}

// Unticked items persist only for the rest of today, on this device —
// a fresh day always starts back at "everything's in".
function quizLoadFreshTicked() {
  try {
    const raw = localStorage.getItem(QUIZ_FRESH_ITEMS_STORAGE_KEY);
    if (!raw) return quizAllFreshTicked();
    const parsed = JSON.parse(raw);
    if (parsed.date !== quizTodayString()) return quizAllFreshTicked();
    return { ...quizAllFreshTicked(), ...parsed.ticked };
  } catch (err) {
    return quizAllFreshTicked();
  }
}

function quizSaveFreshTicked(ticked) {
  try {
    localStorage.setItem(QUIZ_FRESH_ITEMS_STORAGE_KEY, JSON.stringify({ date: quizTodayString(), ticked }));
  } catch (err) {
    // Private browsing / storage disabled / quota — the checklist just
    // won't persist across reloads today; not worth surfacing an error.
  }
}

// Among currently-unticked items, which one (if re-ticked) would unlock
// the most candidates in `pool` — for the "nothing fits" fallback
// message. Null if ticking any single unticked item wouldn't help.
function quizSuggestFreshItemUnlock(pool, ticked) {
  let best = null;
  for (const key of QUIZ_FRESH_ITEM_KEYS) {
    if (ticked[key]) continue;
    const hypothetical = { ...ticked, [key]: true };
    const count = pool.filter(e => quizCocktailPassesFreshItems(e.cocktail, hypothetical)).length;
    if (count > 0 && (!best || count > best.count)) best = { key, count, label: QUIZ_FRESH_ITEMS_CONFIG[key].label };
  }
  return best;
}

/* ---------------------------------------------------------
   Filtering & scoring
--------------------------------------------------------- */
// On-shelf hard-spirit categories, for Question 1's options — only ones
// you actually have at least one bottle of right now.
function quizSpiritOptions() {
  return collectShelfIngredients()
    .filter(g => QUIZ_SPIRIT_CATEGORIES.includes(g.key) && g.items.some(item => state.shelf[item.key]))
    .map(g => ({ key: g.key, label: g.label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

// Whether at least one cocktail in the collection has no hard spirit at
// all (fortified wine, liqueur, bitters, ...) — "Other base" isn't an
// on-shelf ingredient category, so it's offered whenever such a recipe
// exists at all, rather than gated on shelf stock like the others.
function quizHasOtherBaseOption() {
  return state.cocktails.some(c => effectiveTraits(c).base_spirit === QUIZ_OTHER_BASE);
}

// Availability filter only — 'makeable' keeps fully makeable recipes,
// 'oneAway' also keeps ones exactly one bottle away, 'all' keeps every
// recipe regardless of bottle availability. Everything else (spirit,
// flavour, fresh items, ...) only scores or narrows from here.
function quizCandidates(availabilityMode) {
  return state.cocktails.map(c => {
    const missingSlots = missingBaseIngredients(c);
    return { cocktail: c, oneAway: missingSlots.length === 1, missingSlots, missingSlot: missingSlots.length === 1 ? missingSlots[0] : null };
  }).filter(entry => {
    if (availabilityMode === 'all') return true;
    if (availabilityMode === 'oneAway') return entry.oneAway || isMakeable(entry.cocktail);
    return isMakeable(entry.cocktail);
  });
}

function quizScore(entry, answers) {
  const traits = effectiveTraits(entry.cocktail);
  let score = 0;
  if (answers.flavour && (traits.flavour || []).includes(answers.flavour)) score += QUIZ_WEIGHTS.flavour;
  if (answers.strength) {
    const strengthMatches = answers.strength === QUIZ_BALANCED ? traits.strength == null : traits.strength === answers.strength;
    if (strengthMatches) score += QUIZ_WEIGHTS.strength;
  }
  if (answers.serve && traits.serve === answers.serve) score += QUIZ_WEIGHTS.serve;
  if (answers.effort && traits.effort === answers.effort) score += QUIZ_WEIGHTS.effort;
  if (answers.made === 'new' && !entry.cocktail.isMade) score += QUIZ_WEIGHTS.newFamiliar;
  if (answers.made === 'favourite' && entry.cocktail.isMade) score += QUIZ_WEIGHTS.newFamiliar;
  // Scales with how many bottles are missing (not just a flat one-away
  // penalty), so a fully-makeable drink always wins and a two-away drink
  // ranks below a one-away one, even in "Show me everything".
  score += QUIZ_WEIGHTS.oneBottleAway * entry.missingSlots.length;
  return score;
}

// Sorts by score, then picks randomly among the top-scoring group so
// repeat quizzes don't always return the same drink. Null if `pool` is
// empty — the caller decides what that means.
function quizPickFrom(pool, answers) {
  if (pool.length === 0) return null;
  const scored = pool.map(entry => ({ entry, score: quizScore(entry, answers) }));
  scored.sort((a, b) => b.score - a.score);
  const topScore = scored[0].score;
  const top = scored.filter(s => s.score === topScore);
  return top[Math.floor(Math.random() * top.length)].entry;
}

// Applies the spirit filter the same way everywhere it's used — falling
// back to the unfiltered pool if the chosen spirit has no candidates in
// it, rather than emptying the pool outright.
function quizFilterBySpirit(pool, spiritAnswer) {
  if (!spiritAnswer) return { pool, fallback: false };
  const bySpirit = pool.filter(e => effectiveTraits(e.cocktail).base_spirit === spiritAnswer);
  return bySpirit.length > 0 ? { pool: bySpirit, fallback: false } : { pool, fallback: true };
}

// The full pick for the current quiz state: availability filter, then
// fresh items (a missing fresh item never counts as a missing bottle —
// it's a separate, hard exclusion in all three availability modes), then
// the spirit filter (falling back to ignoring it if that empties the
// pool), then scoring — excluding anything already shown this session.
// Returns { entry, exhausted, spiritFallback, freshSuggestion }; entry is
// null when exhausted is true (every candidate shown) or when fresh
// items are the blocker (freshSuggestion then names the best unticked
// item to re-tick, or null if none would help).
function quizPick() {
  const q = state.quiz;
  const base = quizCandidates(q.availability);
  if (base.length === 0) return { entry: null, exhausted: false, spiritFallback: false, freshBlocked: false, freshSuggestion: null };

  const freshOk = base.filter(e => quizCocktailPassesFreshItems(e.cocktail, state.quizFreshTicked));
  if (freshOk.length === 0) {
    return {
      entry: null, exhausted: false, spiritFallback: false, freshBlocked: true,
      freshSuggestion: quizSuggestFreshItemUnlock(base, state.quizFreshTicked),
    };
  }

  const unseen = freshOk.filter(e => !q.shownIds.includes(e.cocktail.id));
  if (unseen.length === 0) return { entry: null, exhausted: true, spiritFallback: false, freshBlocked: false, freshSuggestion: null };

  const { pool, fallback } = quizFilterBySpirit(unseen, q.answers.spirit);
  return { entry: quizPickFrom(pool, q.answers), exhausted: false, spiritFallback: fallback, freshBlocked: false, freshSuggestion: null };
}

// The pool Q2-Q6's own options are gated against: availability + fresh
// items + spirit (the true hard filters), same fallback-if-empty spirit
// behavior as the actual pick. Never excludes already-shown drinks —
// gating only happens while working through the questions, before any
// pick has been made this round. Recomputed fresh on every render, so
// going Back and changing an earlier answer correctly reshuffles what's
// offered next.
function quizAvailablePoolForGating() {
  const q = state.quiz;
  const base = quizCandidates(q.availability).filter(e => quizCocktailPassesFreshItems(e.cocktail, state.quizFreshTicked));
  return quizFilterBySpirit(base, q.answers.spirit).pool;
}

// Whether `opt` is a real answer to offer for question `key` — true if
// at least one candidate in `pool` actually has that trait. Flavour,
// strength, serve, effort and new/favourite are soft-scored preferences
// in quizScore, not hard filters, so this only ever hides a dead-end
// choice; it never cross-filters by another question's own answer.
function quizOptionIsPresent(key, opt, pool) {
  return pool.some(entry => {
    const traits = effectiveTraits(entry.cocktail);
    if (key === 'flavour') return (traits.flavour || []).includes(opt);
    if (key === 'strength') return opt === QUIZ_BALANCED ? traits.strength == null : traits.strength === opt;
    if (key === 'serve') return traits.serve === opt;
    if (key === 'effort') return traits.effort === opt;
    if (key === 'made') return opt === 'Something new' ? !entry.cocktail.isMade : entry.cocktail.isMade;
    return true;
  });
}

/* ---------------------------------------------------------
   Quiz state
--------------------------------------------------------- */
// screen: 0 = availability toggle, 1-6 = the six questions, 7 = result.
function freshQuizState() {
  return {
    screen: 0,
    availability: 'makeable', // 'makeable' | 'oneAway' | 'all'
    answers: { spirit: null, flavour: null, strength: null, serve: null, effort: null, made: null },
    shownIds: [],
    result: null, // quizPick()'s return value, held for the current result screen
  };
}

const QUIZ_QUESTIONS = [
  { key: 'spirit', title: 'What are we drinking?' },
  { key: 'flavour', title: 'What flavour are you after?', options: QUIZ_FLAVOURS },
  { key: 'strength', title: 'How strong?', options: QUIZ_STRENGTH_QUESTION_OPTIONS },
  { key: 'serve', title: 'How do you want it served?', options: QUIZ_SERVES },
  { key: 'effort', title: 'How much effort?', options: ['Quick build', 'Happy to shake'] },
  { key: 'made', title: 'Something new or an old favourite?', options: ['Something new', 'An old favourite'] },
];

/* ---------------------------------------------------------
   Rendering
--------------------------------------------------------- */
function quizEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function renderQuiz() {
  if (!state.quiz) state.quiz = freshQuizState();
  const slot = document.getElementById('quiz-slot');
  slot.innerHTML = '';
  const q = state.quiz;
  if (q.screen === 0) renderQuizAvailabilityScreen(slot);
  else if (q.screen >= 1 && q.screen <= 6) renderQuizQuestionScreen(slot, q.screen);
  else renderQuizResultScreen(slot);
}

function quizProgressLine(current, total) {
  const p = quizEl('p', 'quiz-progress', `Question ${current} of ${total}`);
  return p;
}

function quizProgressBar(current, total) {
  const track = quizEl('div', 'quiz-progress-track');
  const fill = quizEl('div', 'quiz-progress-fill');
  fill.style.width = Math.round((current / total) * 100) + '%';
  track.appendChild(fill);
  return track;
}

// A, B, C, ... — Typeform-style badge on every answer tile, including
// "Surprise me" (it's just another answer, not a separate side action).
function quizLetter(index) {
  return String.fromCharCode(65 + index);
}

function renderQuizAvailabilityScreen(slot) {
  const wrap = quizEl('div', 'quiz-screen quiz-screen-intro');
  wrap.appendChild(quizEl('h2', 'quiz-heading', 'What should I drink?'));
  wrap.appendChild(quizEl('p', 'quiz-intro-text', 'Answer a few quick questions and we’ll pick something from your own collection.'));

  const q = state.quiz;
  const optionsWrap = quizEl('div', 'quiz-options');
  const makeOpt = (letter, value, label) => {
    const btn = quizOptionButton(letter, label, () => { q.availability = value; renderQuiz(); });
    btn.classList.toggle('is-active', q.availability === value);
    return btn;
  };
  optionsWrap.appendChild(makeOpt('A', 'makeable', 'Only what I can make'));
  optionsWrap.appendChild(makeOpt('B', 'oneAway', 'Include one bottle away'));
  optionsWrap.appendChild(makeOpt('C', 'all', 'Show me everything'));
  wrap.appendChild(optionsWrap);

  wrap.appendChild(renderQuizFreshItemsChecklist());

  const actionsRow = quizEl('div', 'quiz-intro-actions');

  const startBtn = quizEl('button', 'primary-btn quiz-start-btn', 'Start Quiz');
  startBtn.type = 'button';
  startBtn.addEventListener('click', () => {
    q.screen = 1;
    renderQuiz();
  });
  actionsRow.appendChild(startBtn);

  const randomiseBtn = quizEl('button', 'ghost-btn', 'Surprise me, randomise it!');
  randomiseBtn.type = 'button';
  randomiseBtn.title = 'Skip the questions and jump straight to a random pick from this availability + fresh-items setting';
  randomiseBtn.addEventListener('click', () => {
    q.screen = 7;
    renderQuiz();
  });
  actionsRow.appendChild(randomiseBtn);

  wrap.appendChild(actionsRow);

  slot.appendChild(wrap);
}

function renderQuizFreshItemsChecklist() {
  const wrap = quizEl('div', 'quiz-fresh-items');
  wrap.appendChild(quizEl('p', 'quiz-fresh-items-label', 'I have these in:'));
  const row = quizEl('div', 'quiz-fresh-chip-row');
  for (const key of QUIZ_FRESH_ITEM_KEYS) {
    const ticked = !!state.quizFreshTicked[key];
    const chip = quizEl('button', 'quiz-fresh-chip' + (ticked ? ' is-ticked' : ''), QUIZ_FRESH_ITEMS_CONFIG[key].label);
    chip.type = 'button';
    chip.setAttribute('aria-pressed', String(ticked));
    chip.addEventListener('click', () => {
      state.quizFreshTicked[key] = !state.quizFreshTicked[key];
      quizSaveFreshTicked(state.quizFreshTicked);
      renderQuiz();
    });
    row.appendChild(chip);
  }
  wrap.appendChild(row);
  return wrap;
}

function renderQuizQuestionScreen(slot, screenIndex) {
  const qDef = QUIZ_QUESTIONS[screenIndex - 1];
  const q = state.quiz;
  const wrap = quizEl('div', 'quiz-screen quiz-screen-question');
  wrap.appendChild(quizProgressBar(screenIndex, QUIZ_QUESTIONS.length));
  wrap.appendChild(quizProgressLine(screenIndex, QUIZ_QUESTIONS.length));
  wrap.appendChild(quizEl('h2', 'quiz-heading', qDef.title));

  const goTo = (screen) => { q.screen = screen; renderQuiz(); };
  const answerAndAdvance = (key, value) => { q.answers[key] = value; goTo(screenIndex + 1); };

  // Every question's answer list ends with "Surprise me" as a regular
  // option (same letter-badged tile as the rest), not a separate action
  // off to the side — it still contributes nothing to scoring.
  const choices = [];
  if (qDef.key === 'spirit') {
    for (const s of quizSpiritOptions()) {
      choices.push({ label: s.label, onClick: () => answerAndAdvance('spirit', s.label) });
    }
    if (quizHasOtherBaseOption()) {
      choices.push({ label: 'Something else (no hard spirit)', onClick: () => answerAndAdvance('spirit', QUIZ_OTHER_BASE) });
    }
  } else {
    const valueFor = (label) => {
      if (qDef.key === 'made') return label === 'Something new' ? 'new' : 'favourite';
      return label;
    };
    const pool = quizAvailablePoolForGating();
    for (const opt of qDef.options) {
      if (!quizOptionIsPresent(qDef.key, opt, pool)) continue;
      choices.push({ label: opt, onClick: () => answerAndAdvance(qDef.key, valueFor(opt)) });
    }
  }
  choices.push({ label: 'Surprise me', onClick: () => answerAndAdvance(qDef.key, null) });

  const optionsWrap = quizEl('div', 'quiz-options');
  choices.forEach((c, i) => {
    optionsWrap.appendChild(quizOptionButton(quizLetter(i), c.label, c.onClick));
  });
  wrap.appendChild(optionsWrap);

  const footer = quizEl('div', 'quiz-footer');
  const backLink = quizEl('button', 'quiz-back-link', '← Back');
  backLink.type = 'button';
  backLink.addEventListener('click', () => goTo(screenIndex - 1));
  footer.appendChild(backLink);
  wrap.appendChild(footer);

  slot.appendChild(wrap);
}

function quizOptionButton(letter, label, onClick) {
  const btn = quizEl('button', 'quiz-option-btn');
  btn.type = 'button';
  btn.appendChild(quizEl('span', 'quiz-option-letter', letter));
  btn.appendChild(quizEl('span', 'quiz-option-label', label));
  btn.addEventListener('click', onClick);
  return btn;
}

function renderQuizResultScreen(slot) {
  const q = state.quiz;
  if (!q.result) {
    q.result = quizPick();
    if (q.result.entry) q.shownIds.push(q.result.entry.cocktail.id);
  }

  const wrap = quizEl('div', 'quiz-screen quiz-screen-result');

  if (q.result.exhausted) {
    wrap.appendChild(quizEl('h2', 'quiz-heading', "That's every drink that fits"));
    wrap.appendChild(quizEl('p', 'quiz-intro-text', "You've seen every candidate this round — start over for a fresh pick."));
    const startOverBtn = quizEl('button', 'primary-btn', 'Start over');
    startOverBtn.type = 'button';
    startOverBtn.addEventListener('click', quizStartOver);
    wrap.appendChild(startOverBtn);
    slot.appendChild(wrap);
    return;
  }

  if (q.result.freshBlocked) {
    wrap.appendChild(quizEl('h2', 'quiz-heading', "Nothing fits what's fresh right now"));
    const suggestion = q.result.freshSuggestion;
    const text = suggestion
      ? `${suggestion.label} would open up ${suggestion.count} more ${suggestion.count === 1 ? 'drink' : 'drinks'}.`
      : "Try ticking back on something in the checklist, or add a few more cocktails to your ledger.";
    wrap.appendChild(quizEl('p', 'quiz-intro-text', text));
    const startOverBtn = quizEl('button', 'primary-btn', 'Start over');
    startOverBtn.type = 'button';
    startOverBtn.addEventListener('click', quizStartOver);
    wrap.appendChild(startOverBtn);
    slot.appendChild(wrap);
    return;
  }

  if (!q.result.entry) {
    wrap.appendChild(quizEl('h2', 'quiz-heading', "Nothing fits right now"));
    wrap.appendChild(quizEl('p', 'quiz-intro-text', "Try the other availability setting, or add a few more cocktails to your ledger."));
    const startOverBtn = quizEl('button', 'primary-btn', 'Start over');
    startOverBtn.type = 'button';
    startOverBtn.addEventListener('click', quizStartOver);
    wrap.appendChild(startOverBtn);
    slot.appendChild(wrap);
    return;
  }

  const { entry, spiritFallback } = q.result;
  const cocktail = entry.cocktail;

  wrap.appendChild(quizEl('h2', 'quiz-heading', 'Your drink'));

  if (spiritFallback && q.answers.spirit) {
    wrap.appendChild(quizEl('p', 'quiz-fallback-note', `No ${q.answers.spirit} drinks available, here's the closest match.`));
  }

  wrap.appendChild(quizEl('p', 'quiz-reason-line', quizReasonLine(entry)));

  if (entry.missingSlots.length > 0) {
    const n = entry.missingSlots.length;
    const names = entry.missingSlots.map(s => s.name).join(', ');
    wrap.appendChild(quizEl('p', 'quiz-missing-note', `Missing ${n} ${n === 1 ? 'bottle' : 'bottles'}: ${names}`));
  }

  const cardGrid = quizEl('div', 'quiz-result-card');
  cardGrid.appendChild(renderCard(cocktail, state.unit, {
    showAvailability: false,
    missingHighlightKeys: entry.missingSlots.map(s => normalize(s.name)),
  }));
  wrap.appendChild(cardGrid);

  const actions = quizEl('div', 'quiz-result-actions');
  const anotherBtn = quizEl('button', 'primary-btn', 'Give me another');
  anotherBtn.type = 'button';
  anotherBtn.addEventListener('click', () => {
    q.result = null;
    renderQuiz();
  });
  actions.appendChild(anotherBtn);

  const startOverBtn = quizEl('button', 'ghost-btn', 'Start over');
  startOverBtn.type = 'button';
  startOverBtn.addEventListener('click', quizStartOver);
  actions.appendChild(startOverBtn);
  wrap.appendChild(actions);

  renderQuizTraitCorrectionPanel(wrap, cocktail);

  slot.appendChild(wrap);
}

// "Bitter, stirred, gin-based" — a short, human summary of why this
// drink matched, built straight from its effective traits.
function quizReasonLine(entry) {
  const traits = effectiveTraits(entry.cocktail);
  const parts = [];
  if (traits.flavour && traits.flavour.length) parts.push(traits.flavour.join('/'));
  if (traits.effort === 'Quick build') parts.push('built');
  else if (traits.effort === 'Happy to shake') parts.push('shaken or stirred');
  if (traits.base_spirit && traits.base_spirit !== QUIZ_OTHER_BASE) {
    parts.push(traits.base_spirit.toLowerCase() + '-based');
  }
  if (parts.length === 0) return 'A solid pick from your collection.';
  return parts.join(', ').replace(/^./, c => c.toUpperCase());
}

function quizStartOver() {
  state.quiz = freshQuizState();
  renderQuiz();
}

/* ---------------------------------------------------------
   Trait override editor — shared between the quiz result screen's
   inline "Not quite right?" panel and the Add/Edit form's collapsed
   "Quiz traits" section (see renderQuizTraitsFormSection below). Reads
   inferred traits fresh every time and only ever writes the keys the
   person actually touches.
--------------------------------------------------------- */
function quizTraitFieldRow(labelText, isOverridden, onReset) {
  const row = quizEl('div', 'quiz-trait-row');
  const labelLine = quizEl('div', 'quiz-trait-label-line');
  labelLine.appendChild(quizEl('span', 'quiz-trait-label', labelText));
  if (isOverridden) {
    const resetLink = quizEl('button', 'quiz-trait-reset-link', 'Reset to auto');
    resetLink.type = 'button';
    resetLink.addEventListener('click', onReset);
    labelLine.appendChild(resetLink);
  }
  row.appendChild(labelLine);
  return row;
}

function quizBuildSelect(options, current, includeBlank, blankLabel) {
  const select = document.createElement('select');
  const opts = [];
  if (includeBlank) opts.push(`<option value="">${blankLabel}</option>`);
  for (const v of options) opts.push(`<option value="${v}">${v}</option>`);
  select.innerHTML = opts.join('');
  select.value = current || '';
  return select;
}

// Renders the five trait fields into `container`. `overrides` is the
// current (possibly empty) override object; `onChange(key, value)` is
// called with `value` of `undefined` to mean "reset to auto" (remove
// the key) or the new value to store. The caller re-renders after every
// change — this function doesn't mutate anything itself.
function renderTraitFieldsInto(container, cocktail, overrides, onChange) {
  container.innerHTML = '';
  const inferred = inferTraits(cocktail);
  const has = (key) => Object.prototype.hasOwnProperty.call(overrides, key);
  const current = (key) => (has(key) ? overrides[key] : inferred[key]);

  // Base spirit
  {
    const row = quizTraitFieldRow('Base spirit', has('base_spirit'), () => onChange('base_spirit', undefined));
    const values = [...Object.values(QUIZ_SPIRIT_LABELS), QUIZ_OTHER_BASE];
    const select = quizBuildSelect(values, current('base_spirit'), false);
    select.addEventListener('change', () => onChange('base_spirit', select.value));
    row.appendChild(select);
    container.appendChild(row);
  }

  // Flavour — several at once
  {
    const row = quizTraitFieldRow('Flavour', has('flavour'), () => onChange('flavour', undefined));
    const currentFlavours = current('flavour') || [];
    const group = quizEl('div', 'quiz-trait-checkboxes');
    for (const f of QUIZ_FLAVOURS) {
      const label = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = currentFlavours.includes(f);
      cb.addEventListener('change', () => {
        const next = new Set(currentFlavours);
        if (cb.checked) next.add(f); else next.delete(f);
        onChange('flavour', Array.from(next));
      });
      label.appendChild(cb);
      label.appendChild(document.createTextNode(' ' + f));
      group.appendChild(label);
    }
    row.appendChild(group);
    container.appendChild(row);
  }

  // Strength
  {
    const row = quizTraitFieldRow('Strength', has('strength'), () => onChange('strength', undefined));
    const select = quizBuildSelect(QUIZ_STRENGTHS, current('strength'), true, 'Balanced (no tag)');
    select.addEventListener('change', () => onChange('strength', select.value || null));
    row.appendChild(select);
    container.appendChild(row);
  }

  // Serve
  {
    const row = quizTraitFieldRow('Serve', has('serve'), () => onChange('serve', undefined));
    const select = quizBuildSelect(QUIZ_SERVES, current('serve'), true, 'No tag');
    select.addEventListener('change', () => onChange('serve', select.value || null));
    row.appendChild(select);
    container.appendChild(row);
  }

  // Effort
  {
    const row = quizTraitFieldRow('Effort', has('effort'), () => onChange('effort', undefined));
    const select = quizBuildSelect(QUIZ_EFFORTS, current('effort'), false);
    select.addEventListener('change', () => onChange('effort', select.value));
    row.appendChild(select);
    container.appendChild(row);
  }
}

function applyOverrideChange(overridesObj, key, value) {
  if (value === undefined) delete overridesObj[key];
  else overridesObj[key] = value;
}

// The quiz result screen's inline correction panel — collapsed by
// default, writes straight to Supabase and patches state.cocktails in
// place (and reflects immediately in the result's own reason line/card).
function renderQuizTraitCorrectionPanel(wrap, cocktail) {
  const details = document.createElement('details');
  details.className = 'quiz-trait-correction';
  const summary = document.createElement('summary');
  summary.textContent = 'Not quite right? Correct these traits';
  details.appendChild(summary);

  const fieldsEl = quizEl('div', 'quiz-trait-fields');
  details.appendChild(fieldsEl);

  const statusEl = quizEl('p', 'quiz-trait-status');
  details.appendChild(statusEl);

  const workingOverrides = { ...(cocktail.traitOverrides || {}) };

  const rerender = () => {
    renderTraitFieldsInto(fieldsEl, cocktail, workingOverrides, async (key, value) => {
      applyOverrideChange(workingOverrides, key, value);
      statusEl.textContent = 'Saving…';
      try {
        await updateCocktailRemote({ ...cocktail, traitOverrides: { ...workingOverrides } });
        cocktail.traitOverrides = { ...workingOverrides };
        statusEl.textContent = 'Saved.';
      } catch (err) {
        console.error('Failed to save trait correction:', err);
        statusEl.textContent = "Couldn't save — check your connection and try again.";
      }
      rerender();
      // The reason line up top reflects the live cocktail object, which
      // we've already patched above — refresh just that line and the
      // card's availability tag rather than the whole screen (keeps the
      // open details panel from collapsing).
      const reasonLine = wrap.querySelector('.quiz-reason-line');
      if (reasonLine) reasonLine.textContent = quizReasonLine({ cocktail, oneAway: false });
    });
  };
  rerender();

  wrap.appendChild(details);
}

/* ---------------------------------------------------------
   Add/Edit form — "Quiz traits" collapsed section. Lives alongside the
   variant-of fields; mirrors the same form-state pattern as the
   ingredient-changes preview (Fix 7): recomputed live from the form's
   current draft, never from a saved cocktail.
--------------------------------------------------------- */
function quizDraftCocktailFromForm() {
  const { ingredients } = collectIngredientsFromForm();
  return {
    ingredients,
    glassType: document.getElementById('field-glass-type').value,
    instructions: document.getElementById('field-instructions').value,
    isMade: false,
  };
}

function renderQuizTraitsFormSection() {
  const fieldsEl = document.getElementById('quiz-traits-fields');
  if (!fieldsEl) return;
  const draft = quizDraftCocktailFromForm();
  renderTraitFieldsInto(fieldsEl, draft, state.quizFormOverrides, (key, value) => {
    applyOverrideChange(state.quizFormOverrides, key, value);
    renderQuizTraitsFormSection();
  });
}

function resetQuizTraitsForm(overrides) {
  state.quizFormOverrides = overrides ? { ...overrides } : {};
  renderQuizTraitsFormSection();
}

function getFormTraitOverrides() {
  return { ...(state.quizFormOverrides || {}) };
}

function wireQuizTraitsForm() {
  state.quizFormOverrides = {};
  const rerender = () => renderQuizTraitsFormSection();
  document.getElementById('ingredient-rows').addEventListener('input', rerender);
  document.getElementById('ingredient-rows').addEventListener('change', rerender);
  document.getElementById('field-glass-type').addEventListener('change', rerender);
  document.getElementById('field-instructions').addEventListener('input', rerender);
  renderQuizTraitsFormSection();
}

/* ---------------------------------------------------------
   Init
--------------------------------------------------------- */
function wireQuiz() {
  state.quiz = freshQuizState();
  state.quizFreshTicked = quizLoadFreshTicked();
  wireQuizTraitsForm();
}
