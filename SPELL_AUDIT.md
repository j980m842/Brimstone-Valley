# Spell audit

Every hero spell (84 heroes, 252 spell slots, 224 different spells) was cast in a test
setup and checked against its description, then its animation path was worked out for
the desktop layout and the phone layout.

## How it was checked

- **Effects.** A test script ran the real battle engine (`shared/gameLogic.js` and
  `src/battleEngine.js`) for each spell. The caster stood in the matching row with
  just enough energy, against a mix of enemies and allies (different Health, Armor,
  Speed, Energy, buffs, debuffs and corpses). For each cast it recorded who was hit,
  damage, healing, energy, effects and movement, and compared that with the description.
  Effects that trigger later (Taunt, Fade, Lie In Wait, Loyalty, Protective Growth,
  Defend, Counter, Retribution, Death Pact, Prayer, Enraged, Void Shield, Soul Link,
  Subjugation, Heating Up, Field Upgrade, Give A Quest, Reap, Hard Fall, Shackle and the
  start-of-round effects such as Turret, Minion, Static Shock, Acid, Treachery, Wildfire,
  Leech, Spores and Healing Water) were tested in their own small setups.
- **Animations.** For each cast, the same choice `BattlePhase.jsx` makes (board, row,
  column, multishot, in place or travel) was followed to get the start point, end point
  and facing on desktop (1024 wide) and on a phone (portrait, rows across the screen).
  Sprite sheets were looked at to judge how each picture looks when turned.
- Not checked in a live browser; the fixes were checked with the test script, `npm test`
  and a production build.

## Summary

| | Spells |
|---|---|
| OK | 154 |
| Fixed | 64 (10 behaviour or animation-target fixes, 54 art-only fixes for phones) |
| Open question | 6 (plus a few general questions below) |

Counted once per spell; a spell shared by several heroes (Slash, Cleave, Duel...) counts once.

## Fixes made

1. **Animation hit the empty tile after a move (Spook, Charge, Chain Whip, Helping Hand).**
   These spells move the target before the cast step, but the cast step still named the
   old tile, so the projectile or heal sparkle played on an empty tile while the damage
   or heal number appeared on the hero. `BattlePhase.jsx` now remembers moves made between
   the spell's preCast and cast steps and sends single-target animations to where the
   target ended up. Row sweeps (Fan) are left as they were.
2. **Consume Corpse sparkle on the wrong tile.** The heal sparkle played on the corpse tile
   (which becomes empty) while the heal goes to the caster. It now plays on the caster.
3. **Prayer healed empty tiles and corpses.** "Heal all allies except self" also ran on
   empty tiles and corpses, giving a corpse 1 Health and showing +1 on empty tiles. Now
   only living allies (engine, `src/battleEngine.js`).
4. **Hard Fall hit empty tiles.** Its on-death damage also ran on empty enemy tiles
   (counted as Speed 0), showing damage numbers there. Now only living enemies.
5. **Shackle did not stop spells from moving the hero.** The Shackle effect says it
   prevents being moved by any spells, but only the between-rounds drag check honoured it.
   The engine now leaves a Shackled hero in place for Charge, Fan, Spook, Chain Whip,
   Helping Hand, Smoke Bomb, Gale and Table Tilt (others in the column pack around it).
6. **Missing animation names.** `Demoralizing Blow` and the `Pay The Toll` trigger were not
   in `src/animations/index.js`; they fell back with a console warning. Added.
7. **Pictures turned on their side on phones.** Since the last commit, travelling art turns
   to face its path. On a phone most paths run up and down the screen, so figures,
   creatures and standing objects were drawn lying on their side. These pictures are now
   kept upright (only mirrored when moving left). The list is in
   `src/animations/uprightArt.js`; `Slash.jsx` takes a new `upright` prop. Arrows, bolts,
   spears, slashes, daggers, claws and breath attacks still turn to face their path.

The hero card layout was not touched.

## Art that may look odd turned on phones

