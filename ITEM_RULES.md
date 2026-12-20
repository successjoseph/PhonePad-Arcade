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
- Bots store each kind in a chest of that kind and take the full shortfall they need in one trip.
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
- A bot keeps its role; nothing changes it by chance.
- **Guard** stands on its post. **Hunter** hunts from noon to dusk, far from you, and the catch goes to the clan stock and a food chest. **Cook** cooks. **Farmer** farms.
- **Builders** build and gather materials. If the clan has no builder, anyone builds. Lumberjacks and miners still gather.
- Only guards and hunters go looking for a fight; everyone else fights only what is right next to them.
- **Only builders follow the player.** Every other role works round its own home (its lounge if it has one, else where it was settled), and a bot told to stay stays.
- Spare attribute points are spent by the bot after 10 game days, for good.

## Not built
Tiredness, campfire fuel, wells running dry, door locks, stew, workbench queue, red map marker for empty night posts.
