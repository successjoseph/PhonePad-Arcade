# How each item behaves

One idea runs through everything below: **the state of an item decides what you can do with it.**
There are no fixed rules like "a post holds one guard". There is what the post is doing right now,
and what that makes possible, allowed or pointless.

## Rules every item card follows

- **Look at an item and press B** (it says OPEN). The card shows only what makes sense *right now*.
  A row that cannot apply is not shown, or is shown dim with a one-word reason ("needs level 2", "no chest near").
- **Closing the card saves it.** Closing is A (DONE), B (BACK), walking away or opening another menu.
- **Things that can be saved are saved the moment you close**: name, radius, who may open it, what a chest takes.
- **Things that cannot be saved without a decision go back to how they were.** The one that matters most:
  picking a worker who is already busy somewhere else. Until you press **TRANSFER HERE**, nothing changes
  and the old state returns on close.
- **A conflict only counts if the two jobs actually overlap.** A guard on the day shift at the north post can also be
  given the night shift at this post. Nothing is taken from the first post, so there is nothing to confirm.
- **A worker is never in two places at once.** If two jobs would overlap in time, the card says so and asks;
  if they do not overlap, it just saves.
- **Nothing is ever lost silently.** Transferring tells the old post ("B5 moved to Gate watch") and the bot
  keeps its role, attributes and bed.
- **Names are free text** (phone keyboard), up to 16 characters. The name appears over the item in the world
  and on the cards of the bots that work there. An empty name goes back to the default ("Guard post 2").
- **Who may change an item:** its owner (whoever placed it) and the host. Other players can open the card and
  read it. Bots never change cards.

## The state that matters for workers

Every item that takes a worker keeps a small schedule, not a single name:

| Field | Meaning |
|---|---|
| Worker | which bot (or none) |
| Shift | day, night, or both |
| Status | working, travelling there, resting, waiting for materials, cannot reach |

A bot can hold several shifts at several items as long as they do not overlap. The picker for "Guard" lists
every free bot first, then bots that are busy only at the *other* time, then bots that are busy at the same time
(these show "on North tower · day" and a TRANSFER HERE button).

---

## 🗼 Guard post

**States:** empty, manned (day), manned (night), manned (both), damaged, destroyed, level 1, level 2.

**What the card offers**
- *Empty:* Name, Guard (picker), Shift, Watch radius.
- *Manned:* the same, plus the guard's current status and a small health and hunger readout.
- *Level 2:* an **Archer** row appears (a hunter can stand here). At level 1 the row is dim: "needs level 2".
- *Damaged (under half):* a **Repair** row appears; builders do it on their own if you leave it.

**The intricacies**
- **Picking a guard who is free** saves on close.
- **Picking a guard who is on another post:**
  - If their shifts do not overlap with the shift you set here (day at the other post, night here), it saves. Both posts stay manned.
  - If they overlap, the Guard row shows **"on North tower · day"** and the A button becomes **TRANSFER HERE**.
    Press it and the guard walks over; the other post turns empty and says so. Do not press it and close, and this row goes back to what it was. Name, radius and the other rows still save.
- **Shift "night only" on this post and the guard is already day-shift here:** the post now has two shifts, one guard each if you pick two, or the same guard if they have no other duty. The guard sleeps in the gap.
- **Radius** is how far the guard will go to chase something before returning to the post. A big radius with a weak guard shows a warning dot: "can be pulled away".
- **Raids:** on raid nights, any post with no guard at night is shown red on the map, so you see the gap before dark.
- **A guard whose armour is damaged** leaves its post to craft at a workbench, and the post shows "relieved by" the nearest free guard if there is one. If there is none, it stays empty until the guard is back.
- **Destroyed post:** the assignment is kept as a ghost. Rebuilding it gives the guard back.

## 🛏️ Bed

**States:** unclaimed, claimed by a bot, claimed by a player, occupied (someone asleep in it), damaged.

- *Unclaimed:* bots with no bed claim the nearest unclaimed one at dusk, the oldest bot first.
- *Claimed:* the card shows the owner. **Belongs to** lets you give it to someone else.
  - If the new owner already has a bed, the old one is released (that is the transfer; no confirm needed, there is nothing to lose).
  - If the new owner is a player, they respawn here.
- *Occupied:* the card is read-only apart from the name ("B3 is asleep").
- **Respawn here** is only offered to players, and only one bed per player can have it. Setting it moves the flag from the old bed and says so.
- A bed with no roof over it works but rests slower; the card shows "open to the weather".
- A bot sleeps from dusk to morning, or until its hunger runs out. Hunters sleep through the morning instead (their day starts at noon).

## 📦 Chest

**States:** empty, partly full, full, locked to a group, set to take one kind of thing.