Now kept upright (no turning): Affliction, Arcane Explosion, Armor Break, Arrest, Barrel
Smash, Bite, Blood Drain, Blood Lust, Bloody Fangs, Body Slam, Bomb Toss, Brutal Smash,
Consume Burn, Consumed By Flames, Coup, Decree Of Hatred, Demoralizing Blow, Dragon Fangs,
Drain, Duel, Engage, Experimental Toxin, Flank, Flex, Guillotine, Hamstring, Humble,
Humility, Iron Forge, Iron Hand, Justice, Life for a Life, Malign, Maul, Molten Pour,
Pilfer, Poison Explosion, Queen's Wrath, Reclaim Throne, Rock Smash, Searing Light, Siphon,
Slap, Soul Crush, Soul Drain, Spook, Spores, Staff Finisher, Stomp, Superiority, Tidal
Wave, Toads, Trample, Treachery, Usurp, Vicious Bite, Wildfire.

Still turned, worth a look on a real phone:

- **Fire Breath, Dragon Breath, Poison Breath** (column attacks). The dragon head turns to
  point up or down the screen with its breath. Reads as "breathing that way", but a head
  pointing straight up may look strange. Add to the upright list if so.
- **Light Pillar, Dark Pillar, Light and Dark** (column). The art is a sideways beam, so it
  lines up with the column on both layouts. Fine as is.
- **Cone Of Cold, Chain Whip, Release The Inmates, Time Warp** (round shapes). Turning
  hardly shows.
- **Throw Boulder, Throw Rock, Club Smash, Charge** have motion lines drawn on one side, so
  turning them is right.
- In-place and board-wide spells never turn, so they look the same as before.

## Open questions (description and behaviour differ)

Nothing here was changed; each needs a decision on which one is right.

1. **Harakiri (Samurai).** "Deals 14 damage to the caster", but the Samurai's Armor
   reduces it (14 becomes 12 at Armor 2), because the self-damage uses the Armor rule.
2. **Slap (Geisha).** "Decreases their number of spell casts by 1", but every enemy hero in
   the target's row loses a cast. A code comment says this is on purpose.
3. **Lie In Wait (Huntress).** "Grants an ally", but the spell only targets the Huntress.
4. **Enchant Stamina (Enchantress).** Says Regen for 10 rounds; Regen lasts 7.
5. **Rejuvenate (Druid).** Says 10 rounds; the effect lasts 7.
6. **Hex (Specter, Rogue Mage) and Spook (Specter).** Both ignore Armor; neither
   description says so. Most other armor-ignoring spells say it.
7. **Effect tooltips.** Time Warp, Haste and Bulwark Aura say "for 2 rounds" but are
   permanent. Healing Water lasts 7 rounds but its description gives no limit.
8. **Moving onto corpses.** Fan, Helping Hand, Table Tilt (and other moves) can put a hero
   on a corpse tile, which removes the corpse. The engine allows this on purpose
   (`moveRowBack` comment). Corpses matter for Raise Dead, Consume Corpse and Corpse
   Explosion, so it may be worth confirming.

## Spell by spell

### Lancer

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Pierce | OK | OK |
| back | Javelin | OK | OK |

### Warrior

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Cleave | OK | OK |
| back | Armor Break | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Samurai

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Masamune | OK | OK |
| middle | Harakiri | Self-damage is reduced by the Samurai's Armor (14 becomes 12 at Armor 2). Description says "Deals 14 damage". | Open question |
| back | Honor | OK | OK |

### Rider

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Black Arrows | OK | OK |
| middle | Engage | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Flank | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Elementalist

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Boulder | OK | OK |
| middle | Vortex | OK | OK |
| back | Blaze | OK. Extra damage from the Elementalist's back-row Spell Power bonus is expected. | OK |

### Blacksmith

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Hammer | OK | OK |
| middle | Iron Forge | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Molten Pour | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Arcane Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Arcane Explosion | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Arcane Bolt | OK | OK |
| back | Arcane Blast | OK | OK |

