# Spell text audit (2026-12-15)

Every hero's spell (84 heroes, 224 spells) plus the Tower bosses, comparing the
card text with what the spell actually does. Uncertain cases were checked by
running the battle engine. No spell id is missing.

## A. Text fixed (the spell works fine; the card said it wrong or left something out)

| Hero | Spell | What changed in the text |
|---|---|---|
| Alchemist (middle) | Elixir | Now says it targets the ally with the most negative effects |
| Iron Golem | Iron Hand, Body Slam | "does not scale with Spell Power" |
| Ninja | Swiftness | Speed below 1 counts as 1; does not scale with Spell Power |
| Executioner | Execute | "(maximum 25)" |
| Angel | Light Pillar | removes the top positive effect from *each* hero hit |
| Arcane Mage | Arcane Explosion | removes the top *positive* effect (said "topmost effect") |
| Assassin, Outcast Assassin | Assassinate | effect is named "Marked", not "Mark" |
| Alchemist (back) | Bomb Toss | plain words instead of "projectilePlus1" |
| Lightning Mage | Lightning Bolt | says what Static Shock does (2 damage, ignores Armor, to heroes next to the target each round) |
| Giant | Hard Fall | "3 damage" (it was "3 Attack Power", but it doesn't scale and ignores Armor) |
| Tinkerer | Land Mine | explodes at the start of a round if an enemy is on the tile; 7 damage reduced by Armor |
| Nymph | Nature's Wrath | "3 damage (ignores Armor)" |
| Bile Creature | Armor Melt | "each round" (said "each turn") |
| Werewolf etc. | Bite, Maul, Siphon, Drain | the self-heal scales with Spell Power: now "with a Heal Power of N" |
| Several | Helping Hand, Support Minion | heals scale with Spell Power ("Heal Power"), and they skip the caster |
| Several | Enrage, Benevolence, Give a Quest, Heating Up, Summon Minion | "(not the caster)" |
| Thief (hero text) | Pilfer | the stolen effect goes on Thief (said "the ally with the most Health") |
| Reaper (hero text) | — | the spell is "Scythe's Harvest" (said "Reaper's Harvest") |

## B. Decided (2026-12-15)

- Battle: should use Spell Power. Changed: both hits now add Spell Power (3 + SP ignoring Armor, then 5 + SP).
- Poison Breath: should only apply Poison. Changed: no damage, nothing from Spell Power.
- Multishot: hitting the same enemy more than once is fine (text now says so); ignoring Fade is intended (Fade only dodges single-target spells).

## C. Still open: is the text right, or the spell?

Tower bosses:

| Boss | Spell | Problem |
|---|---|---|
| Infernal Demon, Necromancer King | Greater Curse, Doom Curse | Say −2 and −4 Spell Power; only −1 is applied (the bigger number is in a field the engine never reads). |
| Necromancer King | Soul Harvest | "Also heals the caster for 6" only happens if the caster has a debuff. |
| Astral Nephilim | Blood Edict | "+1 Energy if this kills": the caster gets +1 Energy on every cast. The heal is also 8 + Spell Power. |
| The Boss | Overrule | Says 10 + ¼ of the target's Health; the data says 13 + ¼. |
| Prime Wyrm | Dragon Fangs | "+2 per Burn" doesn't count the boss's own Annihilating Burn. |