- **Takes** controls what can be put in. Items already inside that no longer match stay there; the card shows them as "kept" until they are taken out.
- **Who can open:** everyone, clan only, you only. Bots in the clan can always use a clan chest for their jobs.
- **Hunters** drop raw meat into the nearest chest that takes raw meat. If none does, they carry it and the card of that hunter says "no chest takes meat". The state tells you what to fix.
- **Cooks** take raw meat out of a chest that takes it and put cooked meat back in the *same* chest. Cooked meat in a chest that only takes raw meat would be stuck, so setting a chest to "raw meat only" while it holds cooked meat flags the cooked meat as "kept".
- **Full:** workers stop delivering to it and look for another chest that takes the same thing. If there is none, the job stops and the worker's status says "chest full".
- **Several chests:** a worker uses the nearest that fits; a chest named "Raw meat" with the right Takes setting is the same as a chest with the default name.
- Chests have unlimited storage for bots' needs (existing rule); the slot count is for what players carry by hand.

## 🍲 Cooking station

**States:** idle (no cook), cooking, waiting for meat, waiting for fuel, damaged.

- **Cook** picks a bot. Same rules as the post: a cook who is already at another station and whose shifts overlap needs TRANSFER HERE.
- **Takes meat from** lists chests that take raw meat within range, nearest first. If you pick a chest that is out of range, the row goes dim: "too far".
- **Makes:** cooked first, or stew first. Stew needs berries, so if there are none the station quietly cooks meat instead and the card says "no berries for stew".
- A cook's perk shows here: "hunger slower". The station's output improves with the cook's WIT (more meat per cook, stew heals more).
- Unstaffed, the station still lets any player cook by hand; it just does nothing by itself.

## 🛠️ Workbench

**States:** free, in use (by a crafter or by a guard repairing armour), waiting for materials.

- **Crafter** is optional. With none, any bot that needs something crafted queues here.
- **Guards repair armour here** is on by default. Guards whose armour is under half walk to the nearest workbench with materials, craft new armour (cost taken from the chest it is set to use), then return to their post.
- **Uses materials from** a chest. If the chest lacks the materials, the card says what is missing ("needs 3 metal") and builders or miners are the ones that fetch it.
- **In use:** a second bot waits its turn, shown as a queue of faces on the card.
- If the only workbench is destroyed, guards keep fighting with damaged armour and the card of each guard shows it.

## 🌱 Planter

**States:** bare, growing (3 stages), ripe, damaged.

- **Grows** picks vegetables or berries when bare. Once planted the row is locked until it is picked: "growing: veg".
- **Farmer** picks a bot; same transfer rule as the others.
- *Ripe:* the card shows a gold "ripe"; the assigned farmer, or the nearest farmer if none is assigned, picks it and replants the same crop.
- Rain speeds growth; the card shows "rain: double speed" while it is raining.
- Hitting it before it is ripe does nothing and does not break it.

## 🔥 Campfire

**States:** lit, low (needs wood), out.

- Light radius shrinks as it runs low, so the card shows radius and burn time left.
- **Fuel** lets you or a builder add wood; it burns about 4 minutes per wood.
- Anyone can cook raw meat on it. Creatures avoid the lit area; at night it is the reason nearby ground is safe.
- It has no worker. The card is short on purpose.

## 🪣 Well

**States:** full, drawing, dry (rare, after heavy use).

- Anyone can drink. The card shows how many can drink at once.
- Cooks use it for stew. If it runs dry, the cook's status says "waiting for water" and the well refills over a minute.

## 🚪 Doors, 🧱 walls, 🌾 fences

**States:** closed, open (door), damaged, broken.

- **Door:** who can pass: everyone, clan only, nobody (locked). Creatures never pass. A locked door still opens for its owner.
- **Walls and fences** have no card; looking at one shows its health and material only. Damaged pieces are fixed by builders on their own.
- A broken piece becomes a **ghost outline** automatically, and builders rebuild it. This is what "fix anything absent" means for the builder role.

## 🟫 Foundations, floors, roofs, 🪜 stairs

- No card of their own; they show health and material.
- **Roofs** matter for beds and planters, which say "open to the weather" or "covered".
- **Stairs** face along your facing when you place them, and connect the two levels they sit between. If one end is removed, the other shows "leads nowhere" and bots will not path through it.

---

## How the bots read all this

A bot decides its next job by asking each item near it a simple question: *"do you need me, right now?"*

- A post answers yes if it is empty in the current shift.
- A chest answers yes if it takes what the bot is carrying and has room.
- A station answers yes if it has a worker slot free or the worker is absent.
- A planter answers yes if it is ripe or bare.
- A bed answers yes at dusk if it is unclaimed.

The player's card settings change those answers. They never directly command a bot, so a bot the player has assigned
still goes to sleep, eats and repairs its armour when its own state says it must. The card is where you set what the world needs; the bots work out the rest.
