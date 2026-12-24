# How each item behaves

One idea runs through everything below: **the state of an item decides what you can do with it.**

## Rules every item card follows

- **Face an item and press OPEN** (the side button). Only what you are facing counts, not what is merely close.
  Facing a chest, USE itself says OPEN.
- **Closing the card saves it** (A, B, walking away, or opening another menu).
- **Things that can be saved are saved on close**: name, radius, shift, who may open it.
- **Things that need a decision go back to how they were** unless you confirm. Choosing a worker who is already busy
  at the same time shows TRANSFER; until you press it nothing changes. If the shifts do not overlap (day here, night there) it just saves.
- **Nothing is lost silently.** A transfer tells the old item; the bot keeps role, attributes and bed.
- **Names** are free text up to 16 characters, shown over the item.
- **Who may change an item:** its owner and the host. Bots never change cards.
- **If a bot leaves, dies for good or is banished**, everything assigned to it becomes free.

## Using things (press USE while facing them)

| You face | USE does |
|---|---|
| Chest | opens the chest page |
| Well | drink: thirst refilled |
| Campfire or cooking station | cook one raw meat |
| Planter, growing | water it: grows twice as fast for 90 seconds |
| Planter, ripe | pick it |
| Bed (hand selected) | sleep or wake |

## 🗼 Guard post
- Card: Name, Guard (picker), Shift, Watch radius, Level 2 (archer), Repair when damaged.
- A guard on duty **climbs onto the post** and watches from the top; it comes down to fight or when its shift ends.
- A guard with no post claims an empty one. A guard remembers its post, so a rebuilt post is his again.
- Armour wearing out sends the guard to a workbench if the clan has the materials.

## 🛏️ Bed
- Bots claim the nearest unowned bed (up to 80 tiles) at dusk and sleep **in front of it** (the side its foot faces).
- With no bed, a bot waits out the night by the nearest fire, or by you. It does not wander off to fight or work.
- Hunters sleep through the morning instead; their day starts at noon.

## 📦 Chest
- **Opened by standing next to it and pressing OPEN or USE.** There is no chest tab in the bag.
- **One kind each:** materials, food or tools. An empty chest takes the kind of the first thing put in. Changing the kind needs an empty chest.
- Chest settings (in the chest page): what it holds, who may open it.
- Move many: the amount button cycles 10, 100, all.
- Bots never walk to chests: they draw from and store into every chest on their island from where they stand.
- Old mixed chests were emptied to the host's bag once.

## 🏛️ Storehouse
- A big chest over four blocks (menu: furniture). Placing it outlines the foundations and the chest; builders put it up (24 wood, 12 stone).
- It is a **portal**: it shows everything in all the clan chests on the same island, together. Put in and it goes to a chest that takes that kind (else the storehouse itself); take out and it comes from whichever chests hold it. No type limit.
- Demolishing any block removes all four.

## 🍲 Cooking station and 🔥 campfire
- Anyone can cook raw meat at either with USE.
- A cook assigned to a station cooks the clan's meat there. No fuel and no stew (not built).

## 🛠️ Workbench
- Guards repair or craft armour here when it wears out and the clan has the materials. Switch it off with "Guards repair armour".

## 🌱 Planter and farms
- Planters touching each other, or one empty block apart in a line, form one **farm**. Assigning a farmer to any of them assigns the whole farm.
- Grows about three minutes (twice as fast in rain or when watered). Pick it when ripe; it is replanted at once.
- **Farmers** pick ripe planters, water dry ones, and add a foundation and planter next to the farm when the clan has the materials (up to 8 per farm).

## 🏠 Buildings (menu group "homes", with the guard post)
Placing one outlines the whole building; the builders put it up, paid from the clan stock. They are ordinary pieces afterwards.

- **Farmers' lounge** (4x3): 2 beds and a chest. Must be within 10 blocks of a planter.
- **Miners' lounge** (4x3): 2 beds and a chest. Anywhere.
- **Hut** (5x5): 3 beds, a cooking station, a well and a guard post. Needs water within 3 blocks; it may be built around water (water tiles are left out).
- Beds inside a lounge belong to that role: only farmers sleep in the farmers' lounge. Hut beds are for anyone. A bot takes the nearest bed it may use.

## 🪣 Well
- Drink with USE. Bots go there when thirsty.

## Roles and what bots do

