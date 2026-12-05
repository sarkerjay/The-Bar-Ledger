# The Bar Ledger

A personal cocktail database — store recipes, browse by spirit, mark what's on your shelf, and see exactly what you can make right now. Runs as a small static site backed by a free Supabase database, so the same data shows up on your laptop, your phone, anywhere you open it.

## One-time setup

### 1. Create a Supabase project
Go to [supabase.com](https://supabase.com), sign up free, and create a new project (pick any name/region, set a database password and store it somewhere — you won't need it day-to-day, Supabase handles that).

### 2. Create the tables
In your new project, open **SQL Editor** (left sidebar) -> **New query**, paste in the contents of `schema.sql` from this folder, and click **Run**. This creates two tables: `cocktails` and `shelf`.

### If you set this up before cocktail variants (or the drink quiz) existed
`schema.sql`'s `create table if not exists` won't add new columns to a `cocktails` table that already exists — that only happens for a brand new project. If yours predates cocktail variants, run this once by hand in the SQL Editor:
```sql
alter table cocktails add column variant_of text references cocktails(id) on delete set null;
alter table cocktails add column variant_note text default '';
```
And if yours predates the "What should I drink?" quiz:
```sql
alter table cocktails add column trait_overrides jsonb;
```
(`schema.sql` has the full comment on every such migration it's ever needed, in case you're catching up on more than one.)

### 3. Get your project's API keys
In the project, go to **Settings -> API**. You'll need:
- **Project URL**
- **anon / public key** (sometimes called "publishable key" on newer projects)

Open `config.js` in this folder and paste them in:
```js
const SUPABASE_URL = "https://your-project-ref.supabase.co";
const SUPABASE_ANON_KEY = "eyJ...";
```
This key is meant to be public/client-side — it's not a secret, so it's fine to commit `config.js` as-is. See the security note in `schema.sql` for what that does and doesn't protect.

### 4. Put it on GitHub
```
cd bar-ledger
git init
git add .
git commit -m "Initial commit"
```
Create a new empty repository on [github.com](https://github.com/new) (don't initialize it with a README), then:
```
git remote add origin https://github.com/YOUR_USERNAME/bar-ledger.git
git branch -M main
git push -u origin main
```

### 5. Host it — GitHub Pages
In your new GitHub repo: **Settings -> Pages** -> under "Build and deployment", set Source to **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**. GitHub gives you a URL like `https://YOUR_USERNAME.github.io/bar-ledger/` within a minute or two — that's your app, reachable from any device's browser. Every future `git push` to `main` redeploys it automatically.

*(Netlify or Vercel work just as well if you'd rather — drag-and-drop the folder or connect the repo — but GitHub Pages needs no separate account since you're already on GitHub.)*

### 6. Load your recipes
Open the hosted URL, click **Import** (top right), and choose your `bar-ledger-import.json`. Since the tables started empty, the app will also have seeded itself with 8 sample cocktails on first load; Import will replace any of those that share a name with your own (Negroni, Old Fashioned, Whiskey Sour) and add the rest fresh.

## Editing it going forward

The code now lives in a real GitHub repo, which plugs into [Claude Code](https://claude.com/product/claude-code): clone the repo to your machine, run `claude` inside that folder, and describe what you want changed. It can edit the files, and commit/push directly — push to `main` and GitHub Pages redeploys within a minute or two, live on every device. You can also just keep bringing changes here to this chat and copying files across, if that's easier — either works.

## File structure

```
bar-ledger/
├── index.html    # page structure — Browse / My Shelf / Next Bottles / quiz / Add Cocktail tabs
├── style.css     # all styling
├── app.js        # data model, Supabase calls, rendering, all app logic
├── quiz.js       # "What should I drink?" — trait inference, scoring, quiz screens
├── config.js     # YOUR Supabase project URL + anon key go here
├── schema.sql    # run once in Supabase's SQL Editor to create the tables
└── README.md     # this file
```

## How data works now

Cocktails and shelf state live in your Supabase project's Postgres database — shared across every device that opens the hosted URL, updated in real time as you add/edit/delete/toggle. The oz/ml/ratio display toggle is the one thing kept local per-device (in that browser's localStorage), since it's a display preference, not data worth syncing.

**Export still works** the same way as before — it downloads a JSON snapshot of everything currently in the database, good for backups or moving to a different setup later. **Import** now upserts: matching names get replaced in place, new names get added, both written straight to Supabase.

If the app shows a red banner saying it can't reach the database, it's almost always one of: `config.js` still has the placeholder text, the keys were copied with extra whitespace, or you're offline.

## How the app works

**Browse** — every cocktail, filterable by base-ingredient category down the left rail. Categories aren't a fixed list — they're built from whatever category name you type when tagging an ingredient (e.g. "Gin", "Amaro", "Mezcal"), so the rail grows as your collection does. A cocktail appears under every category it has a base ingredient in — a Negroni shows up under Gin, Liqueur, *and* Vermouth.

**My Shelf** — expand "Manage what's on your shelf" to toggle on what you actually have (spirits, liqueurs, vermouths, bitters — genuinely yes/no, no quantities). The grid below shows *only* cocktails where every tracked base ingredient is toggled on.

**Add Cocktail** — a form for new recipes: amount, unit, and whether each ingredient counts toward "My Shelf." Checked ingredients need a category (autocomplete offers ones you've already used).

**Editing & deleting** — every card has Edit and Delete links at the bottom. Edit reopens the form pre-filled; saving updates that cocktail in place.

**Notes** — an optional free-text field per cocktail, shown on the card when present.

**Units** — a toggle switches every card between oz, ml, and ratio. Ratio mode only reduces genuinely measured liquids (oz/ml/cl) to a whole-number ratio (e.g. a Daiquiri becomes "8 White Rum : 3 Lime Juice : 3 Simple Syrup"); dashes, bar spoons, and other non-volume amounts are listed underneath unchanged.

**Glass icons** — Glass is a dropdown of common types (Coupe, Rocks, Highball, Martini/Nick & Nora, Copper Mug, and more), each with a small line-art icon shown next to the glass name on every card. "Other…" lets you name anything not in the list.

**Next Bottles** — the fourth tab. Three sections, each with a short line explaining what it shows:
- *One bottle away* — one row per bottle that would complete a cocktail on its own, showing which cocktails it unlocks; expand a row to see those cocktails as full cards, with the missing ingredient marked. Bottles that would only unlock one cocktail are grouped into a compact two-column list instead of a full row.
- *Best two bottles* — when two bottles together would unlock more cocktails than the single best bottle alone, an expandable row (styled like a one-away row) names the pair; expand it to see what it unlocks, each card tagged with exactly which of the two bottles it still needs.
- *Most used bottles you don't have* — the top 6 bottles you're missing, ranked by how many cocktails call for them ("Show all" reveals the rest), each row listing the cocktails behind it and noting when some are already makeable thanks to a substitute.

Every cocktail name on the page links straight to its own full card. Every bottle name opens an overlay showing what it would unlock on its own, what else it still needs elsewhere, and where a substitute already covers it — alternatives never unlock anything by themselves. Every row has a "Got it" button that ticks the bottle immediately and flips in place to "Added · Undo?"; the rest of the page stays exactly as it was until you leave and come back, so nothing reshuffles mid-browse. My Shelf links here too, from inside "Manage what's on your shelf," whenever something's one bottle away.

**Cocktail variants** — when adding or editing a cocktail, the optional "Variant of" field links it to another cocktail already in your collection (e.g. a mezcal Negroni as a variant of the gin one), with a short "What's different" note for the why. A variant's card and zoom automatically work out *how* the two differ — ingredients added, removed, swapped, or changed in amount — and show that as an "Ingredient changes:" line (or "Same ingredients, different method" if nothing differs), with your own note in italics underneath; the same preview appears live in the form as you fill it in. The original shows a small "N variants" link opening all of them as cards. Variants are full cocktails everywhere else — they show up in Browse, My Shelf, search, and Next Bottles like any other recipe. A variant can't itself have variants (picking one as the "Variant of" for a third cocktail links to *its* original instead, one level only), and a cocktail that already has variants can't become one itself. Deleting an original un-links its variants rather than deleting them — they just become standalone cocktails. Export/import carry the link across backups, matching by name if the ids don't line up (e.g. restoring onto a different Supabase project).

**What should I drink?** — a short quiz that picks one cocktail from your own collection. First, an availability toggle ("Only what I can make", the default, or "Include one bottle away"); then six quick questions — what you're drinking (built from whichever hard-spirit categories, Gin/Vodka/Rum/Brandy/Whiskey/Tequila & Mezcal, you actually have a bottle of right now), flavour, strength, how it's served, how much effort, and new vs. an old favourite — each with a Back button and a "Don't mind" option that counts for nothing. The result shows the drink's full card (with the missing bottle marked if it's a one-bottle-away pick), a short reason line ("Bitter, stirred, gin-based"), "Give me another" (never repeats a drink within the same round), and "Start over". Every trait is guessed automatically from the recipe's own ingredients and glass — never stored — so editing a cocktail later always re-guesses fresh; "Not quite right? Correct these traits" on the result screen (and a matching collapsed "Quiz traits" section on the Add/Edit form, live-previewed as you fill it in) lets you override any of them per-recipe, with a "Reset to auto" link to drop back to the guess.

## The oz ↔ ml conversion

Uses the standard bartender's rounding of 1 oz = 30 ml (not the precise 29.57 ml), since that's what most recipes and jiggers are calibrated to.

## Look and feel

A prohibition-era palette — near-black charcoal, aged parchment cards, brass gold as the one interactive color, with deep emerald and burgundy reserved for "on the shelf" and "missing/delete" respectively. Headings are set in Cinzel, body text in Montserrat, with a faint diamond-lattice texture and a gold rule under the header as the one deliberate ornamental touch.