### Angel

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Light Pillar | OK | OK |
| back | Prayer | Fixed: Prayer also "healed" empty tiles and corpses (a corpse got 1 Health, and +1 showed on empty tiles). It now heals living allies only. | Fixed |

### Specter

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Spook | Fixed: the target is moved before the hit lands, but the animation went to the tile it had just left. It now lands where the target ends up. Also: ignores Armor, which the description does not say (see questions). Art now kept upright on phones. | Fixed |
| middle | Hex | Ignores Armor; the description does not say so. | Open question |
| back | Soul Drain | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Sorceress

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Searing Light | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Enrage | OK | OK |
| back | Energy Wave | OK | OK |

### Nephilim

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Duality Strike | OK | OK |
| middle | Life for a Life | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Light and Dark | OK | OK |

### Paladin

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Justice | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Armor Up | OK | OK |
| back | Humble | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### King

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Subjugation | OK | OK |
| middle | Benevolence | Changed Jan 1 2027: gives adjacent allies 1 Energy (was 1 extra cast for the nearest ally). Works as described. | OK |
| back | Superiority | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Queen

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Corrupting Tongue | OK | OK |
| middle | Tyranny | OK | OK |
| back | Queen's Wrath | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Reaper

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Scythe's Harvest | OK | OK |
| middle | Reap | OK | OK |
| back | Cleave | OK | OK |

### Prince

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Duel | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Armor Bearer | OK | OK |
| back | Battle Formation | OK | OK |

### Monk

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Deadly Fist | OK | OK |
| middle | Exorcism | OK | OK |
| back | Revive | OK | OK |

### Fire Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Fire Bomb | OK | OK |
| middle | Fire Bolt | OK | OK |
| back | Meteor | OK | OK |

### Jester

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Copy Cat | OK. Copies the last enemy spell and plays that spell's animation. | OK |
| middle | Slash | OK | OK |
| back | OOPS!! | OK | OK |

### Iron Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Iron Hand | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Magnetize | OK | OK |
| back | Body Slam | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Ice Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Cone of Cold | OK. Sweeps between the front and middle rows. | OK |
| middle | Ice Bolt | OK | OK |
| back | Blizzard | OK | OK |

### Battle Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Force Blast | OK | OK |
| middle | Staff Finisher | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Battle | OK | OK |

### Berserker

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Berserk | OK | OK |
| middle | Slash | OK | OK |
| back | Rage | OK | OK |

### Mud Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Mud Sling | OK | OK |
| middle | Mud Armor | OK | OK |
| back | Quicksand | OK | OK |

### Nature Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Entangling Roots | OK | OK |
| middle | Nature's Blessing | OK | OK |
| back | Protective Growth | OK | OK |

### Bile Creature

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Acid | OK | OK |
| middle | Armor Melt | OK | OK |
| back | Acid Pool | OK | OK |

### Necromancer

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Corpse Explosion | OK | OK |
| middle | Raise Dead | OK | OK |
| back | Soul Drain | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Skeleton

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Slash | OK | OK |
| back | Slash | OK | OK |

### Executioner

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Execute | OK | OK |
| middle | Guillotine | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Shackle | Fixed: Shackle did not stop spells from moving the hero (Charge, Spook, Fan, Chain Whip, Gale, Table Tilt, Helping Hand, Smoke Bomb all moved it). Spells now leave a Shackled hero in place. | Fixed |

### Cleric

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Purify | OK | OK |
| middle | Cleanse | OK | OK |
| back | Heal | OK | OK |

### Priest

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Holy Fervor | OK | OK |
| middle | Cleanse | OK | OK |
| back | Mass Heal | OK | OK |

### Enchantress

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Enchant Dexterity | OK | OK |
| middle | Enchant Stamina | Description says Regen lasts 10 rounds; the Regen effect lasts 7. | Open question |
| back | Enchant Strength | OK | OK |

### Geisha

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Fan | OK. Pushing a hero back onto a corpse tile removes the corpse (see questions). | OK |
| middle | Slap | Removes 1 cast from every enemy hero in the target's row, not only the target. The engine does this on purpose (code comment); description says "their". Art now kept upright on phones. | Open question |
| back | Poisoned Hairpin | OK | OK |

