# Hero role tags

Drafted from each hero's spells. The computer will learn from games which tag
match-ups win (for example, a team of Debuffers against a team with no
Cleansers); the tags only give it the words to describe teams.

Letters after a tag say which row's spell earns it: **F** front, **M** middle,
**B** back, **P** passive. No letter means it applies everywhere (stats).

**Major** means it's a big part of what the hero does (strong numbers, many casts,
or the hero's main job). **Minor** means a small extra, like healing only itself
or a 50% chance of Slowed. Healing itself counts as Sustain, armoring itself as Tank, and
buffing itself as Grower.

## The tags

**Staying alive**
- **Tank**: lots of Health or Armor (roughly 13+ Health or 3+ Armor), hard to kill, or armors itself.
- **Sustain**: heals itself.
- **Armor giver**: gives Armor to allies.
- **Healer**: restores allies' Health.
- **Reviver**: brings back dead allies or makes minions.
- **Protector**: pulls enemy spells onto itself or shields allies (Taunt, Loyalty, Soul Link, Protective Growth, Defend, Void Shield).
- **Untargetable**: can't be hit by single-target spells for a while, or dodges (Fade, Specter).
- **Retaliator**: hurts enemies that target it (Counter, Retribution, Death Pact, Fire Golem's Burn).

**Damage**
- **Single-target**: big hits on one hero.
- **Finisher**: goes after low-Health heroes and finishes them.
- **Damage over time**: Burn, Poison, Bleed, Acid, Leech and the like.
- **Projectile**: hits the first hero in line.
- **Row / column**: hits a row, a column, or a group of tiles.
- **Whole board**: hits every enemy.
- **Back-row reach**: picks targets anywhere (reverse book, furthest, lowest Health), so hiding in the back doesn't help.
- **Armor breaker**: ignores or lowers Armor. Counters Tanks.

**Effects**
- **Debuffer**: puts negative effects on enemies.
- **Buffer**: gives positive effects to allies.
- **Cleanser**: removes negative effects from allies.
- **Dispeller**: removes (or steals) positive effects from enemies.
- **Effect payoff**: hits harder because of effects already in play.

**Speed and control**
- **Fast**: high Speed (4+) or gives Speed.
- **Slower**: lowers enemy Speed or casts.
- **Spell Power changer**: raises allies' or lowers enemies' Spell Power.
- **Energy drainer**: takes Energy from enemies.
- **Energy giver**: gives Energy to allies or itself.

**Position and timing**
- **Front-liner / Back-liner / Reserve user**: left blank on purpose. Tonight's plan study measures where each hero actually wins, which is better than guessing.
- **Mover**: moves heroes around the board.
- **Planner**: strong only with the right moves (buff in one row, then cash in from another).
- **Grower**: gets stronger as the game goes on, or buffs itself (slow to start, strong later).
- **Corpse remover**: removes dead heroes, which stops Revivers.
- **Utility**: unusual tricks that fit nowhere else (Jester copying spells, Tinkerer's mines, Troll's Pay The Toll).

## The heroes

| Hero | Major | Minor |
|---|---|---|
| Alchemist | Cleanser M, Buffer M (permanent Elixir), Projectile B, Damage over time B | Single-target F, Armor giver M, Spell Power changer M, Row / column B (pierces), Debuffer B |
| Angel | Row / column M, Dispeller M, Healer B | Single-target F, Buffer B |
| Apothecary | Healer M, Cleanser B, Damage over time F | Single-target F, Debuffer F, Buffer M, Spell Power changer M, Energy giver B |
| Arcane Mage | Single-target B (15 damage), Dispeller F, Finisher M | Row / column F (hits adjacent), Back-row reach M |
| Archer | Fast, Projectile B (10 damage), Finisher F | Back-row reach F, Single-target M |
| Assassin | Effect payoff M (Marked), Single-target B | Damage over time F, Debuffer F, Effect payoff B (hits buffed heroes) |
| Axeman | Tank, Projectile M, Planner (Power in back, then cash in) | Row / column F, Grower B (Power) |
| Battle Mage | Tank, Single-target F (9 damage), Armor breaker M, B | Energy giver F (self), Finisher M, Projectile B |
| Behemoth | Tank, Planner | Single-target F, Row / column M, Grower B (Power) |
| Berserker | Tank (death save P), Single-target F, Grower (hits harder when hurt) | Single-target M, Planner |
| Bile Creature | Tank, Damage over time, Grower (Acid grows each round), Whole board B | Debuffer, Row / column M, Armor breaker M |
| Blacksmith | Armor giver M, Armor breaker B | Single-target F, Buffer M, Spell Power changer M, Row / column B |
| Blood Golem | Tank, Protector M (Soul Link), Sustain B (heals 7) | Single-target F, Sustain F, Corpse remover B |
| Blood Mage | Damage over time F (Leech), Healer B | Damage over time M, Debuffer F, M, Single-target M, B, Energy giver P (self) |
| Bounty Hunter | Finisher F, Single-target B | Back-row reach M, Grower P (on kills) |
| Cleric | Dispeller F, Cleanser M, Healer B | Single-target F, Healer M |
| Dark Knight | Tank, Armor breaker, Effect payoff M (Armor) | Single-target F, Projectile B, Damage over time B, Debuffer B |
| Dark Mage | Armor breaker, Single-target F, M, Whole board B | Sustain F |
| Demon | Retaliator M | Single-target F, Sustain F, Armor breaker B, Debuffer B, Spell Power changer B, Back-row reach B |
| Black Dragon | Tank | Single-target F, M, Row / column B, Damage over time B |
| Dragonling | Grower (Dragon Year stacks) | Tank, Sustain, Row / column F, M |
| Drunkard | Energy giver B (back-row allies), Slower F | Single-target F, M, Debuffer F |
| Druid | Healer B | Single-target F, M, Damage over time M, Debuffer M, Buffer B |
| Elder | Effect payoff B (hits every debuffed enemy), Back-row reach B, Energy drainer F, Single-target F | Dispeller M |
| Elementalist | Single-target F, Whole board B | Single-target M, Armor breaker M |
| Enchantress | Fast, Buffer, Healer M | Healer F, Armor giver F, Spell Power changer B |
| Executioner | Tank, Finisher F, Back-row reach F | Finisher M, Damage over time M, Debuffer B (Shackle) |
| Fallen Angel | Row / column M, Retaliator B | Single-target F, Debuffer M, Spell Power changer M |
| Fire Golem | Tank, Retaliator P, Effect payoff F, B (Burns), Buffer M (Heating Up) | Damage over time P, Sustain B |
| Fire Mage | Projectile F, Row / column F (splash), Damage over time F, M, Whole board B | Debuffer F, M, Single-target M |
| Geisha | Fast, Mover F, Slower M (fewer casts), Single-target B | Single-target M, Damage over time B, Debuffer B, Back-row reach B |
| Giant | Tank, Protector M (Taunt) | Row / column F, Armor breaker F, Slower F, Projectile M, Retaliator B (Hard Fall) |
| Green Dragon | Tank, Mover F, Damage over time M, B | Row / column F, B, Single-target M, Debuffer M, B |
| Huntress | Untargetable F (self), Projectile M, Planner | Grower F (+2 Spell Power), Projectile B, Damage over time B |
| Ice Mage | Row / column F, Single-target M, Whole board B | Slower, Debuffer |
| Inn Keeper | Healer M, Cleanser F (whole team) | Sustain F (Herbs), Buffer B (Quest) |
| Iron Golem | Tank, Grower (Armor builds up) | Single-target F, B, Armor breaker M, Debuffer M |
| Jester | Utility F (copies the enemy's last spell), Single-target B (sacrifices an ally for 25 damage) | Single-target M |
| King | Tank, Energy giver M (adjacent allies) | Single-target B |
| Knight | Tank, Retaliator M | Projectile F, Mover F, Slower B, Debuffer B |
| Lancer | Single-target F | Row / column M, Back-row reach B, Damage over time B |
| Lightning Mage | Row / column F (nearest 3), Single-target M, Whole board B (10 damage) | Damage over time M (Static Shock) |
| Monk | Single-target F, Cleanser M, Reviver B | Retaliator M (hits the debuff's caster) |
| Mud Golem | Tank (3 lives P), Armor giver M | Slower F, Debuffer F, Single-target B |
| Nature Golem | Cleanser M, Protector B | Single-target F, Debuffer F (Spores), Healer M |
| Necromancer | Reviver M (Skeleton), Energy drainer B | Corpse remover F, Single-target F, Armor breaker B, Sustain B |
| Nephilim | Single-target F, Healer B | Sustain F, Finisher M, Healer M, Row / column B |
| Ninja | Fast, Back-row reach F, Reserve swap M, Single-target B (strong vs slow heroes) | Energy giver M |
| Nymph | Dispeller M, Healer B | Debuffer F (Spores), Armor breaker M |
| Palace Guard | Tank, Protector F, M (Defend, Taunt) | Projectile M, Dispeller B |
| Paladin | Tank, Armor giver M | Single-target F, Effect payoff B (hits buffed heroes) |
| Poison Mage | Fast, Damage over time, Effect payoff B (Poison stacks) | Debuffer, Back-row reach F |
| Priest | Buffer F, Cleanser M, Healer B (whole team) | Healer F, M, Fast F (gives Speed), Spell Power changer F |
| Prince | Tank, Single-target F | Row / column B |
| Prisoner | Armor breaker, Single-target M | Back-row reach F, Row / column F, Projectile B, Mover B |
| Pyro | Damage over time F (Wildfire), Row / column B | Whole board M, Debuffer F, B, Damage over time B |
| Queen | Fast, Row / column F, M | Debuffer F, B, Spell Power changer F, B, Single-target B |
| Reaper | Back-row reach F, Finisher M (Reap) | Row / column F, B, Sustain P |
| Rider | Projectile F, Row / column M, B | none |
| Rock Golem | Tank, Protector M (Taunt) | Single-target F, B, Projectile M |
| Rogue | Fast, Back-row reach F, Untargetable M (self) | Grower M (+1 Spell Power), Finisher B, Planner |
| Samurai | Buffer M (Speed for all allies), Single-target B, Planner | Single-target F, Fast M |
| Shield Maiden | Tank, Energy drainer M, Protector B (Loyalty) | Single-target F |
| Sorceress | Dispeller F, Single-target F, Projectile B | Buffer M, Spell Power changer M, Energy drainer B |
| Specter | Armor breaker, Untargetable P (dodges) | Projectile F, Mover F, Debuffer M, Spell Power changer M, Back-row reach M, Energy drainer B, Sustain B |
| Stonecased King | Tank, Grower P (Speed), Single-target F, Projectile M (every column) | Armor breaker B |
| Summoner | Reserve user F, Grower F (bigger board), Reviver M (Minion) | Buffer M, Healer B (minions) |
| Tethered Spirit | Energy giver P (self), Protector B (Void Shield) | Untargetable F (Fade on an ally), Healer M, Mover M |
| Thief | Fast, Dispeller M (steals), Single-target B | Single-target F |
| Time Mage | Slower F, Fast M (Haste), Energy drainer B | Buffer M, Single-target F, B |
| Tinkerer | Utility F (mines), Damage over time M (Turret), Armor breaker B (gives an ally Armor-ignoring) | Buffer B |
| Titan | Tank, Mover M, Whole board B | Single-target F, Whole board M |
| Troll | Tank, Single-target F, Armor breaker F, Sustain M (heals 5) | Debuffer F, Utility B (Pay The Toll) |
| Vampire | Effect payoff F, B (Bleed), Damage over time M, Sustain P (heals off Bleed) | Debuffer M |
| Warrior | Single-target F | Row / column M, Armor breaker B, Debuffer B |
| Water Golem | Tank, Healer B | Row / column F, Cleanser M |
| Werewolf | Tank, Damage over time F, B (Bleed) | Single-target F, Debuffer F, B, Sustain F, B, Energy drainer M, Finisher B |
| Witch Doctor | Damage over time B, Debuffer B | Armor breaker F, Debuffer F, Spell Power changer F, Healer M, Energy giver M, Projectile B, Row / column B |