### Rules for every bot (built)
- **The clan's chests are connected.** A bot never walks to a chest. From where it stands it draws from, and stores into, every clan chest on its island. The shared "stock" is only a small working pool: anything over 8 is stored at once into a chest of the right kind (materials, food, tools), and what a job needs is drawn the moment it is needed. The clan page shows both: stock and chests.
- **Each role sees all of its own work on the whole island**, not only what happens to be near the player.
- **Only builders follow the player.** Everyone else lives round a home: its lounge if it has one, else where it was settled.
- **Only guards and hunters look for a fight.** Everyone else fights only what is right next to them.
- **Night:** non-fighters go to a bed (their role's lounge bed first, then any free bed), else huddle at the nearest guard post and lie down. Walls count: a bot has to be on a reachable tile, not just close.
- A bot keeps its role. Spare attribute points are spent by the bot after 10 game days, for good.
- Bots that die come back after 8 seconds beside the nearest player, keeping their gear. Materials are never in a bot's bag, so nothing is lost.

### Builder (built)
- Sees every unbuilt piece and every damaged piece on the whole island, all the time. Takes the 12 nearest pieces as a batch, draws what the batch costs from the chests, builds them all, then draws for the next batch.
- Mends anything below 70% health once nothing is left to build (1 of the piece's main material each).
- Goes out to gather a material only if the chests on the island cannot cover it.
- Is never called back to the player while there is work. With no work it follows the player and gathers nothing.
- Time allowed for a far job grows with its distance, so a long walk is not given up on.

### The rest (built)
- **Day routine:** at midday non-fighters stop, eat and rest at home. In the last stretch before night they go to their bed (awake until dark). At night they sleep.
- **Lumberjack and miner:** work the whole island, and rest once the clan holds 400 wood, 300 stone, 80 metal. One haul in four is doubled.
- **Farmer:** picks one extra per harvest; takes over any farm whose farmer is gone or no longer a farmer.
- **Cook:** at its station makes stew (meat plus two berries) and cooks the raw meat of every connected chest. Sometimes an extra portion.
- **Hunter:** hunts from noon, but not while the clan holds 60 food or more. At night waits beside the nearest guard post.
- **Guard:** cannot see through walls (unless up on a post). A guard on duty runs to help any manned post under attack. Revived bots wake in their own bed.
- **Blueprints turn:** the door faces you when you place a hut or lounge.
- **Names:** with a card open on the Name row, type on the laptop keyboard.
- **Map:** posts nobody holds show a red ring at night.

### What this changes in what they do now
- Chest crowding and shuttling disappear. Gatherers and builders spend their time on the work.
- Anything that reads the pool directly must draw first. Done for building, mending, armour, planting, eating, cooking and the post upgrade.
- Far builder jobs can take a minute of walking. A chest or a storehouse near the site no longer helps them; a bed or lounge near the site does.
- The long searches are more expensive (a builder searches the whole island), so only builders do them.

## Not built
Tiredness, campfire fuel, wells running dry, door locks, stew, workbench queue, red map marker for empty night posts.

## Islands, boulders and boats
- **World:** a new world is 384×256 tiles: a large Home Island plus five more islands (Longwood, Stoneback, Orchard Isle, Wolfpoint, Ember Isle), each with its own feel. Worlds saved before this (no `gen` in the save) keep loading as the old small island.
- **Boulders:** stone now comes from rare large boulders. Each holds 40 stones; a swing takes 1 (hands), 3 (pickaxe) or 5 (iron pickaxe) from it. The count grows back 1 stone every 5 s. When the last stone is taken the boulder vanishes, comes back after 1000 s with 0 stones, and fills up again. An empty boulder gives nothing and does not vanish. Bots mine them too.
- **Trees:** oaks (some turn gold), birches, palms on sand and wind-bent trees on rock. They look different but work the same.
- **Boat:** 30 wood + 8 fiber at a workbench. Hold it and face water to climb in (1.5× speed, water open, land blocked); face land to step ashore. It is saved with you; if it leaves your bag you wash ashore. Bots stay on their island.

## Worlds, players and ways to play
- **Your world is yours.** One island per account; there is no "start a new world". You can join a friend's island by typing the code on their screen, and then you play in their world with your own character.
- **Same room only (for now).** Several phones can join one screen. Playing together over the internet comes later.
- **A new island starts with two clan bots**, no setup screen and no starter house. The lobby shows your stats, then the host presses OK to go in.
- **No fixed goals yet.** The old goal chain was removed; a story with real progression is planned.
- **Controls:** phone or tablet (touch circles), gamepad, or keyboard and mouse (WASD, mouse look, click to use, Q/E or wheel to change what you hold, I bag, B build, M map, C clan, F fly, N music, Esc back). All of them send the same actions to the game.
- **Pages:** `/` landing, `/auth` sign-in, `/start` picks `/tv`, `/pc` or `/play` from the device (a choice made by hand is remembered), `/screen` is the game screen.