### Ninja

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Shuriken | OK | OK |
| middle | Smoke Bomb | OK. Swaps the Ninja with a reserve hero. | OK |
| back | Swiftness | OK | OK |

### Thief

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Stab | OK | OK |
| middle | Pilfer | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Coup | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Summoner

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Summon Ally | OK | OK |
| middle | Summon Minion | OK | OK |
| back | Support Minion | OK. Heals Minion allies only; does nothing when you have none. | OK |

### Tethered Spirit

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Etherium | OK | OK |
| middle | Helping Hand | Fixed: the heal sparkle played on the empty tile the ally had just left. It now plays on the ally. Moving onto a corpse tile removes the corpse (see questions). | Fixed |
| back | Void Shield | OK | OK |

### Nymph

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Spores | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Nature's Wrath | OK | OK |
| back | Fruit Of The Vine | OK | OK |

### Lightning Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Forked Lightning | OK | OK |
| middle | Lightning Bolt | OK | OK |
| back | Zeus' Wrath | OK | OK |

### Archer

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Multishot | OK | OK |
| middle | Arrow | OK | OK |
| back | Dead Eye | OK | OK |

### Alchemist

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Experimental Toxin | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Elixir | OK | OK |
| back | Bomb Toss | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Drunkard

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Barrel Smash | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Wild Punch | OK | OK |
| back | Special Brew | OK | OK |

### Apothecary

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Poison Dagger | OK | OK |
| middle | Vitality Potion | OK | OK |
| back | Brimberry Leaves | OK | OK |

### Poison Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Poison | OK | OK |
| middle | Venom Strike | OK | OK |
| back | Poison Explosion | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Inn Keeper

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Herbs | OK | OK |
| middle | Offer a Room | OK | OK |
| back | Give a Quest | OK | OK |

### Huntress

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Lie In Wait | Description says "Grants an ally"; the spell targets the Huntress herself. | Open question |
| middle | Spear | OK | OK |
| back | Blow Dart | OK | OK |

### Rogue

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Shadow Strike | OK | OK |
| middle | Fade | OK | OK |
| back | Combo | OK | OK |

### Elder

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Malign | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Humility | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Truth | OK | OK |

### Blood Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Leech | OK | OK |
| middle | Cut | OK | OK |
| back | Transfusion | OK | OK |

### Assassin

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Poison Dagger | OK | OK |
| middle | Assassinate | OK | OK |
| back | Priority Target | OK | OK |

### Bounty Hunter

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Arrest | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Sneak Attack | OK | OK |
| back | Track Down | OK | OK |

### Dark Knight

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Dark Slash | OK | OK |
| middle | Soul Crush | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Treachery | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Dark Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Drain | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Dark Bolt | OK | OK |
| back | Gravity | OK | OK |

### Black Dragon

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Dragon Fangs | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Dragon's Claw | OK | OK |
| back | Fire Breath | OK | OK |

### Green Dragon

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Gale | Changed Jan 1 2027: also deals 3 Attack Power to the frontmost enemy in each column (measured before the push). Works as described. | OK |
| middle | Vicious Bite | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Poison Breath | OK | OK |

### Werewolf

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Bite | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Howl | OK. Plays in place on each front-row hero (not a sweep). | OK |
| back | Maul | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Dragonling

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Tail Whip | OK | OK |
| middle | Dragon's Breath | OK | OK |
| back | Claw | OK | OK |

### Knight

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Charge | Fixed: the target is moved before the hit lands, but the animation went to the tile it had just left. It now lands where the target ends up. | Fixed |
| middle | Counter | OK | OK |
| back | Hamstring | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Druid

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Bear Swipe | OK | OK |
| middle | Wolf Claw | OK | OK |
| back | Rejuvenate | Description says 10 rounds; the Rejuvenate effect lasts 7. | Open question |

### Blood Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Blood Drain | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Soul Link | OK | OK |
| back | Consume Corpse | Fixed: the heal sparkle played on the corpse tile (now empty) while the heal went to the caster. It now plays on the caster. | Fixed |

