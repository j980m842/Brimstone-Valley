# Brimstone Valley: spell questions to check

Every spell was run through the game engine and compared with its description. Most matched. These are the ones where **the description and what the game does disagree**. Nothing below has been changed. For each one, the question is which is right: the description (so the game gets fixed) or the game (so the description gets updated).

A quick answer per item is plenty, e.g. "1: description is right" or "2: game is right, fix the text".

---

## Answers so far (from Isaac) and what changed

| # | Answer | Change |
|---|---|---|
| 1 Harakiri | Always 14, ignoring Armor | Game fixed; text says "(ignores Armor)" |
| 2 Slap | Hits one enemy, who loses 1 cast for its row | Game fixed (only the target loses the cast); text updated |
| 3 Lie In Wait | Targets the caster | Text updated |
| 4 Enchant Stamina | 7 rounds (it was changed from 10) | Text updated |
| 5 Rejuvenate | 7 rounds | Text updated |
| 6 Hex, Spook | Ignore Armor | Text says "(ignores Armor)" |
| 7 Time Warp, Haste | Permanent | Effect text no longer says "for 2 rounds" |
| 7 Bulwark Aura | A test spell that was never finished (Shieldbearer isn't draftable) | No change |
| 8 Healing Water | Not answered yet | — |
| 9 Moving onto a corpse | The hero and the corpse swap places | Game fixed: the corpse goes to the tile the hero left (or, when several heroes slide at once as with Gale or Table Tilt, to the nearest tile they left empty) |

## Spells

**1. Harakiri (Samurai, middle row)**
- Description: "Deals 14 damage to the caster…"
- In game: the Samurai's own Armor reduces it. At Armor 2 it takes 12, not 14.
- Question: should Harakiri always cost exactly 14 Health, or is Armor reducing it fine?

**2. Slap (Geisha)**
- Description: "…deals 6 Attack Power and decreases their number of spell casts by 1 for the row the target is in."
- In game: every enemy hero in the target's row loses a cast, not just the target. A note in the code says this is on purpose.
- Question: is the row-wide cast loss intended? If so, the description could say "every enemy in the target's row loses 1 cast for that row."

**3. Lie In Wait (Huntress)**
- Description: "Grants an ally +2 Spell Power and makes them untargetable by single-target spells for 5 rounds."
- In game: it only ever targets the Huntress herself.
- Question: should it pick an ally, or should the description say "the Huntress"?

**4. Enchant Stamina (Enchantress)**
- Description: "…applies Regen (heals 1 at the beginning of each round for 10 rounds)."
- In game: Regen lasts 7 rounds.
- Question: 10 rounds or 7?

**5. Rejuvenate (Druid)**
- Description: "…applies Rejuvenate which heals 2 at the start of each round for 10 rounds."
- In game: it lasts 7 rounds.
- Question: 10 rounds or 7?

**6. Hex (Specter, Rogue Mage) and Spook (Specter)**
- Descriptions: Hex "dealing 2 Attack Power…", Spook "deals 3 Attack Power…"
- In game: both ignore Armor. Most other spells that ignore Armor say so in their description; these two don't.
- Question: should they ignore Armor? If yes, add "(ignores Armor)" to the text. If no, the game should apply Armor.

## Effects (the tooltip text)

**7. Time Warp, Haste, Bulwark Aura**
- Descriptions: Time Warp "Reduces Speed by 2 for 2 rounds", Haste "Grants +2 Speed for 2 rounds", Bulwark Aura "Grants +1 Armor and +1 Speed for 2 rounds."
- In game: all three are permanent; they never wear off.
- Question: should they last 2 rounds, or are they meant to be permanent (and the text should drop "for 2 rounds")?

**8. Healing Water**
- Description: "At the beginning of each round, heals adjacent allies for 1."
- In game: it lasts 7 rounds and then ends.
- Question: is 7 rounds right? If so, the description could say "for 7 rounds".

## Rules

**9. Moving a hero onto a corpse**
- Spells that move heroes (Fan, Helping Hand, Table Tilt and others) can move a hero onto a tile with a corpse, and the corpse disappears. The code says this is allowed on purpose.
- This matters for spells that use corpses: Raise Dead, Consume Corpse and Corpse Explosion.
- Question: should moving onto a corpse remove it, or should moves skip corpse tiles?

---

## Changes already made (worth knowing about)

These were clear mismatches, so they were fixed to match the descriptions:

- **Shackle** says "Prevents the affected Hero from being moved between Rounds or by any spells." Before, it only stopped dragging between rounds; spells could still move a Shackled hero. Now Charge, Fan, Spook, Chain Whip, Helping Hand, Smoke Bomb, Gale and Table Tilt leave a Shackled hero where it is. **This changes gameplay**, so say if that's not what you want.
- **Prayer** (heal all allies when the Prayer hero is damaged) was also healing corpses (a dead hero got 1 Health) and showing +1 on empty tiles. It now heals living allies only.
- **Hard Fall** (damage to slow enemies when the Giant dies) was showing damage on empty tiles. It now hits living enemies only.
- **Animations:** spells that move their target before hitting it (Spook, Charge, Chain Whip, Helping Hand) now show the hit where the hero ended up, not on the empty tile left behind. Consume Corpse's heal shows on the caster. Two missing animations were added (Demoralizing Blow, Pay The Toll). On phones, pictures of figures and objects stay upright instead of turning sideways.