### Vampire

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Bat Swarm | OK. Only enemies with Bleed take damage; the animation covers the whole board. | OK |
| middle | Bloody Fangs | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Blood Lust | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Titan

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Flex | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Table Tilt | OK. Heroes can slide onto corpse tiles, removing the corpse (see questions). | OK |
| back | Avalanche | OK | OK |

### Fire Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Consumed By Flames | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Heating Up | OK | OK |
| back | Consume Burn | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Water Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Tidal Wave | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Cleansing Water | OK | OK |
| back | Healing Water | OK. Lasts 7 rounds; the description does not mention a limit. | OK |

### Rock Golem

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Stomp | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Throw Boulder | OK | OK |
| back | Rock Smash | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Giant

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Trample | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Throw Rock | OK | OK |
| back | Hard Fall | Fixed: on death it also hit empty enemy tiles (damage numbers on empty tiles). It now hits living enemies with Speed 2 or less only. | Fixed |

### Palace Guard

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Defend | OK | OK |
| middle | Throw Rock | OK | OK |
| back | Demoralizing Blow | Fixed: its animation name was missing from the animation list, so it fell back with a console warning. Added. Art also kept upright. | Fixed |

### Behemoth

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Brutal Smash | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Monstrous Claws | OK | OK |
| back | Roar | OK | OK |

### Demon

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Siphon | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Death Pact | OK | OK |
| back | Curse | OK | OK |

### Witch Doctor

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Affliction | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Ritual | OK. Plays in place on each middle-row hero (not a sweep). | OK |
| back | Toads | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Axeman

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Chop | OK | OK |
| middle | Axe Throw | OK | OK |
| back | Sharpen Axe | OK | OK |

### Prisoner

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Release Inmates | OK | OK |
| middle | Usurp | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Chain Whip | Fixed: the target is moved before the hit lands, but the animation went to the tile it had just left. It now lands where the target ends up. | Fixed |

### Fallen Angel

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Dark Pillar | OK | OK |
| back | Retribution | OK | OK |

### Stonecased King

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Vengeful Slash | OK | OK |
| middle | Decree Of Hatred | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| back | Reclaim Throne | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Shield Maiden

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Skirmish | OK | OK |
| middle | Shield Bash | OK | OK |
| back | Loyalty | OK | OK |

### Pyro

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Wildfire | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Conflagration | OK | OK |
| back | Flame Thrower | OK | OK |

### Time Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Time Warp | OK. Effect tooltip says "for 2 rounds" but Time Warp is permanent (see questions). | OK |
| middle | Haste | OK. Effect tooltip says "for 2 rounds" but Haste is permanent (see questions). | OK |
| back | Energy Blast | OK | OK |

### Tinkerer

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Land Mine | OK. Mine goes on the first empty tile of the opposing column; nothing happens if that column is full. | OK |
| middle | Build Turret | OK | OK |
| back | Field Upgrade | OK | OK |

### Troll

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Club Smash | OK | OK |
| middle | Troll Regeneration | OK | OK |
| back | Pay The Toll | Fixed: the trigger animation name was missing from the animation list (console warning). Added. | Fixed |

### Halbrecht

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Justice | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Armor Up | OK | OK |
| back | Battle Formation | OK | OK |

### Varric

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Duel | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
| middle | Cleave | OK | OK |
| back | Black Arrows | OK | OK |

### Rogue Mage

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Arcane Bolt | OK | OK |
| middle | Hex | Ignores Armor; the description does not say so. | Open question |
| back | Energy Wave | OK | OK |

### Outcast Assassin

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Assassinate | OK | OK |
| back | Duel | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |

### Garruk the Red

| Row | Spell | Result | Status |
|---|---|---|---|
| front | Slash | OK | OK |
| middle | Cleave | OK | OK |
| back | Duel | Works as described. Fixed: the art (a figure or object) was turned on its side when it travelled up or down the phone screen; it now stays upright. | Fixed |
