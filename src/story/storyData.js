// src/story/storyData.js
// Relic Hunt story data and connected arcs for all kingdoms.

export const STORY_META = {
  relicName: 'Heart of Brimstone',
  premise:
    'Five kingdoms converge on Brimstone Valley, where relics from old wars still burn beneath the ash.'
};

// Story presentation scaffold for audio/VFX/background integration.
// These are data-only tags; consumers can opt in incrementally.
export const STORY_PRESENTATION_PRESETS = {
  backgroundKeys: {
    wardensPass: 'brave_wardens_pass',
    ashbridgeToll: 'brave_ashbridge_toll',
    unbrokenPhalanx: 'brave_unbroken_phalanx',
    warcamp: 'brave_warcamp',
    watchtower: 'brave_watchtower',
    ironRegentChamber: 'brave_iron_regent_chamber',
    dawnfallBridge: 'brave_dawnfall_bridge',
    halbrechtFortressCourtyard: 'brave_halbrecht_fortress_courtyard',
    vaultOfEchoes: 'brave_vault_of_echoes',
    lightningRoad: 'brave_lightning_road',
    throneRoomFracture: 'brave_throne_room_fracture'
  },
  ambientKeys: {
    windAsh: 'amb_brave_wind_ash',
    bridgeFire: 'amb_brave_bridge_fire',
    warcampDrums: 'amb_brave_warcamp_drums',
    towerHum: 'amb_brave_watchtower_hum',
    relicPulse: 'amb_brave_relic_pulse',
    fortressSiege: 'amb_brave_fortress_siege',
    stormPass: 'amb_brave_storm_pass',
    vaultInstability: 'amb_brave_vault_instability',
    throneInstability: 'amb_brave_throne_instability'
  },
  stingerKeys: {
    confrontation: 'stinger_confrontation',
    relicReveal: 'stinger_relic_reveal',
    betrayal: 'stinger_betrayal',
    collapse: 'stinger_collapse',
    gateBreach: 'stinger_gate_breach',
    finalStrike: 'stinger_final_strike'
  },
  vfxTags: {
    fogIllusion: 'vfx_fog_illusion',
    relicLightning: 'vfx_relic_lightning',
    spectralChains: 'vfx_spectral_chains',
    vaultPulse: 'vfx_vault_pulse',
    ashDebris: 'vfx_ash_debris'
  }
};

export const STORY_ARCS = {
  brave: {
    id: 'brave',
    name: 'Brave Kingdom',
    bannerHeroes: ['lancerID', 'warriorID'],
    bannerPositions: [7, 6],
    prologue: [
      'In the shadowed annals of the Contract Age, the five kingdoms stand as monuments to hubris and shattered vows. What began as noble ambitions—border wars waged to secure prosperity and honor—ended in ruinous bankruptcy. The crowns, desperate to maintain their gilded thrones, auctioned off their armies like livestock at market. The professional soldiers, once the backbone of royal might, became commodities traded between mercenary lords who bought their loyalty with promises of coin and glory.',
      'The mercenary lords emerged from the chaos like carrion birds, their banners stitched from the remnants of old oaths. These were not mere bandits or opportunists; they were shrewd operators who understood that power flowed not from crowns, but from contracts. They purchased titles, land deeds, and the fealty of the last disciplined regiments. Trade caravans now traveled under private flags, their wagons guarded by hired blades rather than royal escorts. Every bridge, every forge, every granary became a toll station, priced in blood rather than coin.',
      'The common folk whispered of this new order as the Contract Age—a time when stability came at the point of a sword, and every man\'s worth was measured in the strength of his arm and the sharpness of his blade. The mercenary lords called it progress, a system where talent and ruthlessness were rewarded, not birthright or divine mandate. But beneath the veneer of order lurked a deeper truth: the kingdoms had become hollow shells, their treasuries empty, their armies fragmented, their people hungry.',
      'Brimstone Valley, that accursed stretch of ash-choked earth where ancient wars had scorched the soil and buried secrets beneath layers of volcanic residue, became the unlikely savior of this fractured world. Relics—fragments of power from a forgotten age—lay dormant in its depths, waiting to be unearthed. These were no mere artifacts; they were keys to unimaginable wealth. A single shard could awaken dormant armories, filling forges with ethereal flame and vaults with phantom gold. It could tilt the balance of treaties, erase debts too massive to repay in mere currency, or grant dominion over territories that stretched beyond the horizon.',
      'The relics became the de facto currency of the Contract Age, more valuable than gold, more coveted than land. Kingdoms that once waged war over borders now sent expeditions into the valley\'s treacherous depths. Mercenary companies, their contracts rewritten to include relic rights, became the new explorers. The valley\'s ash plains became battlegrounds where rival bands clashed not for honor, but for the promise of power that could rewrite their fortunes.',
      'The Brave Kingdom, once a bastion of steel and stone, a realm where knights rode under banners of unyielding resolve, now teetered on the brink of oblivion. Its forges had grown cold, its armories empty, its people gaunt from famine. The Crown, desperate and diminished, issued a desperate proclamation: any warband that returned with proof of relic discovery would receive land, rank, and first claim on the valley\'s treasures. It was a gamble born of necessity, a final throw of the dice in a game where the stakes were survival itself.',
      'Among the last disciplined companies still clinging to the old oaths stood the warband led by Warrior and Lancer. Warrior, a grizzled veteran whose armor bore the scars of countless battles, represented the fading ideals of chivalric honor. Lancer, younger but no less resolute, embodied the pragmatic steel that had once made the kingdom formidable. They did not fight merely for pay or glory; they fought for redemption. In their eyes, the relics represented the last chance to restore the kingdom to the people who had built it—the farmers tilling frostbitten fields, the smiths working with dwindling iron, the families praying for an end to the endless cycle of debt and despair.',
      'Their charter was deceptively simple: secure the Heart of Brimstone, the most coveted relic rumored to lie at the valley\'s core. But whispers among the scouts spoke of darker truths. The relics were not singular treasures to be claimed and hoarded. They were pieces of a shattered covenant, fragments of an ancient pact that bound the very fabric of power. Whoever claimed the first shard might ignite not prosperity, but a conflagration that would consume all five kingdoms in a war unlike any before.',
      'As Warrior and Lancer prepared their warband for the journey, they knew the stakes extended beyond mere survival. The mercenary lords watched from their fortified manors, their agents embedded in every court and tavern. Deserted soldiers roamed the borderlands, their loyalties for sale to the highest bidder. And in Brimstone Valley itself, the ash stirred with unnatural life, as if the relics called to those who sought them.',
      'The Contract Age had transformed warriors into merchants and honor into a commodity. But deep in the valley\'s heart, where the Heart of Brimstone pulsed with forbidden power, the old ways might yet find resurrection. Warrior and Lancer marched not just for a relic, but for the soul of a kingdom that refused to die quietly. Their journey would test not only their steel, but the very foundations of the world they sought to save.'
    ],
    intro: [
      'Steel once solved every crisis for the Brave Kingdom. Now the forges are cold and the vaults thin.',
      'The Crown sends a mercenary band under Lancer and Warrior to retrieve a relic rumored to awaken dormant armories.',
      'But whispers say the relics are not singular. Whoever claims the first may ignite a war for the rest.'
    ],
    outro: [
      'The convoy survives the Lightning Road bloodied but intact, buying Queen Aralyn the time she needs to march on the capital with Halbrecht at her side.',
      'Warrior wins his place back in the line, not forgiveness. Lancer lets him march because the kingdom still needs his blade more than his absolution.',
      'The Heart of Brimstone is no longer just a relic prize. It is the spark that turns the Brave Kingdom\'s civil war into a reckoning.',
      'Rowan and Varric harden the capital into a fortress while stormlight crawls over its walls and the sky above Brimstone Valley stops behaving like weather.'
    ],
    map: {
      start: 'caravan_clash',
      nodes: [
        {
          id: 'caravan_clash',
          type: 'battle',
          title: 'Chapter I: The Caravan Clash',
          description: 'Mercenary Lord Varric seizes a relic caravan and dares the Crown to take it back.',
          chapter: 1,
          presentation: {
            backgroundKey: 'brave_wardens_pass',
            ambientKey: 'amb_brave_wind_ash',
            stingers: { intro: 'stinger_confrontation', victory: 'stinger_betrayal' },
            vfxTags: ['vfx_ash_debris', 'vfx_fog_illusion'],
            musicIntensity: 'medium'
          },
          preBattle: [
            'The summons came from a palace war room already split between royal banners and hired steel. Queen Aralyn demanded a show of force. Prince Rowan argued Varric should be bargained into service before he became too expensive to buy. The Stonecased King watched in silence, leaving other people to decide what the kingdom still was.',
            'The relic caravan meant for the capital lies broken across the canyon road, its crates split and its escorts disarmed. Lord Varric, once a captain of the Brave Kingdom, has claimed the shipment as payment for what he calls unpaid debts.',
            'Queen Aralyn demands the relics returned immediately. Prince Rowan argues Varric should be negotiated with, not crushed. Lancer sees duty. Warrior sees leverage. Their orders are simple; their loyalties are not.',
            'As dust whips through the ravine, Varric\'s shield line tightens around the remaining crates. Outcast blades and rogue casters hold the flanks while scouts watch the ridges for reinforcements. The first true fracture in the kingdom now has a battlefield.'
          ],
          dialogue: [
            { speaker: 'Queen Aralyn', side: 'right', text: 'Bring me the relics and proof that the crown still commands obedience. I will not let Varric turn one stolen caravan into policy.' },
            { speaker: 'Prince Rowan', side: 'right', text: 'Bring me Varric alive if you can. Men like him are not defeated by sermons. They are recruited, priced, and pointed at worse enemies.' },
            { speaker: 'Warrior', side: 'right', text: 'You hear it, Lancer. Even in the palace no one agrees what victory means.' },
            { speaker: 'Lancer', side: 'left', text: 'Then we recover the caravan first and leave the court to choke on the argument afterward.' },
            { speaker: 'Lancer', side: 'left', text: 'The queen ordered this caravan home, not sold to the highest bidder. We take the relics back and end this now.' },
            { speaker: 'Warrior', side: 'right', text: 'Or we listen first. Varric commands veterans, not rabble. If the court keeps bleeding men and coin, we may need him later.' },
            { speaker: 'Lancer', side: 'left', text: 'You can bargain after he releases Crown property. Until then, this is theft in armor.' },
            { speaker: 'Warrior', side: 'right', text: 'Then let\'s settle it cleanly. Steel first. Politics after.' }
          ],
          battleDialogue: [
            {
              speaker: 'Varric',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'You came fast. Good. Tell your queen these crates are collateral. The Crown owes more than coin can repay.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'Debts are argued in courts, not carved from convoy guards. Stand down and we walk away with the relics.'
            },
            {
              speaker: 'Varric',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'Courts? The old courts are bankrupt and afraid. Out here, ownership is measured by who can hold the line.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'Then hold it, Varric. We\'ll test your claim blade to blade.'
            }
          ],
          enemyTeam: 'brave_caravan_clash',
          next: ['chapter1_complete']
        },
        {
          id: 'chapter1_complete',
          type: 'choice',
          title: 'Chapter I Complete: Ashes of Honor',
          description: 'Varric withdraws with a warning, and before the caravan can cool in the capital, the queen dispatches you toward Halbrecht\'s besieged fortress.',
          choices: [
            { id: 'to_wardens_pass', label: "Ride for Halbrecht's Fortress", next: 'warden_pass' }
          ]
        },
        {
          id: 'warden_pass',
          type: 'battle',
          title: 'Chapter II: Siege of the Iron Wolves',
          description: 'Halbrecht\'s fortress is under siege, and saving it may buy the crown its last honorable ally.',
          guestHero: {
            heroId: 'halbrechtID',
            title: 'Lord Halbrecht Rides With You',
            prompt: 'Halbrecht is taking the field to save his fortress. Choose which starting hero he will replace for this battle.',
            description: 'Halbrecht joins the defense with disciplined shieldwork and command magic. He takes over the selected hero\'s starting slot for this battle only.',
            excludedOutgoingHeroIds: ['lancerID', 'warriorID']
          },
          presentation: {
            backgroundKey: 'brave_halbrecht_fortress_courtyard',
            ambientKey: 'amb_brave_fortress_siege',
            stingers: { intro: 'stinger_confrontation', victory: 'stinger_gate_breach' },
            vfxTags: ['vfx_ash_debris'],
            musicIntensity: 'mediumHigh'
          },
          preBattle: [
            'The victory at the caravan buys the crown no peace. Before the recovered relic crates can even be inventoried, Queen Aralyn sends Lancer and Warrior east with a harsher assignment: secure an alliance with Lord Halbrecht, the last mercenary commander whose code still resembles the old kingdom\'s honor.',
            'Halbrecht\'s fortress rises from the ash plains like a broken tooth of stone, but when the warband arrives, it is already under assault. The Iron Wolves have breached the outer yard, their ladders hooked to the walls and their raiders hammering at the inner gate. Smoke crawls over the battlements. Halbrecht\'s defenders are disciplined, but they are being ground down by sheer brutality.',
            'Garruk the Red leads the siege with the confidence of a man who thinks the outcome has already been purchased. He fights for Varric\'s growing coalition, and his message is simple: join the mercenary future, or be trampled beneath it. If Halbrecht falls today, Varric gains more than a fortress. He gains legitimacy, veterans, and another symbol that the crown cannot protect its own.',
            'Lancer sees a chance to prove the Brave Kingdom still deserves loyalty. Warrior sees a negotiation conducted at sword point, the only language men like Halbrecht still trust. Whatever their motives, both know the same truth: if they do not break the siege, the kingdom loses one of its last chances to survive what comes next.'
          ],
          dialogue: [
            { speaker: 'Lancer', side: 'left', text: 'The queen sent us for an alliance, not a funeral pyre. If Halbrecht falls here, the crown loses the last commander who still remembers duty.' },
            { speaker: 'Warrior', side: 'right', text: 'Halbrecht remembers leverage, not duty. Saving his walls buys us a hearing. Failing buys Varric another lord and another army.' },
            { speaker: 'Lancer', side: 'left', text: 'Then we hold the gate and make our case with steel. Let Halbrecht see that the kingdom still produces soldiers worth trusting.' },
            { speaker: 'Warrior', side: 'right', text: 'Trust is expensive. Today we pay for it in bodies. Garruk and the Iron Wolves won\'t break just because we ask politely.' },
            { speaker: 'Lancer', side: 'left', text: 'Good. I\'m finished with polite. Varric has been buying loyalty one siege at a time. We stop that here.' },
            { speaker: 'Warrior', side: 'right', text: 'Then stop talking and take the flank. If Halbrecht survives, he\'ll remember who came when his banners were burning.' }
          ],
          battleDialogue: [
            {
              speaker: 'Garruk the Red',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'You\'re late, crown dogs. Halbrecht\'s walls are already sold. Varric offered him a future. I\'m here to collect the signature in blood.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'The Brave Kingdom does not yield its allies to raiders. Call off your wolves and leave the fortress standing.'
            },
            {
              speaker: 'Garruk the Red',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'Allies? Halbrecht is a relic in a stone box. Varric is building something real. Men follow him because he pays them to win.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'Winning one siege doesn\'t make a future, Garruk. It just proves you know how to burn what someone else built.'
            },
            {
              speaker: 'Halbrecht',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'If you\'ve come to save my fortress, prove it in the yard. If you\'ve come to watch it fall, get out of my sight.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'Then watch closely, Lord Halbrecht. We did not ride here to bargain over ruins. We came to keep them standing.'
            },
            {
              speaker: 'Garruk the Red',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'Enough speeches. Iron Wolves, break them at the gate. Let Varric hear Halbrecht scream from the plains.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Garruk the Red', image: '/images/heroes/Axeman Cropped.webp' }
              ],
              text: 'Come take it yourself, Garruk. We\'ll show your wolves what disciplined steel does to hired fury.'
            }
          ],
          enemyTeam: 'brave_iron_wolves_siege',
          next: ['ashbridge']
        },
        {
          id: 'ashbridge',
          type: 'battle',
          title: 'Chapter III: The Blood Golem\'s Advance',
          description: 'Halbrecht chooses the crown, and Varric answers with a blood golem and a second siege meant to break that oath before dawn.',
          guestHero: {
            heroId: 'halbrechtID',
            title: 'Halbrecht Holds The Breach',
            prompt: 'Halbrecht is committing his own blade to the wall. Choose which starting hero he will replace while he fights beside Lancer.',
            description: 'Halbrecht enters as a temporary guest hero for the defense of the fortress, taking the chosen hero\'s active slot for this encounter.',
            excludedOutgoingHeroIds: ['lancerID', 'warriorID']
          },
          presentation: {
            backgroundKey: 'brave_halbrecht_fortress_courtyard',
            ambientKey: 'amb_brave_fortress_siege',
            stingers: { intro: 'stinger_betrayal', victory: 'stinger_betrayal' },
            vfxTags: ['vfx_ash_debris', 'vfx_vault_pulse'],
            musicIntensity: 'high'
          },
          preBattle: [
            'Halbrecht\'s fortress still smolders from the Iron Wolves\' assault when the arguments begin. In the great hall, Lancer speaks for unity, for a kingdom rebuilt through discipline and reform. Warrior speaks for adaptation, for accepting that relics and contracts now shape power more surely than decrees. Halbrecht listens to both men and finds truth in both, which only deepens the unease in the room.',
            'By midnight, the fortress feels less like a sanctuary than a held breath. Halbrecht\'s lieutenants watch the visitors. Lancer watches Warrior. Warrior watches the dark plains beyond the ramparts, where Varric\'s influence seems to move like weather. When dawn finally breaks, Halbrecht gives his answer: he will support the Brave Kingdom, but only if Prince Rowan comes in person and swears an oath of reform.',
            'There is no time to carry those terms home. Scouts crash into the courtyard with ash on their cloaks and blood on their boots. Varric is already marching. This time he does not come with raiders testing the walls. He comes with Outcast assassins, rogue mages hurling relic-fire, and a towering blood golem stitched together by forbidden bindings. The message is blunt enough to hear through the alarm bells: Halbrecht belongs to Varric, or the fortress dies around him.',
            'Lancer takes the breach as proof that the kingdom still has allies worth saving. Warrior reads something darker in it. The attack is too immediate, too perfectly timed, as if Varric knew the moment Halbrecht made his choice. When the blood golem lumbers toward the gate and the first ladders hit the stone, both men understand that the battle ahead will test more than the walls. It will test which future Warrior is truly willing to fight for.'
          ],
          dialogue: [
            { speaker: 'Halbrecht', side: 'right', text: 'You both speak of futures. But neither of you speaks of cost.' },
            { speaker: 'Lancer', side: 'left', text: 'The cost is worth paying if it restores the kingdom.' },
            { speaker: 'Warrior', side: 'right', text: 'The cost is inevitable. Better to choose who collects it.' },
            { speaker: 'Halbrecht', side: 'right', text: 'And what of the people? The farmers who starve while nobles hoard grain? The soldiers abandoned after the meltdown? The mercenaries who fight because they have no home?' },
            { speaker: 'Lancer', side: 'left', text: 'We rebuild. Together.' },
            { speaker: 'Warrior', side: 'right', text: 'Or we adapt. Together.' },
            { speaker: 'Halbrecht', side: 'right', text: 'I will give you my answer at dawn.' },
            { speaker: 'Lancer', side: 'left', text: 'You spoke well tonight. Too well. It sounded like you\'d already chosen the mercenary lords.' },
            { speaker: 'Warrior', side: 'right', text: 'Maybe I\'m tired of serving a kingdom that won\'t save itself. The queen is drowning, Lancer. She\'ll drag all of us down with her.' },
            { speaker: 'Lancer', side: 'left', text: 'If you betray the kingdom, say it plainly.' },
            { speaker: 'Warrior', side: 'right', text: 'I\'m not betraying anything. I\'m surviving.' },
            { speaker: 'Halbrecht', side: 'right', text: 'I have made my choice. I will support the Brave Kingdom, but only if Prince Rowan comes here and swears an oath of reform.' },
            { speaker: 'Warrior', side: 'right', text: 'The prince will never agree to that.' },
            { speaker: 'Lancer', side: 'left', text: 'Then I will carry your terms myself.' }
          ],
          battleDialogue: [
            {
              speaker: 'Varric',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'Halbrecht had his chance. Now he gets my answer in flesh and iron. Stand aside and the fortress burns quickly. Stand against me and the golem feeds until dawn.'
            },
            {
              speaker: 'Halbrecht',
              side: 'left',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'You had your no, Varric. Here is mine again. Come for these walls if you like. My answer will still be waiting under your dead.'
            },
            {
              speaker: 'Lancer',
              side: 'right',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'You will not buy this fortress with fear. If you want Halbrecht, you come through us first.'
            },
            {
              speaker: 'Varric',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'Us? Careful, Lancer. You still think the lines are clean. They aren\'t. Ask Warrior which banner he hears when the walls start shaking.'
            },
            {
              speaker: 'Warrior',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'Leave my name out of your mouth, Varric. If you want this breach, you earn it the hard way.'
            },
            {
              speaker: 'Varric',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'Good. I was hoping you\'d choose in public. Blood Golem, open the gate.'
            },
            {
              speaker: 'Lancer',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Blood Golem', image: '/images/heroes/Blood Golem.webp' }
              ],
              text: 'Then hold the line. If the golem reaches the inner gate, the choice is made for all of us.'
            }
          ],
          enemyTeam: 'brave_blood_golem_advance',
          next: ['phalanx']
        },
        {
          id: 'phalanx',
          type: 'battle',
          title: 'Chapter IV: Ambush at Dawnfall Bridge',
          description: 'Queen Aralyn rides to Halbrecht to swear the oath herself, and Rowan sends Warrior to stop her before the alliance becomes unbreakable.',
          preBattleRosterEvent: {
            mode: 'choose_incoming',
            outgoingHeroId: 'warriorID',
            title: 'Warrior Leaves The Expedition',
            subtitle: 'Before the column reaches Dawnfall Bridge, Warrior breaks from the party and answers Rowan\'s call instead of the crown\'s.',
            helper: 'Choose a mercenary replacement for the next battle. The new recruit takes Warrior\'s place immediately and inherits every relic currently attached to him.',
            choiceCount: 3
          },
          presentation: {
            backgroundKey: 'brave_dawnfall_bridge',
            ambientKey: 'amb_brave_wind_ash',
            stingers: { intro: 'stinger_betrayal', victory: 'stinger_betrayal' },
            vfxTags: ['vfx_fog_illusion', 'vfx_ash_debris'],
            musicIntensity: 'high'
          },
          preBattle: [
            'Halbrecht\'s demand lands in the council chamber like a verdict. Queen Aralyn accepts the oath of reform immediately. Rowan laughs, calls Halbrecht a relic of a dead age, and refuses in front of the court. Warrior does not openly join the prince, but he no longer hides how close he has drifted to Rowan\'s orbit. By the time the meeting breaks, everyone in the room understands that the kingdom has split along lines no speech will mend.',
            'Queen Aralyn moves fast. Fearing Rowan\'s influence inside the capital, she decides to ride for Halbrecht\'s fortress herself and swear the oath in person before the prince can poison the alliance. Lancer escorts her with a thin protective column of guards and shield maidens, hoping speed will matter more than numbers. But the road to Dawnfall Bridge is narrow, exposed, and perfect for treachery.',
            'Rowan cannot allow the queen to reach Halbrecht. He dispatches a covert strike force of rogue mercenaries, compromised palace guards, and a dark mage whose illusions turn fog into a weapon. Warrior is ordered to lead the operation. He accepts before he knows Lancer is riding with the queen. By the time the truth reveals itself through the mist, the bridge is already a kill box and both men are trapped inside the consequences of every choice they refused to name.',
            'As the caravan rolls onto the stone span, false silhouettes bloom in the fog and the ravine below disappears behind conjured shadow. Lancer feels the trap tighten instantly. Then Warrior steps out of the haze, steel in hand, no longer a rumor or a suspicion but the point of Rowan\'s spear. What follows will decide more than whether the queen escapes. It will decide whether anything remains of the bond that once held the Brave Kingdom together.'
          ],
          dialogue: [
            { speaker: 'Queen Aralyn', side: 'right', text: 'You met with Varric behind my back, refused Halbrecht\'s terms, and still speak as if the crown owes you patience.' },
            { speaker: 'Prince Rowan', side: 'right', text: 'I spoke with the one man in this kingdom who understands the world as it is. Halbrecht wants a ceremony. Varric offers a future that can survive the month.' },
            { speaker: 'Lancer', side: 'left', text: 'Varric attacked Halbrecht and marched a blood golem against his walls. That is not reform. It is a purchase order written in bodies.' },
            { speaker: 'Warrior', side: 'right', text: 'The prince is wrong about Varric. He is not wrong about this court. The kingdom is dying faster than honor can feed it.' },
            { speaker: 'Queen Aralyn', side: 'right', text: 'Then I will ride to Halbrecht myself and swear the oath you refuse. Let the fortress judge which of us still serves the realm.' },
            { speaker: 'Queen Aralyn', side: 'right', text: 'If Rowan refuses reform, then I will swear the oath myself. Halbrecht must see that the crown can still bind itself to duty.' },
            { speaker: 'Lancer', side: 'left', text: 'Then we move quickly and quietly. Dawnfall Bridge is exposed ground. If Rowan guesses your route, he\'ll try to break this convoy before we clear the ravine.' },
            { speaker: 'Queen Aralyn', side: 'right', text: 'He is still my son. I keep telling myself there is a line he will not cross.' },
            { speaker: 'Lancer', side: 'left', text: 'Then let us pray the line is farther out than it looks from here.' },
            { speaker: 'Warrior', side: 'right', text: 'You always did mistake hesitation for mercy, Lancer. Rowan calls this survival. Varric calls it leverage. Either way, the bridge belongs to the future now.' },
            { speaker: 'Lancer', side: 'left', text: 'You took his order. That means this was never about reform or survival. It was about choosing who gets to call betrayal necessary.' },
            { speaker: 'Warrior', side: 'right', text: 'Stand aside and I can still end this cleanly.' },
            { speaker: 'Lancer', side: 'left', text: 'No. If you want the queen, you come through me and every oath you taught me to believe in.' }
          ],
          battleDialogue: [
            {
              speaker: 'Warrior',
              side: 'right',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'Lancer... stand aside. I didn\'t come here to butcher a convoy. I came to stop a mistake before it becomes a kingdom-wide war.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'You chose Rowan\'s knife hand and you still talk about mistakes? Look around. This bridge is your answer.'
            },
            {
              speaker: 'Rogue Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' },
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'The fog is set, commander. One word and the bridge will kill them for us. We can leave their bodies arguing with shadows.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' },
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'Shield wall around the queen. Ignore the phantoms. Cut down anything that bleeds.'
            },
            {
              speaker: 'Warrior',
              side: 'right',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' },
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'I told you to stand aside. Don\'t make me prove this road has already chosen its side.'
            },
            {
              speaker: 'Queen Aralyn',
              side: 'left',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'My son sends assassins and illusions against his own crown. If there is mercy left on this bridge, it isn\'t coming from Rowan.'
            },
            {
              speaker: 'Rogue Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' },
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'Then let the queen die in mist, commander. One spell and this bridge belongs to ghosts.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Queen Aralyn', image: '/images/heroes/Queen Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' },
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' }
              ],
              text: 'Then come through me. I won\'t give you the queen, and I won\'t give you what\'s left of us without a fight.'
            }
          ],
          enemyTeam: 'brave_dawnfall_bridge',
          reward: 'relic',
          next: ['vault_of_echoes']
        },
        {
          id: 'vault_of_echoes',
          type: 'battle',
          title: 'Chapter V: The Vault of Echoes',
          description: 'Halbrecht leads you beneath Dawnfall to seize the oath records before Rowan\'s agents can burn the kingdom\'s last proof.',
          guestHero: {
            heroId: 'halbrechtID',
            title: 'Halbrecht Descends Into The Vault',
            prompt: 'Halbrecht insists on entering the vault himself. Choose which starting hero he will relieve while he fights beside your party.',
            description: 'Beneath Dawnfall Bridge, Halbrecht joins the strike team to recover the vault records and break Rowan\'s claim before it hardens into law.',
            excludedOutgoingHeroIds: ['lancerID']
          },
          presentation: {
            backgroundKey: 'brave_vault_of_echoes',
            ambientKey: 'amb_brave_vault_instability',
            stingers: { intro: 'stinger_relic_reveal', victory: 'stinger_collapse' },
            vfxTags: ['vfx_vault_pulse', 'vfx_spectral_chains', 'vfx_ash_debris'],
            musicIntensity: 'high'
          },
          preBattle: [
            'The queen reaches Halbrecht before Rowan can turn Dawnfall into a victory speech. In the fortress hall she kneels, swears the Oath of Reform, and binds the crown to terms every watching banner can measure. The gesture costs the court its last illusion of unity, but it gives the loyalists something stronger than illusion: a pact spoken aloud and witnessed in steel.',
            'Rowan answers the oath by moving on the Vault of Echoes beneath Dawnfall\'s oldest pylons. If he burns the tablets and ledgers sealed there, he can call the queen a fugitive and his own coup a lawful succession before the nobles have time to choose between them. In the capital, Warrior hears the order and, for the first time, understands that Rowan is not trying to save the kingdom from rot. He is trying to own the memory of what the kingdom was.',
            'Dawnfall Bridge does not merely span a ravine. Beneath its oldest pylons lies the Vault of Echoes, a sealed archive from before the Contract Age where the Brave Kingdom stored oath tablets, campaign ledgers, and relic-imprinted testimony from its greatest wars. Halbrecht knows the place because he once swore his own commission there. If Rowan seizes it first, he can burn every record tying the crown\'s army to the old code and replace duty with whatever contract keeps him in power.',
            'The queen rides on toward safety while Lancer, Halbrecht, and a handpicked detachment break away under torchlight. The bridge ambush bought Rowan time, and he uses every heartbeat. Palace defectors descend into the vault ahead of them with a rogue mage guiding them through wards built to answer only to royal blood and old command sigils. Those wards have started to fracture under relic pressure, bleeding memories into the stone. Voices answer footsteps. Shapes move where no soldiers stand.',
            'Halbrecht treats the hauntings with contempt. He cares less about ghosts than the political murder underway in the dark. If the oath records survive, Rowan can still be named for what he is: not heir, not reformer, but a prince willing to erase the kingdom\'s own memory to make treason look lawful. Lancer sees another danger in the vault. The relic surge in the masonry feels too familiar, too close to the pulse that shook the fortress walls. Something deeper than Rowan\'s coup is stirring beneath the archive.',
            'By the time the strike team reaches the gate chamber, the enemy has already begun the purge. Braziers burn beside cracked tablets. A palace guard captain hacks seals from bronze doors while spectral echoes pull themselves out of old battle vows and stagger into the corridor like unfinished regrets. The vault is no longer a library. It is a battlefield made of history, and if Halbrecht is right, losing it may damn the Brave Kingdom before the civil war is even decided.'
          ],
          dialogue: [
            { speaker: 'Queen Aralyn', side: 'right', text: 'Take back the records, Lord Halbrecht. If my son wants to bury the kingdom, he will have to bury me with it.' },
            { speaker: 'Halbrecht', side: 'right', text: 'No. He will bury himself. We just have to deny him the shovel.' },
            { speaker: 'Lancer', side: 'left', text: 'Then point me at the dark and keep the fortress standing until I come back with its memory.' },
            { speaker: 'Halbrecht', side: 'right', text: 'Rowan wants the records dead because dead records cannot contradict a living lie. We take this vault back, or tomorrow he rewrites the kingdom in his own hand.' },
            { speaker: 'Lancer', side: 'left', text: 'Then we hold the archive and every oath inside it. If the prince wants legitimacy, let him try stealing it from witnesses who still bleed.' },
            { speaker: 'Halbrecht', side: 'right', text: 'Good. Leave speeches for court. Down here, history survives because someone is willing to kill for it.' },
            { speaker: 'Lancer', side: 'left', text: 'I didn\'t come to murder history. I came to keep Rowan from burying it.' },
            { speaker: 'Halbrecht', side: 'right', text: 'Same work. Different prayer.' },
            { speaker: 'Lancer', side: 'left', text: 'Then let\'s answer him before the last honest record in this kingdom burns.' }
          ],
          battleDialogue: [
            {
              speaker: 'Rogue Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'You came too late. The old oaths are already smoke, and the vault has chosen better ghosts than soldiers to keep what remains.'
            },
            {
              speaker: 'Halbrecht',
              side: 'left',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                  { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'If you wanted these records gone, you should have buried them under better men. Palace thieves and conjured dead won\'t be enough.'
            },
            {
              speaker: 'Palace Guard Captain',
              side: 'right',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Palace Guard', image: '/images/heroes/Palace Guard Cropped.webp' },
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'The prince orders a clean succession. The queen fled. The king is stone. The future needs new records, not rotting vows from dead campaigns.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Palace Guard', image: '/images/heroes/Palace Guard Cropped.webp' },
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'A future built on forgeries is only cowardice with a seal on it. Put down the torch and answer for who sent you.'
            },
            {
              speaker: 'Rogue Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'Ask the vault. It remembers every oath the crown broke. Those memories hunger, and I have taught them your names.'
            },
            {
              speaker: 'Halbrecht',
              side: 'left',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                  { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'Then teach them one more thing. Brave soldiers do not kneel to counterfeit princes, and my oath is not finished yet.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Halbrecht', image: '/images/heroes/Halbrecht Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Palace Guard', image: '/images/heroes/Palace Guard Cropped.webp' },
                { name: 'Rogue Mage', image: '/images/heroes/Dark Mage Cropped.webp' }
              ],
              text: 'Forward. Save the tablets, break the line, and leave Rowan nothing he can hide behind.'
            }
          ],
          enemyTeam: 'brave_vault_of_echoes',
          reward: 'relic',
          postRelicRosterEvent: {
            mode: 'choose_outgoing',
            incomingHeroId: 'warriorID',
            title: 'Warrior Returns',
            subtitle: 'The vault purge breaks Warrior\'s faith in Rowan. He returns without excuses, asking only for one place in the line to start paying for the bridge.',
            helper: 'Choose which current teammate Warrior will replace. Lancer cannot be removed in this scene. Warrior inherits the departing hero\'s relics and board slot, but the story treats his return as a hard truce, not a reconciliation.',
            excludedOutgoingHeroIds: ['lancerID']
          },
          next: ['fork_of_oaths']
        },
        {
          id: 'fork_of_oaths',
          type: 'choice',
          title: 'Fork of Oaths',
          description: 'With the vault records saved and Warrior returned under Halbrecht\'s terms, two routes open toward the Heart of Brimstone.',
          choices: [
            { id: 'warcamp', label: 'Break Varric\'s warcamp', next: 'warcamp' },
            { id: 'watchtower', label: 'Question the watchtower mage', next: 'watchtower' }
          ]
        },
        {
          id: 'warcamp',
          type: 'battle',
          title: 'Warcamp',
          description: 'Varric\'s forward warcamp blocks the banner road to the Heart and tests Warrior\'s uneasy return.',
          presentation: {
            backgroundKey: 'brave_warcamp',
            ambientKey: 'amb_brave_warcamp_drums',
            stingers: { intro: 'stinger_confrontation', victory: 'stinger_relic_reveal' },
            vfxTags: ['vfx_fog_illusion', 'vfx_ash_debris'],
            musicIntensity: 'mediumHigh'
          },
          preBattle: [
            'Warrior rejoins the column at dusk with Rowan\'s seal surrendered and no expectation of pardon. Lancer gives him only the truth: march where Halbrecht points, hold the line, and do not ask to be trusted yet. Halbrecht answers the tension with work. The vault records describe two surviving approaches to the Heart, and Varric\'s forward warcamp blocks the banner road.',
            'The warcamp sprawls across a scarred plateau like a predatory beast, its tents clustered around cooking fires that burn with unnatural brightness. War drums echo through the valley, keeping time not for marches but for wagers. Mercenary companies from across the kingdoms have gathered here, their banners a patchwork of stolen colors and forged crests. This is no mere encampment; it\'s a marketplace of violence, where contracts are signed in firelight and reputations are bought with blood.',
            'The camp\'s leader is a battle mage, a sorcerer who abandoned the royal academies when the Crown could no longer afford his experiments. His magic twists the air around the camp, creating illusions that make the tents seem to shift and the shadows whisper secrets. Scouts report that he commands a diverse force—deserters, opportunists, and true believers in the Contract Age—all united by the promise of relic wealth.',
            'Warrior and Lancer approach cautiously, their warband\'s presence causing ripples through the camp. Mercenaries pause their games of chance, sizing up the newcomers with professional eyes. This is not a toll gate or a desperate garrison; this is a test of whether their ideals can survive in the Contract Age\'s heart. The camp represents the system at its most raw—violence commodified, loyalty auctioned, and power flowing to those ruthless enough to seize it.',
            'As they enter the camp\'s perimeter, the battle mage emerges from his command tent, his robes adorned with relic fragments that glow with stolen power. The mercenaries form a loose circle, not a formation but a crowd of predators sensing weakness. This confrontation will determine not just passage, but whether Warrior and Lancer\'s quest remains a noble endeavor or becomes just another mercenary contract.'
          ],
          dialogue: [
            { speaker: 'Lancer', side: 'right', text: 'You are here because Halbrecht needs another blade, not because the bridge is forgotten.' },
            { speaker: 'Warrior', side: 'left', text: 'Good. Keep the forgiveness. I asked for a post, not a blessing.' },
            { speaker: 'Lancer', side: 'right', text: 'Every camp has a ledger. Every ledger has a debt. This place reeks of desperation and broken promises.' },
            { speaker: 'Warrior', side: 'left', text: 'These men sold their swords to the highest bidder. Now they guard the path we need. The Contract Age has made warriors into merchants.' },
            { speaker: 'Lancer', side: 'right', text: 'And merchants into warriors. Look at them—gambling away their pay, drinking away their regrets. The merc lords promised wealth, but delivered ruin.' },
            { speaker: 'Warrior', side: 'left', text: 'We could offer them a better contract. The Crown still has some gold left—enough to buy their passage.' },
            { speaker: 'Lancer', side: 'right', text: 'Pay them? That validates their system. We\'re not here to bargain; we\'re here to take what\'s ours by right.' },
            { speaker: 'Warrior', side: 'left', text: 'But fighting them all would be suicide. There must be a hundred blades here, all hungry for relic wealth.' },
            { speaker: 'Lancer', side: 'right', text: 'Then we make our stand. Let this camp remember that some things still can\'t be purchased.' },
            { speaker: 'Warrior', side: 'left', text: 'The battle mage leading them... his magic could tear us apart before we close. But we\'ve faced worse odds.' },
            { speaker: 'Lancer', side: 'right', text: 'And won. Forward—we show them what real strength looks like, not bought but earned.' }
          ],
          battleDialogue: [
            {
              speaker: 'Battle Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'You walk through my camp or you pay. That is the only law here. The drums beat for gold, not glory. What do you offer?'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'We offer nothing. This camp squats on kingdom land, blocking kingdom roads. The Contract Age doesn\'t give you ownership.'
            },
            {
              speaker: 'Battle Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'Ownership? I bought this ground with blood and broken promises. The academies cast me out when the Crown couldn\'t pay. Now I take what I\'m owed.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'We are not here to bargain. The relics call to those worthy of them, not those who steal passage. Stand aside or be moved.'
            },
            {
              speaker: 'Battle Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'Moved? I\'ve studied the ancient arts, twisted them to my will. My illusions will make you question reality itself. You think you can challenge me?'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'We don\'t challenge—we conquer. Your magic bought the same way as your camp. The Contract Age ends here.'
            },
            {
              speaker: 'Battle Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'Good. Bargains bore me. Let the camp witness your end. My mercenaries hunger for a real fight, not another negotiation.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Battle Mage', image: '/images/heroes/Battle Mage Cropped.webp' }
              ],
              text: 'Then feed them. But know this—when we\'re done, this camp will remember that some debts can\'t be paid in gold.'
            }
          ],
          enemyTeam: 'brave_warcamp',
          reward: 'relic',
          next: ['iron_regent']
        },
        {
          id: 'watchtower',
          type: 'battle',
          title: 'Watchtower',
          description: 'A scorched tower guards the warded ascent to the Heart and offers one last chance to understand the relics.',
          presentation: {
            backgroundKey: 'brave_watchtower',
            ambientKey: 'amb_brave_watchtower_hum',
            stingers: { intro: 'stinger_relic_reveal', victory: 'stinger_relic_reveal' },
            vfxTags: ['vfx_fog_illusion', 'vfx_vault_pulse'],
            musicIntensity: 'medium'
          },
          preBattle: [
            'Warrior rejoins the expedition under guard and under orders. Halbrecht sends the party to the old watchtower because the vault tablets speak of a warded ascent the prince does not yet control. If the mage inside still remembers the kingdom at all, he may know how to reach the Heart before Rowan or Varric can seize it.',
            'The watchtower leans into the perpetual wind of Brimstone Valley like a wounded sentinel, its stone blackened by siege fires from wars long past. The structure was built in a more prosperous age, when the kingdom could afford to maintain outposts along the valley\'s treacherous approaches. Now it serves as a hermit\'s refuge and a relic guardian, its upper chambers housing an arcane mage who defected from the royal academies during the bankruptcy.',
            'Inside the tower, a shard of relic power glows with a stubborn, otherworldly light, pulsing like a heartbeat in the darkness. The arcane mage has bound himself to this fragment, using its energy to maintain protective wards that make the tower impervious to casual intrusion. Scouts report that he lives as a recluse, his mind warped by years of studying forbidden relic lore, convinced that he alone understands the true nature of the valley\'s treasures.',
            'Warrior and Lancer approach with reverence, recognizing the tower as one of the kingdom\'s last intact fortifications. But the arcane mage sees them as thieves, not saviors. His magic creates illusions that make the path to the tower shift and change, testing the warband\'s resolve. This is not a battle for territory, but for knowledge—the mage possesses ancient texts that could illuminate the relics\' true purpose.',
            'As they draw near, the tower\'s wards flare with defensive energy, and the arcane mage appears at a high window, his eyes glowing with relic-enhanced sight. The confrontation represents a clash of ideologies: the mage\'s solitary pursuit of knowledge versus the warband\'s mission to restore the kingdom. The relic shard within could be the key to understanding why five kingdoms now converge on the same ash-choked valley.'
          ],
          dialogue: [
            { speaker: 'Lancer', side: 'right', text: 'Halbrecht vouched for your usefulness, Warrior. He did not ask me to vouch for your honor.' },
            { speaker: 'Warrior', side: 'left', text: 'Useful is enough for now. Let the tower judge the rest in lightning instead of speeches.' },
            { speaker: 'Warrior', side: 'left', text: 'Relics should not be guarded by hermits in ruined towers. That is the point of them—they belong to those who can use them for the greater good.' },
            { speaker: 'Lancer', side: 'right', text: 'The point now is survival. We give the shard a better home, where it can awaken armories and feed the hungry, not fuel one man\'s obsession.' },
            { speaker: 'Warrior', side: 'left', text: 'This tower was kingdom-built, kingdom-funded. The arcane mage swore the same oaths as the scholars who trained him. He\'s a deserter, not a guardian.' },
            { speaker: 'Lancer', side: 'right', text: 'Deserter or devotee, he stands in our way. The valley calls, and we\'ve come too far to turn back. The shard could be the key to everything.' },
            { speaker: 'Warrior', side: 'left', text: 'His magic could unravel us before we reach the door. But we\'ve faced sorcerers before—illusions break when met with steel.' },
            { speaker: 'Lancer', side: 'right', text: 'And resolve. The Contract Age has corrupted many, but some still pursue knowledge for its own sake. Perhaps we can reason with him.' },
            { speaker: 'Warrior', side: 'left', text: 'Reason with a man who lives in isolation, bound to a glowing rock? He\'s beyond reason. But we\'ll try words before blades.' },
            { speaker: 'Lancer', side: 'right', text: 'And if words fail, we take what we came for. The kingdom needs that shard more than this tower needs a mad guardian.' },
            { speaker: 'Warrior', side: 'left', text: 'Agreed. Forward—we claim what\'s ours, for the people who still believe in the kingdom\'s future.' }
          ],
          battleDialogue: [
            {
              speaker: 'Arcane Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Turn back. This shard is bound by contract and by blood. I claimed it when the academies abandoned me. It speaks to me of ancient powers.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Contracts do not bind the crown\'s oath. You were trained in the royal academies, sworn to serve the realm. This tower was built with kingdom stone and kingdom gold.'
            },
            {
              speaker: 'Arcane Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'The academies cast me out when the Crown couldn\'t pay my stipend. I found true knowledge here, in isolation. The shard shows me visions of the covenant—the ancient pact that binds all magic.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Visions? Or madness? The relics belong to the kingdom that needs them, not the hermit who hoards them. We will carry it where it can restore what\'s been lost.'
            },
            {
              speaker: 'Arcane Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Lost? You understand nothing. The Heart of Brimstone is one piece of five. Each kingdom pursues its shard, but only I see the pattern. The covenant was broken long ago.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Then share your knowledge. The kingdom needs saviors, not secrets. Help us understand, and we\'ll ensure the shard serves the greater good.'
            },
            {
              speaker: 'Arcane Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Greater good? I\'ve seen what men do with power. The mercenary lords would shatter the covenant further. No—you will leave the shard here, where it belongs.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Arcane Mage', image: '/images/heroes/Arcane Mage Cropped.webp' }
              ],
              text: 'Then we will take it by force. Your illusions and wards won\'t stop us. The kingdom claims what\'s rightfully ours—for the people who still believe in a future beyond contracts.'
            }
          ],
          enemyTeam: 'brave_watchtower',
          reward: 'relic',
          next: ['iron_regent']
        },
        {
          id: 'iron_regent',
          type: 'boss',
          title: 'The Iron Regent',
          description: 'A Warrior in stolen relic-plate guards the Heart of Brimstone.',
          presentation: {
            backgroundKey: 'brave_iron_regent_chamber',
            ambientKey: 'amb_brave_relic_pulse',
            stingers: { intro: 'stinger_relic_reveal', victory: 'stinger_final_strike' },
            vfxTags: ['vfx_relic_lightning', 'vfx_vault_pulse', 'vfx_ash_debris'],
            musicIntensity: 'high'
          },
          preBattle: [
            'Either route ends at the same buried truth. Captured ledgers from the warcamp and warnings pried from the watchtower both point beneath the valley to a regent chamber sealed when the old kingdom first learned what the Heart could do. Whatever Rowan and Varric hoped to weaponize, it was already awake.',
            'The Heart of Brimstone pulses at the valley\'s core like a second sun, its power so immense that it warps the air around it and makes the ground tremble with each beat. Guarding this ultimate relic is the Iron Regent, a Warrior who has fused his body with relic-plate armor, becoming more machine than man. Once a loyal champion of the Crown, he was corrupted by the Heart\'s power, convinced that he alone is worthy to wield its might.',
            'The regent\'s armor drinks the light, absorbing energy from the surrounding ash and converting it into devastating power. His movements are unnaturally precise, his strikes enhanced by relic circuitry that predicts and counters attacks. Scouts who have glimpsed him speak of a being who has transcended humanity, becoming the perfect guardian for the valley\'s greatest treasure.',
            'Warrior and Lancer approach the chamber with a mixture of awe and determination. The Heart represents the culmination of their journey—the key to restoring the kingdom and breaking the mercenary lords\' grip. But the Iron Regent stands as the ultimate test, a fallen hero who embodies what they might become if they claim the relic\'s power. This is not just a battle for possession, but a confrontation with the corrupting influence of absolute power.',
            'As they enter the chamber, the Heart\'s pulse synchronizes with the regent\'s armored form, creating a symphony of power that shakes the very foundations of the valley. The Iron Regent speaks with a voice distorted by relic enhancements, his words a chilling reminder that the Contract Age has claimed even the noblest souls. Victory here will not just secure the relic—it will determine whether Warrior and Lancer remain heroes or become tyrants.'
          ],
          dialogue: [
            { speaker: 'Lancer', side: 'right', text: 'This is where every shortcut was leading us: one throne, one relic, and one more excuse to call power a kind of order.' },
            { speaker: 'Warrior', side: 'left', text: 'Then we finish it here, before Rowan finds a way to kneel to this thing and call it statecraft.' },
            { speaker: 'Warrior', side: 'left', text: 'If we take the Heart, the mercenary lords lose their leverage. The kingdom can rebuild its armories, feed its people, restore what\'s been stolen.' },
            { speaker: 'Lancer', side: 'right', text: 'And if we fail, the kingdom becomes a contract forever. The lords will own the land, the laws, and the future. We cannot turn back now.' },
            { speaker: 'Warrior', side: 'left', text: 'Then we do not fail. The Heart belongs to the people who built this kingdom, not the machine that guards it.' },
            { speaker: 'Lancer', side: 'right', text: 'Look at him—he was a Warrior once, like you. The relic corrupted him, turned him into this... thing. We must not let it do the same to us.' },
            { speaker: 'Warrior', side: 'left', text: 'We won\'t. Our oaths are stronger than any relic\'s pull. Forward—we end this and begin the restoration.' }
          ],
          battleDialogue: [
            {
              speaker: 'Iron Regent',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'You still speak of crowns and kingdoms. The era of crowns is over. I have transcended such weaknesses. The Heart showed me the truth—power is the only constant.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'The era ends when we let it. You were a Warrior once, sworn to protect the realm. The relic corrupted you, but it doesn\'t have to corrupt us. Step aside.'
            },
            {
              speaker: 'Iron Regent',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Corruption? This is evolution. The Heart enhanced me, made me perfect. I see the patterns now—the five kingdoms, the shattered covenant. You are blind, clinging to outdated ideals.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'We came for the Heart. It belongs to the kingdom that needs it, not the machine that hoards it. Step aside or be broken. The people deserve a future beyond your metal cage.'
            },
            {
              speaker: 'Iron Regent',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Broken? I am beyond breaking. The relic-plate makes me immortal, invincible. You will join the ranks of those who challenged me—ashes in the valley wind.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Immortal? You\'re a prisoner in your own armor, a slave to the power you serve. We fight for freedom—for the kingdom and the people you\'ve forgotten.'
            },
            {
              speaker: 'Iron Regent',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Forgotten? I remember everything. The Crown\'s betrayal, the army\'s sale, the people\'s suffering. The Heart will bring order through strength, not weakness.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Order through tyranny? No. We\'ll take the Heart and use it to restore what was lost. For honor, for the kingdom, and for the future you\'ve denied.'
            },
            {
              speaker: 'Iron Regent',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'Then come and test the metal of your oaths. The Heart will judge you worthy or unworthy. I am its instrument—and you will break against me.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'King', image: '/images/heroes/King Cropped.webp' }
              ],
              text: 'We don\'t break. We endure. For the Brave Kingdom and the people who still fight for it.'
            }
          ],
          enemyTeam: 'brave_iron_regent',
          reward: 'relic',
          next: ['lightning_road']
        },
        {
          id: 'lightning_road',
          type: 'battle',
          title: 'Chapter VI: The Prince\'s Gambit',
          description: 'Rowan and Varric strike Halbrecht\'s supply line on the Lightning Road, hoping to starve the queen\'s march before it reaches the capital.',
          presentation: {
            backgroundKey: 'brave_lightning_road',
            ambientKey: 'amb_brave_storm_pass',
            stingers: { intro: 'stinger_confrontation', victory: 'stinger_collapse' },
            vfxTags: ['vfx_relic_lightning', 'vfx_ash_debris'],
            musicIntensity: 'high'
          },
          preBattle: [
            'The fall of the Iron Regent does not bring the Brave Kingdom peace. If anything, the shock of the Heart of Brimstone ripples outward and makes every political fracture more violent. Rowan survives the loss of the relic chamber by turning the disaster into a speech, blaming the queen for every tremor, every spectral echo, every frightened rumor spilling through the capital. Varric answers with steel. Between them, they decide the loyalists must be weakened before Halbrecht can march in force.',
            'Queen Aralyn responds by moving quickly. The Heart is secured, but an army still marches on food, medicine, replacement armor, and relic-stabilizing crystals. Halbrecht sends those supplies ahead through a mountain pass known as the Lightning Road, a winding shelf of stone where storms cling to the cliffs even in clear seasons. The route is dangerous, but it is faster than the valley floor, and speed now matters more than comfort.',
            'Lancer rides with the convoy, determined to keep the campaign alive. Warrior rides with him now, but the reunion is not a restoration. It is a truce made of necessity, shame, and unfinished loyalty. He has chosen the queen\'s side over Rowan\'s, yet every guard captain in the column remembers the bridge, and every silence between him and Lancer still carries the weight of drawn steel. Halbrecht trusts results more than apologies, so he gives both men the same order: keep the supplies moving.',
            'Rowan and Varric choose the pass for exactly that reason. If the convoy burns here, the queen\'s march stalls before it can threaten the capital. When the storm breaks overhead, the attack comes with it. Mercenaries pour down the rock faces. A hired lightning mage turns thunder into artillery. Werewolves slam into the outriders while outcast saboteurs cut at the wagons. This is not a raid for plunder. It is a deliberate attempt to starve a kingdom-sized oath before it reaches the city walls.'
          ],
          dialogue: [
            { speaker: 'Halbrecht', side: 'right', text: 'This convoy matters more than a dozen speeches. Lose it, and Rowan buys himself a month we cannot afford.' },
            { speaker: 'Lancer', side: 'left', text: 'Then he won\'t get it. We hold the wagons, keep the crystals intact, and carve a road through anything he sends.' },
            { speaker: 'Warrior', side: 'left', text: 'He\'ll send more than mercenaries. Rowan only strikes when he thinks he can break trust as well as bone. Expect a spectacle.' },
            { speaker: 'Halbrecht', side: 'right', text: 'Good. Let him waste his theatrics on mountain wind. You two hold the line. I\'ll see to the rear wagons.' },
            { speaker: 'Lancer', side: 'left', text: 'You heard him. No heroics. No wandering. We defend the convoy together or we lose it together.' },
            { speaker: 'Warrior', side: 'left', text: 'Fair enough. If Rowan wants this road, he can pay for every yard of it.' }
          ],
          battleDialogue: [
            {
              speaker: 'Varric',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Lightning Mage', image: '/images/heroes/Lightning Mage Cropped.webp' }
              ],
              text: 'You should have stayed in the valley and counted relics. Instead you dragged a starving kingdom onto my road with wagons too slow to save.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Lightning Mage', image: '/images/heroes/Lightning Mage Cropped.webp' }
              ],
              text: 'This road belongs to the Brave Kingdom, not the carrion flock circling its grave. Turn your men around before the cliffs bury them.'
            },
            {
              speaker: 'Lightning Mage',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Lightning Mage', image: '/images/heroes/Lightning Mage Cropped.webp' },
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'No one is turning around. Rowan paid for thunder, and I intend to spend every bolt on those wagons.'
            },
            {
              speaker: 'Warrior',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Lightning Mage', image: '/images/heroes/Lightning Mage Cropped.webp' },
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' }
              ],
              text: 'Then spend them on me first. I\'m done watching Rowan call slaughter strategy and Varric call plunder a future.'
            },
            {
              speaker: 'Varric',
              side: 'right',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Werewolf', image: '/images/heroes/Werewolf Cropped.webp' }
              ],
              text: 'There he is. The old conscience finally crawls back when the weather turns bad. Too late, Warrior. Men survive by choosing sooner than you did.'
            },
            {
              speaker: 'Lancer',
              side: 'left',
              leftPortraits: [
                { name: 'Warrior', image: '/images/heroes/Warrior Cropped.webp' },
                { name: 'Lancer', image: '/images/heroes/Lancer Cropped.webp' }
              ],
              rightPortraits: [
                { name: 'Varric', image: '/images/heroes/Varric Cropped.webp' },
                { name: 'Werewolf', image: '/images/heroes/Werewolf Cropped.webp' }
              ],
              text: 'Maybe. But he chose. And today that is enough. Wagons tight, shields up. Break this attack before the mountain breaks with it.'
            }
          ],
          enemyTeam: 'brave_lightning_road',
          reward: 'relic',
          next: []
        }
      ]
    }
  },
  magic: {
    id: 'magic',
    name: 'Magic Kingdom',
    bannerHeroes: ['arcaneMageID', 'elementalistID'],
    intro: [
      'The Magic Kingdom feels its archives unravel. Spells slip from the page like smoke.',
      'The Council believes the Heart of Brimstone anchors the weave of all magic.',
      'They seek it not to rule, but to keep reality from fraying.'
    ],
    outro: [
      'The relic resonates with a pattern the Council cannot yet decode.',
      'Their divinations show other shards moving under five banners.'
    ],
    map: { start: null, nodes: [] }
  },
  faith: {
    id: 'faith',
    name: 'Faith Kingdom',
    bannerHeroes: ['angelID', 'paladinID'],
    intro: [
      'The Faith Kingdom is starved of harvest and hope. Pilgrims outnumber provisions.',
      'The clergy believes the Heart can bless the land, but the relic answers to no vow.'
    ],
    outro: [
      'The relic does not speak of mercy, only of a covenant broken long ago.'
    ],
    map: { start: null, nodes: [] }
  },
  monster: {
    id: 'monster',
    name: 'Monster Kingdom',
    bannerHeroes: ['bileCreatureID', 'ironGolemID'],
    intro: [
      'The Monster Kingdom does not bargain. It consumes.',
      'Famine in the deep warrens drives the brood toward Brimstone Valley and its relics.'
    ],
    outro: [
      'The Heart burns brighter, and the monsters smell more shards in the dark.'
    ],
    map: { start: null, nodes: [] }
  },
  outcasts: {
    id: 'outcasts',
    name: 'Outcasts',
    bannerHeroes: ['jesterID', 'berserkerID'],
    intro: [
      'The Outcasts are a patchwork of broken banners and burned names.',
      'They seek the relic not for a kingdom, but for a future that does not demand surrender.'
    ],
    outro: [
      'The Heart is not a savior. It is a map to a war that never ended.'
    ],
    map: { start: null, nodes: [] }
  }
};

export function getStoryArc(kingdomId) {
  return STORY_ARCS[kingdomId] || null;
}

/*
STORY MODE RESOURCE CHECKLIST (BRAVE KINGDOM OUTLINE)

Use this checklist before converting this long-form draft into playable story nodes.

Current status notes:
- Already present in `heroes.js`: Dark Mage, Lightning Mage, Blood Golem, Palace Guard.
- Confirmed missing (or not clearly defined as heroes): Shield Maiden, Stonecased King, Queen Aralyn, Prince Rowan, Halbrecht, Varric.

1) Character portraits / speaker art (high priority)
- Core cast portraits: Queen Aralyn (same as queen hero), Prince Rowan (same as prince hero), Stonecased King, Halbrecht, Varric.
- Battle/support portraits: Shield Maiden, Outcast Assassin, Rogue Mage, Werewolf, Specter, Tethered Spirit, Garruk the Red (if used as named miniboss) (Garruk the Red is the axeman hero portrait).
- Export format for dialogue compatibility: `/images/heroes/<Name> Cropped.jpg`.

2) Playable/enemy unit definitions (high priority)
- Create hero entries (or enemy-only unit records) for all missing battle participants above.
- Add/loadout definitions so chapter battles can be assembled without placeholders.
- Ensure each new unit has image path, role tags/faction tags, and 3 abilities wired.

3) Story battle environments / backgrounds (high priority)
- Dawnfall Bridge (mist bridge ambush).
- Halbrecht Fortress exterior (courtyard/walls under siege).
- Relic Vault interior / Vault of Echoes.
- Ruined Vault variant.
- Lightning Road mountain pass (storm variant).
- Capital Eastern Gate siege wall.
- Throne Room final battle (with petrified king visual). 

4) VFX / encounter-specific animation needs (medium priority)
- Illusion fog / phantom silhouettes (Dark Mage encounters).
- Relic lightning storm effects (Lightning Mage + finale).
- Spectral chain/echo effects (Specter + Tethered Spirit).
- Vault instability/collapse pulses and debris.

5) Audio pass (medium priority)
- Scene stingers: betrayal reveal, vault collapse, gate breach, final strike.
- Ambient loops: fortress siege, vault hum, storm pass, throne room instability.

6) Integration tasks to make assets appear in story mode (high priority)
- Add new speaker-image mappings in `StoryBattle.jsx` for all new named speakers.
- If a speaker is not in defaults, provide explicit `leftPortraits/rightPortraits` per dialogue beat.
- Replace the single hardcoded scene background with per-node background references when ready.
- Build enemy team presets for each chapter battle node before enabling these parts in progression.

STORYLINE OUTLINE (CONNECTED ARCS)

BRAVE KINGDOM — PART I: “ASHES OF HONOR”
Exposition (6 paragraphs)
The Brave Kingdom had once been the envy of the continent—its armies disciplined, its cities prosperous, its people proud. But when the Great Meltdown struck, the kingdom’s coffers collapsed overnight. Trade routes dried up, the royal treasury emptied, and the once-mighty legions disbanded as soldiers sought coin elsewhere. In the vacuum left behind, mercenary lords rose like weeds through cracked stone, each commanding bands of former knights, warriors, and sellswords who now fought only for relics.
Relics—strange, shimmering artifacts pulled from the depths of Brimstone Valley—had become the only stable currency. Whoever controlled the valley controlled the future. And so the five kingdoms, weakened and desperate, circled it like starving wolves. The Brave Kingdom, though proud, was no exception.
Lancer had served the royal army since he was a boy, trained in the old ways of honor and loyalty. He believed in the kingdom even as it crumbled around him. Warrior, his closest friend, had a different view. Warrior had seen the corruption in the royal court, the incompetence of nobles who clung to tradition while the world burned. To him, the mercenary lords represented a new order—harsh, but honest.
The two men returned to the capital after a failed expedition to Brimstone Valley, carrying only a single relic and a wounded conscience. They found the city changed. Royal banners still hung from the towers, but mercenary colors fluttered beside them. The palace guard now shared patrol routes with hired blades. The people whispered that the king had begun paying mercenaries to enforce his will.
Inside the palace, the royal family debated how to reclaim their power. Queen Aralyn feared the mercenary lords were becoming too influential. Prince Rowan believed they were necessary to survive. The Stonecased King—once a warrior of legend—had grown cold and distant, his body stiffening from a mysterious affliction that left him half-living marble. His silence forced others to speak in his stead.
And so the kingdom teetered between two futures: one clinging to the old ideals, the other embracing the ruthless pragmatism of the new age. Lancer and Warrior, unaware of how deeply they were already entangled in this struggle, were summoned to the palace for a mission that would test their loyalty—and their friendship.

Character Scenes (2 scenes)
Scene 1 — The Palace War Room
Queen Aralyn: “You bring only one relic? Brimstone Valley yields dozens each day. What happened?”
Lancer: “The Monster Kingdom moved faster than expected. Their titan shattered our forward line. We barely escaped.”
Warrior: “And we escaped because we weren’t weighed down by dead men’s ideals. If we had hired mercenaries—”
Prince Rowan: “Enough. The valley grows more contested by the hour. We need a foothold, not excuses.”
Queen Aralyn: “Lancer, you remain loyal to the crown. Tell me plainly—can the royal army reclaim the valley?”
Lancer: “Not without unity. Our forces are scattered. The mercenary lords answer to coin, not command.”
Warrior: “Then pay them. Or let them lead. The old ways are gone, Your Majesty.”
The queen’s eyes narrowed. The prince watched Warrior with interest. Lancer felt the room shift around him, as if invisible lines were being drawn.

Scene 2 — The Training Grounds
The two men sparred beneath the fading sun, steel ringing against steel.
Lancer: “You spoke boldly in the war room.”
Warrior: “Someone had to. The queen clings to a kingdom that no longer exists.”
Lancer: “And you think the mercenary lords will build something better?”
Warrior: “They already have. Order through strength. Payment for service. No lies about honor.”
Lancer hesitated, lowering his blade.
Lancer: “Honor isn’t a lie.”
Warrior: “Maybe not. But it’s a luxury we can’t afford.”
A horn sounded from the palace walls. A messenger sprinted toward them.
Messenger: “Lancer! Warrior! The queen commands your presence. A mercenary lord has seized one of our relic caravans. She wants you to take it back.”
Warrior smirked.
Warrior: “And so it begins.”

Battle Setup
The relic caravan had been ambushed near the border by Mercenary Lord Varric, a former Brave Kingdom captain who now commanded a ruthless band of warriors, shield maidens, and rogue outcasts. He claimed the relics as payment for “unsettled debts” owed by the crown.
The queen wanted the relics returned.
The prince wanted Varric brought into the fold.
Warrior wanted to hear Varric’s offer.
Lancer wanted to uphold the kingdom’s honor.
Only one of them would get what they wanted.

Battle: “The Caravan Clash”
The battlefield is a narrow canyon road. Varric’s forces hold the high ground, guarding the stolen relic crates. Lancer and Warrior lead a small strike team of warriors, shield maidens, and a tinkerer who rigs explosive traps.
The fight erupts in a storm of steel and dust. Shield maidens crash into rogue outcasts. Warriors clash with mercenary veterans. The tinkerer detonates a ridge, forcing Varric’s archers to reposition.
At the climax, Lancer confronts Varric directly.
Varric: “You should be fighting with us, boy. The crown will fall. But mercenaries? We endure.”
Lancer: “I fight for the kingdom.”
Warrior (arriving): “And I fight for the future.”
The three clash in a brutal exchange. Varric is forced to retreat, but not before planting a seed of doubt in Warrior’s mind—and a warning in Lancer’s.
The relics are recovered.
But the kingdom is now one step closer to civil war.

PART II: “THE MERCENARY’S BARGAIN”
Exposition (7 paragraphs)
The victory at the caravan did little to stabilize the Brave Kingdom. If anything, it exposed how fragile the royal family’s authority had become. Mercenary Lord Varric’s retreat was not a defeat—it was a message. He had tested the kingdom’s resolve and found it wanting. Rumors spread that he was gathering more relics, more soldiers, and more outcasts who believed the crown’s days were numbered.
Within the capital, the tension between the queen and the prince grew sharper. Queen Aralyn insisted on reinforcing the royal army, even if it meant rationing food and supplies. Prince Rowan argued that the kingdom should negotiate with the mercenary lords, offering them legitimacy in exchange for loyalty. The Stonecased King remained silent, his body stiffening further, his voice fading like a dying ember. His advisors whispered that soon he would be unable to move at all.
Lancer and Warrior returned to the city as uneasy heroes. The people cheered them, but the cheers were hollow—born of desperation, not pride. The two men sensed the shift. The kingdom they had once served was becoming something else, something brittle and uncertain. Lancer clung to the belief that honor could still guide them. Warrior saw only the cracks widening.
The relics recovered from Varric were immediately locked in the palace vaults. But the queen had a new problem: a faction of palace guards had begun accepting bribes from mercenary lords. Some openly questioned whether the royal family could protect them. Others whispered that Prince Rowan was secretly meeting with Varric’s envoys.
Meanwhile, Brimstone Valley grew more dangerous by the day. The Monster Kingdom had unleashed a new wave of creatures—werewolves, water golems, and bile beasts—to secure relic-rich zones. The Mage Kingdom erected arcane wards that scorched intruders. Even the Faith Kingdom sent spectral emissaries to claim “divinely ordained” territory.
The Brave Kingdom needed relics to survive. But every expedition risked provoking a war they could not win. And so the queen devised a plan: send a small, elite team to negotiate with a neutral mercenary lord—Lord Halbrecht, a former Warrior known for his strict code. If he could be convinced to side with the crown, others might follow.
Lancer was chosen for his loyalty. Warrior was chosen for his pragmatism. Together, they would travel to Halbrecht’s fortress and secure an alliance… or die trying.

Character Scenes (2 scenes)
Scene 1 — The Queen’s Private Chamber
Queen Aralyn dismissed her attendants and faced the two men alone.
Queen Aralyn: “Lord Halbrecht respects strength and conviction. Lancer, that is why you will speak for us.”
Warrior: “And what am I? Decoration?”
Queen Aralyn: “You are… perspective. Halbrecht distrusts idealists. He will want to hear from someone who understands the mercenary mind.”
Warrior smirked, though his eyes narrowed.
Lancer: “Your Majesty, if Halbrecht refuses—”
Queen Aralyn: “He cannot refuse. Not if he wishes to survive. Varric grows bolder. The prince grows reckless. And the king…” She hesitated. “The king may not last the month.”
A heavy silence settled.
Queen Aralyn: “Bring Halbrecht to our side. Or we lose the kingdom.”

Scene 2 — On the Road to Halbrecht’s Fortress
The two men rode through the cracked plains, relic storms flickering in the distance.
Warrior: “You trust her too much.”
Lancer: “She’s the queen.”
Warrior: “She’s desperate. Desperate rulers make dangerous decisions.”
Lancer tightened his grip on the reins.
Lancer: “And what of you? You speak as if you’ve already chosen a side.”
Warrior: “I’ve chosen survival. The crown can’t protect us anymore. Halbrecht, Varric, the mercenary lords—they’re the ones shaping the future.”
Lancer: “A future built on coin and blood.”
Warrior: “Better than a past built on lies.”
The wind howled across the plains. Neither spoke for a long time.

Battle Setup
When Lancer and Warrior arrive at Halbrecht’s fortress, they find it under siege.
A rogue faction of mercenaries—The Iron Wolves, led by a brutal axeman named Garruk the Red—has launched a surprise attack to force Halbrecht into joining Varric’s growing coalition.
Halbrecht’s forces are pinned behind barricades. The fortress walls are cracked. Smoke rises from the battlements.
Lancer sees an opportunity to prove the Brave Kingdom’s worth.
Warrior sees an opportunity to negotiate with Halbrecht from a position of strength.
Both see that if they do nothing, Halbrecht will fall—and Varric will gain another powerful ally.

Battle: “Siege of the Iron Wolves”
The battlefield is the outer courtyard of Halbrecht’s fortress. The Iron Wolves have breached the first gate and are pushing toward the inner keep. Axemen and berserkers lead the charge, supported by rogue archers perched on the walls.
Lancer rallies Halbrecht’s defenders, forming a disciplined shield line to halt the berserkers’ advance. Warrior leads a flanking maneuver, cutting through the archers and seizing control of the battlements.
At the height of the battle, Garruk the Red smashes through the shield line, roaring for Halbrecht’s surrender. Lancer intercepts him, their weapons clashing in a storm of sparks. Warrior arrives moments later, striking from behind to weaken the brute.
Together, they bring Garruk to his knees.
The Iron Wolves retreat.
Halbrecht emerges from the keep, battered but alive.
Halbrecht: “You saved my fortress. Now tell me—why should I save your kingdom?”
Lancer and Warrior exchange a look.
Their answers will shape the future.


BRAVE KINGDOM — PART III: “THE OATH AND THE BETRAYAL”
Exposition (7 paragraphs)
Lord Halbrecht’s fortress smoldered in the aftermath of the Iron Wolves’ assault. The courtyard was littered with broken shields, shattered arrows, and the bodies of mercenaries who had gambled on Varric’s rising power. Halbrecht’s soldiers moved among the wounded with grim efficiency, their discipline a stark contrast to the chaos that had nearly consumed them. Lancer felt a familiar sense of pride—this was what the Brave Kingdom used to be.
But Halbrecht was no longer a Warrior of the crown. He had abandoned the kingdom years ago, disgusted by the corruption he witnessed in the royal court. His fortress stood as a symbol of what the Brave Kingdom had lost: honor without politics, strength without ambition. And now, with Varric’s influence spreading, Halbrecht found himself cornered between two futures he did not trust.
Lancer spoke passionately of unity, of restoring the kingdom’s dignity, of resisting the mercenary lords who sought to carve the land into fiefdoms. Halbrecht listened, his expression unreadable. Warrior, however, offered a different vision—one where the Brave Kingdom adapted rather than clung to dying traditions. He argued that relics, not royal decrees, now shaped power. Halbrecht respected the blunt truth in Warrior’s words.
The two arguments mirrored the fracture growing within the Brave Kingdom itself. Queen Aralyn had sent Lancer to secure Halbrecht’s loyalty. Prince Rowan had quietly encouraged Warrior to “keep an open mind.” And Halbrecht, caught between these competing visions, demanded time to consider his choice.
As the fortress was repaired, Halbrecht invited Lancer and Warrior to stay as his guests. But the hospitality was thin. Halbrecht’s lieutenants watched them closely. Rumors spread that Varric was preparing a second assault—this time with support from the Outcast Kingdom’s rogues and assassins. Halbrecht’s neutrality was no longer sustainable.
Meanwhile, back in the capital, the queen received troubling news: a faction of palace guards had defected, joining a mercenary company loyal to Varric. Prince Rowan insisted this was proof that the kingdom needed alliances, not stubborn pride. The queen saw it as treason. And in the shadows of the palace, whispers grew that the Stonecased King’s condition had worsened.
The Brave Kingdom was running out of time. And Halbrecht’s decision—whatever it would be—could tip the balance toward salvation or collapse.

Character Scenes (3 scenes)
Scene 1 — Halbrecht’s Hall
Halbrecht stood before the great hearth, staring into the flames as Lancer and Warrior waited.
Halbrecht: “You both speak of futures. But neither of you speaks of cost.”
Lancer: “The cost is worth paying if it restores the kingdom.”
Warrior: “The cost is inevitable. Better to choose who collects it.”
Halbrecht turned sharply.
Halbrecht: “And what of the people? The farmers who starve while nobles hoard grain? The soldiers abandoned after the meltdown? The mercenaries who fight because they have no home?”
Lancer stepped forward.
Lancer: “We rebuild. Together.”
Warrior’s voice cut through the hall.
Warrior: “Or we adapt. Together.”
Halbrecht exhaled slowly.
Halbrecht: “I will give you my answer at dawn.”

Scene 2 — The Ramparts at Midnight
Warrior leaned against the stone wall, staring out at the dark plains. Lancer approached quietly.
Lancer: “You spoke well today.”
Warrior: “I spoke honestly.”
Lancer: “You spoke like someone who’s already chosen the mercenary lords.”
Warrior didn’t look away from the horizon.
Warrior: “Maybe I have. Maybe I’m tired of serving a kingdom that won’t save itself.”
Lancer: “The queen is trying.”
Warrior: “The queen is drowning. And she’ll drag us down with her.”
Lancer’s jaw tightened.
Lancer: “If you betray the kingdom—”
Warrior finally turned, eyes cold.
Warrior: “I’m not betraying anything. I’m surviving.”

Scene 3 — Halbrecht’s Decision
Dawn broke over the fortress. Halbrecht stood before his assembled soldiers, Lancer, and Warrior.
Halbrecht: “I have made my choice.”
A tense silence.
Halbrecht: “I will support the Brave Kingdom.”
Lancer exhaled in relief.
Halbrecht: “But only under one condition: the prince must come to my fortress and swear an oath of reform. No more corruption. No more blind tradition.”
Warrior’s expression darkened.
Warrior: “The prince will never agree to that.”
Halbrecht: “Then the kingdom will fall.”
Lancer stepped forward.
Lancer: “I will deliver your terms.”
Warrior said nothing.
But his silence was louder than any protest.

Battle Setup
Before Lancer and Warrior can depart, Halbrecht’s scouts return with dire news:
Varric has launched a full-scale assault on the fortress.
Not with mercenaries alone—but with Outcast assassins, rogue mages, and a blood golem bound by forbidden rituals.
Varric’s message is clear:
“Halbrecht belongs to me. Stand aside or be crushed.”
Halbrecht refuses.
Lancer prepares to defend the fortress.
Warrior hesitates—caught between loyalty to Halbrecht and the growing pull of Varric’s vision.
The battle will force him to choose.

Battle: “The Blood Golem’s Advance”
The battlefield is the outer walls of Halbrecht’s fortress. Varric’s forces surge forward in coordinated waves:
- Outcast assassins scaling the walls
- Rogue mages hurling unstable relic-fire
- A towering blood golem smashing through barricades
- Varric’s elite warriors pushing toward the gate
Lancer leads Halbrecht’s knights in a disciplined countercharge, holding the line against overwhelming odds. Halbrecht himself duels a rogue mage atop the battlements.
Warrior stands at the crossroads—literally and figuratively—watching Varric’s banner rise through the smoke.
When the blood golem breaches the inner gate, Warrior finally moves.
But not toward Lancer.
He charges the golem from the flank, cutting deep into its binding sigils. The creature collapses in a torrent of crimson sludge.
Lancer sees Warrior’s heroism.
He also sees Varric’s forces withdraw the moment Warrior intervenes.
As if they expected it.
As if they were waiting for him.
The fortress is saved.
But trust is broken.



BRAVE KINGDOM — PART IV: “FRACTURES IN THE CROWN”
Exposition (8 paragraphs)
The journey back to the Brave Kingdom was colder than the wind that swept across the plains. Lancer rode ahead, carrying Halbrecht’s terms like a sacred burden. Warrior followed several paces behind, silent, unreadable. The battle had changed something in him. Lancer had seen it in the way Warrior fought—not for the kingdom, not for Halbrecht, but for something else. Something unspoken.
When they reached the capital, they found it transformed. The streets were lined with mercenary banners. Outcast traders openly sold relics in the market square. Palace guards wore mismatched armor—some royal, some mercenary-forged. The people whispered that Prince Rowan had begun hiring mercenary companies to “supplement” the dwindling royal forces.
Inside the palace, the tension was palpable. Queen Aralyn greeted Lancer with relief, but her eyes hardened when she saw Warrior. Rumors had reached her—rumors that Warrior had spoken with Varric’s envoys, that he had hesitated during the siege, that he had fought with a ferocity that seemed… opportunistic.
The Stonecased King had worsened. His skin had hardened into marble-like plates. His voice was barely a whisper. Some believed he was cursed. Others believed he was already dead, and the queen was hiding it to prevent panic. The truth was known only to a handful of palace healers—and even they were unsure.
Prince Rowan, meanwhile, had grown bold. He argued that the kingdom needed to embrace the new order. He believed relics should be traded freely, that mercenary lords should be granted noble titles, and that the Brave Kingdom should form a coalition with Varric rather than oppose him. The queen saw this as treason. Rowan saw it as survival.
When Lancer delivered Halbrecht’s terms—that the prince must swear an oath of reform—Rowan laughed. He called Halbrecht a relic of a dead age. The queen, however, saw the opportunity. She agreed to the oath immediately, desperate to secure Halbrecht’s disciplined forces.
But Rowan refused. And in refusing, he revealed something far more dangerous:
he had already been in contact with Varric.
The Brave Kingdom was no longer merely divided.
It was on the brink of tearing itself apart.

Character Scenes (3 scenes)
Scene 1 — The Queen’s Council Chamber
Queen Aralyn slammed her hand on the table.
Queen Aralyn: “You met with Varric behind my back?”
Prince Rowan: “I met with a man who understands the world as it is, not as you wish it to be.”
Lancer: “Your Highness, Varric attacked Halbrecht. He nearly destroyed him.”
Rowan: “Because Halbrecht refuses to adapt. Because he clings to old codes that no longer matter.”
Warrior stepped forward.
Warrior: “The prince isn’t wrong. The kingdom is dying. Varric offers strength.”
Lancer stared at him, stunned.
Lancer: “You would side with him?”
Warrior: “I would side with whoever can save us.”
The queen’s voice dropped to a whisper.
Queen Aralyn: “And what if that means betraying your own kingdom?”
Warrior didn’t answer.

Scene 2 — The King’s Chamber
Lancer visited the Stonecased King, hoping for guidance. The king lay motionless, his skin cracked like ancient stone.
Lancer: “My king… the kingdom is fracturing. The prince defies the queen. Warrior… Warrior is slipping away from me.”
The king’s eyes flickered open.
A faint whisper escaped his lips.
Stonecased King: “Trust… the one… who still bleeds.”
Lancer leaned closer.
Lancer: “What does that mean?”
But the king had already fallen silent.

Scene 3 — Warrior and Rowan in the Shadows
Warrior found Rowan in a secluded corridor, speaking quietly with a hooded figure. When the figure left, Rowan turned to him.
Rowan: “You hesitated during the siege. Why?”
Warrior: “I was weighing my options.”
Rowan: “Good. You’re not blinded by loyalty like Lancer. I need someone like you.”
Warrior crossed his arms.
Warrior: “What are you planning?”
Rowan smiled—a cold, calculating smile.
Rowan: “A new order. One where the crown and the mercenary lords rule together. Varric has agreed to support my claim… if I remove certain obstacles.”
Warrior’s jaw tightened.
Warrior: “Obstacles like the queen.”
Rowan didn’t deny it.
Rowan: “And Halbrecht. And anyone else who refuses to adapt.”
Warrior hesitated.
Then Rowan delivered the final blow.
Rowan: “Help me, and I’ll make you commander of the new army.”
Warrior said nothing.
But silence was enough.

Battle Setup
The queen, fearing Rowan’s growing influence, orders Lancer to escort her to Halbrecht’s fortress so she can swear the oath personally.
Rowan cannot allow this.
He dispatches a covert strike force—rogue mercenaries, palace guards loyal to him, and a dark mage who specializes in illusions—to intercept the queen’s caravan before it reaches Halbrecht.
Warrior is ordered to lead the strike force.
He accepts.
But he does not know Lancer is with the queen.
The two friends are now on a collision course.

Battle: “Ambush at Dawnfall Bridge”
The battlefield is a narrow stone bridge spanning a deep ravine. Mist rolls across the surface, conjured by the dark mage to obscure the ambush.
As the queen’s caravan crosses the bridge, illusions twist the air—phantom soldiers, false pathways, shifting shadows. Lancer senses the trap and rallies the shield maidens to form a protective ring around the queen.
Then Warrior emerges from the mist.
Warrior: “Lancer… stand aside.”
Lancer: “You’re with Rowan.”
Warrior: “I’m with the future.”
The battle erupts.
- Rogue mercenaries clash with shield maidens
- Palace guards turn on their former comrades
- The dark mage conjures spectral blades that slice through the fog
- Lancer duels Warrior in a brutal, emotional clash
At the climax, the dark mage unleashes a killing spell aimed at the queen.
Warrior hesitates.
Just long enough for Lancer to intercept the spell—shattering his shield and nearly collapsing.
The queen escapes with her remaining guards.
Warrior watches her flee.
He could pursue.
He doesn’t.
The ambush fails.
But the friendship is broken.




BRAVE KINGDOM — PART V: “THE SHATTERED OATH”
Exposition (8 paragraphs)
The queen’s escape from Dawnfall Bridge sent shockwaves through the Brave Kingdom. Word spread quickly: Prince Rowan had attempted to intercept her caravan. Some called it a misunderstanding. Others whispered the truth — that Rowan had tried to seize power by force. The queen, shaken but alive, pressed on toward Halbrecht’s fortress with a skeleton escort. Lancer rode at her side, wounded but unbroken.
Warrior returned to the capital under Rowan’s orders. The prince praised him for “minimizing casualties,” but Warrior felt no pride. The ambush had crossed a line he never intended to cross. He had not struck the queen, but he had stood among those who tried. And Lancer’s expression — that mixture of pain and disbelief — haunted him more than any wound.
In the capital, Rowan moved quickly. He summoned the nobles, claiming the queen had fled in fear of “foreign influence.” He argued that her alliance with Halbrecht threatened the kingdom’s sovereignty. Many nobles, desperate for stability, believed him. Others saw through the lies but lacked the power to oppose him. The Stonecased King, now nearly immobile, could not intervene.
Meanwhile, the queen reached Halbrecht’s fortress. The old Warrior received her with solemn respect. When she knelt and swore the Oath of Reform — promising to purge corruption, restore the army, and rebuild the kingdom — Halbrecht accepted. His disciplined forces now stood with the crown. But he warned her that Rowan’s ambitions would not end with an ambush.
Lancer, recovering from his injuries, trained alongside Halbrecht’s soldiers. He felt a renewed sense of purpose. The queen’s oath had rekindled his faith in the kingdom. But he could not shake the memory of Warrior’s blade clashing against his own. The two had fought side by side for years. Now they stood on opposite sides of a war neither had wanted.
Warrior, for his part, found himself increasingly isolated. Rowan trusted him — but only as a tool. Varric’s envoys watched him with predatory interest. The palace guards loyal to Rowan treated him with wary respect. And the people whispered that he had betrayed the queen. Warrior began to realize that in choosing “the future,” he had stepped into a world where loyalty was currency and trust was a liability.
The Brave Kingdom was now split in two:
the Queen’s Loyalists, fortified at Halbrecht’s stronghold,
and Rowan’s Reformists, entrenched in the capital with mercenary support.
War was no longer a possibility.
It was inevitable.

Character Scenes (3 scenes)
Scene 1 — Halbrecht’s Strategy Chamber
Halbrecht studied a map spread across a stone table. The queen and Lancer stood beside him.
Halbrecht: “Rowan controls the capital, the treasury, and half the palace guard. But he lacks discipline. His forces are a patchwork of mercenaries.”
Queen Aralyn: “He will strike first. He must, before the nobles question him.”
Lancer: “Then we strike faster. We march on the capital.”
Halbrecht shook his head.
Halbrecht: “A siege would cost thousands of lives. Rowan will use civilians as shields.”
The queen’s voice trembled with frustration.
Queen Aralyn: “Then what do you propose?”
Halbrecht tapped a point on the map — the Relic Vault beneath the palace.
Halbrecht: “We take his power from beneath him.”

Scene 2 — Warrior and Rowan in the War Room
Rowan paced before a table covered in reports.
Rowan: “The queen has Halbrecht. That old fossil commands loyalty we cannot buy.”
Warrior remained silent.
Rowan: “Speak, Warrior. You’ve fought beside Halbrecht’s men. What will they do?”
Warrior: “They’ll fight to the last. They believe in something.”
Rowan scoffed.
Rowan: “Belief is a luxury. Relics are power. And I intend to control every relic in the kingdom.”
Warrior’s eyes narrowed.
Warrior: “You’re planning to seize the Relic Vault.”
Rowan smiled.
Rowan: “You’re quick. Yes. And you will lead the operation.”
Warrior stiffened.
Warrior: “The vault is sacred. Even the king never—”
Rowan: “The king is stone. I am the future.”
Warrior felt the last remnants of loyalty crumble.

Scene 3 — Lancer and Warrior, a Meeting in Secret
Warrior slipped into the abandoned stables behind the palace. Lancer was already there, cloaked and hooded.
They stared at each other — two men who had once been brothers in arms.
Lancer: “Why did you come?”
Warrior: “To warn you. Rowan is going after the Relic Vault.”
Lancer’s eyes widened.
Lancer: “Why tell me?”
Warrior hesitated.
Warrior: “Because… I don’t know what side I’m on anymore.”
Lancer stepped closer.
Lancer: “Then choose. Now.”
Warrior looked away.
Warrior: “I can’t. Not yet.”
Lancer’s voice hardened.
Lancer: “Then stay out of my way.”
Warrior didn’t stop him as he left.
But he didn’t return to Rowan, either.

Battle Setup
The queen and Halbrecht launch a covert strike to secure the Relic Vault before Rowan can seize it.
The vault lies beneath the palace — a labyrinth of ancient stone, guarded by:
- elite palace guards loyal to Rowan
- relic-powered traps
- a specter bound centuries ago to protect the vault
- and, unknown to all, a Tethered Spirit awakened by the vault’s instability
Lancer leads the infiltration team.
Rowan sends his own strike force.
Warrior is caught between them.

Battle: “The Vault of Echoes”
The battlefield is a sprawling underground complex lit by relic-fire.
Shifting walls, spectral illusions, and ancient defenses turn the vault into a living maze.
Lancer’s team advances through:
- collapsing bridges of relic energy
- palace guards wielding relic-enhanced weapons
- the bound specter, whose wails distort reality
- the Tethered Spirit, lashing out in confusion
Rowan’s strike force arrives from the opposite side.
The two groups clash in a chaotic, echoing melee.
At the center of the vault, Lancer reaches the relic core — a massive crystalline structure pulsing with unstable energy.
Warrior steps out of the shadows.
Warrior: “Lancer… stop. If you take the core, the vault collapses.”
Lancer: “If Rowan takes it, the kingdom collapses.”
They fight — not with hatred, but with desperation.
The specter’s shriek shatters the chamber.
The Tethered Spirit lashes out, striking Warrior and sending him crashing into the relic core.
The core fractures.
Energy erupts.
The vault begins to collapse.
Lancer grabs Warrior, dragging him toward the exit.
Warrior, barely conscious, whispers:
Warrior: “I… choose… you.”
Lancer pulls him to safety as the vault implodes behind them.
Rowan’s forces are buried.
The relic core is destroyed.
And the Brave Kingdom is forever changed.




BRAVE KINGDOM — PART VI: “THE PRINCE’S GAMBIT”
Exposition (8 paragraphs)
The collapse of the Relic Vault sent tremors through the Brave Kingdom — literal and political. The explosion shook the palace foundations, cracked the marble floors, and sent relic dust swirling through the capital like crimson snow. The people panicked, believing it a sign of divine wrath. Rowan seized the moment, claiming the queen had sabotaged the vault to weaken the kingdom. His words spread like wildfire.
But the truth was far more dangerous. The destruction of the relic core destabilized the entire relic network beneath the capital. Strange lights flickered in alleyways. Spectral echoes drifted through the streets. A Tethered Spirit was seen wandering the lower districts, its chains dragging across the cobblestones. The city was becoming unpredictable — and Rowan blamed the queen for every anomaly.
At Halbrecht’s fortress, the queen received word of the vault’s collapse. She was shaken, but not deterred. With Halbrecht’s disciplined forces and the loyalty of the remaining royalists, she began preparing for a march on the capital. Lancer, still recovering from the battle, trained relentlessly. He knew Rowan would retaliate. He also knew Warrior had saved his life — and that the choice Warrior made in the vault would haunt them both.
Warrior, meanwhile, found himself in a precarious position. Rowan praised him publicly for “defending the kingdom’s relics,” but privately, the prince was furious. Warrior had failed to secure the vault. Worse, he had returned without relics, without prisoners, and without a victory. Rowan’s trust began to erode. Varric’s envoys whispered that Warrior was unreliable. The palace guards loyal to Rowan watched him with suspicion.
The Stonecased King’s condition worsened. His skin had hardened completely. His eyes no longer moved. The healers declared him alive but unreachable — a living statue. Rowan used this to his advantage, claiming the king had “entrusted him with full authority.” The queen, hearing this, knew the time for diplomacy had passed.
Halbrecht urged caution. He believed Rowan would make a desperate move — something reckless, something catastrophic. The queen agreed. She ordered Lancer to lead a scouting party toward the capital to assess Rowan’s defenses. She also sent envoys to the Mage Kingdom, hoping to secure arcane support. But the Mage Kingdom was unpredictable, and their response uncertain.
Rowan, sensing the queen’s preparations, enacted his gambit. He summoned Varric to the capital. The two men met in secret beneath the palace, in the ruins of the vault. There, Rowan made a promise that would change the fate of the Brave Kingdom:
“Help me seize the throne, and I will give you Brimstone Valley.”
Varric accepted.
The war for the Brave Kingdom had begun.

Character Scenes (3 scenes)
Scene 1 — Rowan and Varric in the Ruined Vault
The chamber was dim, lit only by the unstable glow of fractured relic shards.
Varric: “You’ve lost your vault. Your queen has Halbrecht. Why should I follow you?”
Rowan: “Because I offer something she never will — power without restraint.”
Varric smirked.
Varric: “And what do you want in return?”
Rowan: “The throne.”
Varric stepped closer, boots crunching on relic dust.
Varric: “And Brimstone Valley?”
Rowan nodded.
Rowan: “Yours. All of it.”
Varric extended his hand.
Varric: “Then let’s burn the old kingdom down.”

Scene 2 — Lancer and the Queen at Halbrecht’s Fortress
Lancer stood beside the queen as she gazed across the plains toward the distant capital.
Queen Aralyn: “Rowan has made his choice.”
Lancer: “Then we must make ours.”
Queen Aralyn: “I will not spill the blood of my people unless I must.”
Lancer: “He will spill it regardless.”
The queen closed her eyes.
Queen Aralyn: “I know.”
Halbrecht entered, armor polished, expression grim.
Halbrecht: “Rowan has allied with Varric. Scouts confirm it.”
The queen’s face hardened.
Queen Aralyn: “Then we march.”

Scene 3 — Warrior Alone in the Palace Armory
Warrior sat on a bench, staring at his gauntlets. The armory was silent, save for the distant hum of unstable relic energy.
A palace guard entered.
Guard: “The prince wants you. Now.”
Warrior didn’t move.
Warrior: “Tell him I’ll come when I’m ready.”
The guard hesitated.
Guard: “He said… if you refuse again, he’ll strip you of command.”
Warrior finally stood.
Warrior: “Let him try.”
As he walked toward the throne room, he passed a cracked mirror. For the first time, he didn’t recognize the man staring back.

Battle Setup
The queen’s forces march toward the capital.
Rowan and Varric prepare a counterstrike.
But before the armies clash, Rowan launches a preemptive attack to cripple the queen’s advance:
He sends a mixed force of:
- Varric’s mercenaries
- rogue outcasts
- a lightning mage hired from the Mage Kingdom
- a werewolf pack from the Monster Kingdom
Their target:
Halbrecht’s supply caravan, carrying food, medicine, and relic-stabilizing crystals.
Lancer is tasked with defending the caravan.
Warrior is ordered by Rowan to lead the attack.
The two men are once again forced into conflict — but this time, Warrior is no longer uncertain.
He is angry.
Conflicted.
And dangerous.

Battle: “The Lightning Road”
The battlefield is a winding mountain pass known as the Lightning Road — named for the storms that frequently strike its cliffs.
As the caravan moves through the pass:
- lightning crackles unnaturally
- the hired lightning mage amplifies the storm
- werewolves leap from the rocks
- Varric’s mercenaries charge from both sides
- outcast rogues sabotage the wagons
Lancer rallies Halbrecht’s soldiers, forming a defensive ring around the supply wagons.
The lightning mage unleashes a storm that shatters the front line.
Warrior emerges through the smoke, leading the charge.
Warrior: “Lancer! Stand down!”
Lancer: “Not while you stand with him!”
Their blades clash again — harder, faster, more desperate than before.
A werewolf lunges at Lancer.
Warrior kills it.
Lancer stares at him, stunned.
Lancer: “You’re protecting me?”
Warrior: “I’m protecting what’s left of us.”
But the lightning mage unleashes a massive bolt that strikes the cliffside, triggering a landslide.
Warrior grabs Lancer and pulls him clear — but the caravan is crushed.
The supplies are lost.
Rowan’s gambit succeeds.
And the queen’s march is delayed.



BRAVE KINGDOM — PART VII: “THE SIEGE OF TWO THRONES”
Exposition (8 paragraphs)
The destruction of Halbrecht’s supply caravan forced the queen to halt her march for nearly a week. Without food, medicine, or relic-stabilizing crystals, her forces risked collapse before they ever reached the capital. Halbrecht worked tirelessly to reorganize the supply lines, but the damage was done. Rowan had bought himself precious time — and he used it well.
In the capital, Rowan declared a state of emergency. He claimed the queen had “abandoned her duties” and that he alone could protect the kingdom from the chaos unleashed by the vault’s collapse. Varric’s mercenaries patrolled the streets. Outcast assassins guarded the palace gates. The nobles, terrified of losing their estates, pledged loyalty to Rowan. The people, confused and frightened, clung to whichever authority seemed strongest.
Warrior watched all of this unfold with growing unease. He had once believed Rowan represented the future — a harsh but necessary evolution. But now he saw the truth: Rowan was not building a new kingdom. He was seizing a throne. And Varric was using him as a stepping stone to Brimstone Valley. Warrior found himself trapped between two ambitions, neither of which aligned with the ideals he once fought for.
Meanwhile, the queen recovered from the ambush and resumed her march. Halbrecht’s disciplined forces formed the vanguard, with Lancer at their head. The queen rode behind them, her banner restored, her resolve hardened. She knew Rowan would not surrender. She knew the capital would not open its gates. And she knew the final confrontation would decide the fate of the Brave Kingdom.
But the queen was not the only one preparing. Rowan fortified the capital walls, installed relic-powered ballistae, and stationed Varric’s elite mercenaries at key choke points. He also summoned a lightning mage — the same one who had devastated the caravan — to create a storm barrier around the city. The capital became a fortress of steel, stone, and crackling energy.
The Stonecased King, now fully petrified, was moved to the throne room. Rowan claimed it was symbolic — that the king “watched over the kingdom in its hour of need.” But many whispered that Rowan kept the king there to legitimize his rule. The queen, hearing this, felt her grief turn to fury.
As the queen’s army approached the capital, the skies darkened. Lightning arced across the battlements. Varric’s mercenaries lined the walls. Rowan stood beside the petrified king, wearing ceremonial armor forged from relic shards.
The siege of the Brave Kingdom was about to begin.

Character Scenes (3 scenes)
Scene 1 — Rowan and Warrior in the Throne Room
The throne room glowed with relic light. The Stonecased King sat unmoving, a silent witness to Rowan’s rise.
Rowan: “The queen marches on us. She forces my hand.”
Warrior stood at the foot of the throne.
Warrior: “You forced your own hand when you allied with Varric.”
Rowan: “Varric is a means to an end.”
Warrior: “And when he demands Brimstone Valley?”
Rowan smiled thinly.
Rowan: “Then I will give it to him. Once I am king, I will take it back.”
Warrior’s jaw tightened.
Warrior: “You’re playing with fire.”
Rowan: “No. I’m forging a new kingdom.”
Warrior looked at the petrified king.
Warrior: “At what cost?”
Rowan’s voice dropped.
Rowan: “Whatever it takes.”

Scene 2 — Lancer and the Queen Before the Siege
The queen stood atop a hill overlooking the capital. Lancer approached, helmet under his arm.
Lancer: “Your Majesty… once we begin, there is no turning back.”
Queen Aralyn: “There was no turning back the moment Rowan raised his hand against me.”
Lancer hesitated.
Lancer: “Warrior is inside the walls.”
The queen’s expression softened.
Queen Aralyn: “He must choose his own path.”
Lancer: “He already has.”
The queen placed a hand on his shoulder.
Queen Aralyn: “Then you must choose yours.”
Lancer nodded.

Scene 3 — Warrior and Varric on the Battlements
Varric leaned against the parapet, watching the queen’s army gather.
Varric: “Impressive. Halbrecht trains them well.”
Warrior didn’t respond.
Varric: “You’re quiet, boy. Regretting your choices?”
Warrior: “I regret nothing. I question everything.”
Varric laughed.
Varric: “Good. Questions keep you alive.”
Warrior turned to him.
Warrior: “What happens after Rowan wins?”
Varric’s smile was predatory.
Varric: “Rowan won’t win. He’ll bleed. And when he does, I’ll take what I’m owed.”
Warrior’s hand drifted toward his sword.
Warrior: “And what if I don’t let you?”
Varric’s eyes narrowed.
Varric: “Then you’ll die before the first arrow flies.”
Warrior walked away.
He didn’t look back.

Battle Setup
The queen launches a full assault on the capital.
Rowan and Varric defend the walls.
Warrior is ordered to lead the defense of the eastern gate — the gate Lancer is assigned to breach.
The two men will face each other again.
But this time, there is no hesitation.
No illusions.
No excuses.
Only the fate of the Brave Kingdom.

Battle: “The Siege of Two Thrones”
The battlefield is the capital’s eastern wall — a towering structure reinforced with relic energy.
The queen’s forces advance:
- Halbrecht’s knights form a shield wall
- archers fire volleys to suppress the battlements
- relic-stabilizing crystals protect the vanguard
- Lancer leads the charge with a battering ram
Rowan’s forces respond:
- Varric’s mercenaries rain arrows from above
- outcast assassins sabotage siege engines
- the lightning mage unleashes storms that tear through the ranks
- Warrior commands the defenders with ruthless precision
Lancer reaches the gate.
Warrior stands atop the battlements, sword raised.
Their eyes meet.
The storm rages around them.
Warrior: “Turn back!”
Lancer: “Not while you stand with him!”
Warrior leaps from the wall, landing in front of the gate.
The two clash in a duel that shakes the stones beneath them.
Lightning crackles.
Steel screams.
The gate buckles.
The queen’s forces surge forward.
Warrior is driven back.
Lancer raises his blade for the final strike—
—but a blast of lightning from the mage knocks them both apart.
The gate collapses.
The queen’s army pours into the capital.
The siege has begun.
And the final confrontation is inevitable.



BRAVE KINGDOM — PART VIII: “THE FALL OF THE BRAVE KINGDOM”
Exposition (9 paragraphs)
The eastern gate lay in ruins, smoke curling upward like the breath of a dying beast. The queen’s forces surged into the capital, their banners snapping in the storm winds conjured by Rowan’s lightning mage. The streets echoed with the clash of steel, the roar of mercenaries, and the cries of civilians fleeing the chaos. The Brave Kingdom — once proud, once unified — was now a battlefield.
Rowan retreated to the palace, furious that the eastern gate had fallen. He blamed Varric for withholding troops, Varric blamed Rowan for poor strategy, and the two men argued openly in the throne room. The Stonecased King sat unmoving between them, a silent monument to the kingdom they were destroying. The lightning mage warned that the storm barrier was weakening. The relic shards powering it were unstable, reacting violently to the queen’s relic-stabilizing crystals.
Warrior stood at the foot of the throne, watching the two men he had once believed in tear each other apart. He had defended the walls, fought Lancer, and led Rowan’s soldiers — but he no longer knew why. The ideals he once held had been twisted, the future he imagined corrupted. He felt like a blade without a wielder, sharp but directionless.
Outside the palace, Lancer led Halbrecht’s knights through the capital streets. They fought block by block, pushing back Varric’s mercenaries and securing safe routes for civilians. The queen followed behind them, refusing to hide, refusing to abandon her people. Her presence rallied the loyalists and shook the resolve of Rowan’s supporters. Many palace guards surrendered rather than face her.
Halbrecht himself led the assault on the western gate, cutting through outcast assassins with grim determination. He knew Rowan would not surrender. He knew Varric would not negotiate. And he knew the queen’s only chance was to reach the throne room before Rowan could unleash something catastrophic.
Because Rowan had one final gambit.
Deep beneath the palace, in the ruins of the Relic Vault, Rowan had discovered a relic shard unlike any other — a fragment of the core that pulsed with unstable, destructive energy. The lightning mage warned him that using it could tear the palace apart. Rowan didn’t care. If he could not rule the Brave Kingdom, he would remake it in fire and lightning.
The queen’s forces breached the palace gates. The final battle was at hand.
And at the center of it all stood Warrior and Lancer — two men who had once fought side by side, now forced to decide the fate of the kingdom they both loved.

Character Scenes (3 scenes)
Scene 1 — Rowan and Warrior in the Throne Room
Rowan held the unstable relic shard in his hand, its glow casting jagged shadows across the marble floor.
Rowan: “With this, I end the old kingdom. I end her. I end everything that stands in my way.”
Warrior stepped forward.
Warrior: “Put it down.”
Rowan: “You dare command me?”
Warrior: “I’m not commanding you. I’m begging you.”
Rowan’s eyes burned with ambition.
Rowan: “You’ve grown weak. Lancer has infected you with his ideals.”
Warrior’s voice cracked.
Warrior: “No. You’ve lost yours.”
Rowan raised the shard.
Warrior drew his sword.

Scene 2 — Lancer and the Queen Enter the Palace
The queen and Lancer pushed through the shattered palace doors. The air crackled with relic energy. The walls trembled. The Stonecased King’s petrified form could be seen through the open throne room doors.
Queen Aralyn: “Rowan… what have you done?”
Lancer stepped forward, blade drawn.
Lancer: “Warrior is in there.”
Halbrecht arrived behind them, bloodied but unbowed.
Halbrecht: “Then we move now. Before Rowan destroys us all.”
The queen nodded.
Queen Aralyn: “End this. But spare who you can.”
Lancer hesitated.
He wasn’t sure he could.

Scene 3 — Warrior and Lancer, One Last Time
Lancer entered the throne room first.
Warrior stood between him and Rowan.
Their eyes met.
No hatred.
Only sorrow.
Lancer: “Step aside.”
Warrior: “I can’t.”
Lancer: “Then you choose him.”
Warrior shook his head.
Warrior: “I choose the kingdom.”
He turned — and struck Rowan’s arm, knocking the relic shard from his hand.
Rowan screamed in rage.
Rowan: “TRAITOR!”
The shard hit the floor.
It began to crack.
The palace shook.
Lancer lunged forward, grabbing Warrior as the relic exploded in a burst of unstable energy.

Battle Setup
The explosion unleashes:
- relic lightning arcing wildly
- spectral echoes from the shattered vault
- the Tethered Spirit, drawn to the chaos
- Varric’s mercenaries storming the throne room
- Rowan, half‑empowered by the relic, half‑consumed by it
The final battle is a chaotic, multi‑faction clash inside the throne room.
The queen, Halbrecht, Lancer, and Warrior must fight together — or die.

Battle: “The Fall of the Brave Kingdom”
The throne room becomes a storm of destruction.
- Rowan unleashes bolts of unstable relic lightning
- Varric charges the queen, seeking to claim her head
- Halbrecht duels Varric in a brutal clash of steel
- the Tethered Spirit lashes out at anything that moves
- spectral echoes distort the battlefield
- Warrior and Lancer fight side by side once more
Rowan, empowered by the relic, becomes a living conduit of lightning. His attacks tear through stone pillars and shatter the marble floor.
Warrior confronts him.
Warrior: “This ends now!”
Rowan: “Yes. With your ashes.”
Rowan unleashes a killing bolt.
Lancer intercepts it, shield raised.
The shield shatters.
Lancer falls to one knee.
Warrior roars and charges, striking Rowan’s relic‑infused armor.
The queen steps forward, holding the royal sigil — a relic of pure stability.
Queen Aralyn: “Rowan. Stop.”
For a moment, Rowan hesitates.
The relic energy flickers.
The Stonecased King’s petrified hand cracks — just slightly — as if reacting to the relics’ clash.
Rowan screams and lunges at the queen.
Warrior and Lancer strike together.
Their blades pierce Rowan’s armor.
The relic energy surges.
Rowan collapses.
The storm ends.
Varric, seeing Rowan fall, retreats with his surviving mercenaries.
The Tethered Spirit fades.
Silence fills the throne room.
The Brave Kingdom has fallen.
But something new can rise.

Epilogue: “A Kingdom Reborn”
The queen takes the throne — not as a monarch of old, but as a leader of a fractured land.
Halbrecht becomes her general.
Lancer becomes commander of the restored royal guard.
Warrior kneels before the queen, offering his sword.
Queen Aralyn: “Rise, Warrior. Your path was twisted, but your heart remained true.”
He rises.
But he does not smile.
The Brave Kingdom is saved.
But the scars remain.
And beyond its borders, the other kingdoms watch — waiting, calculating, preparing their own moves in the struggle for Brimstone Valley.
The story of the Brave Kingdom ends here.
But the war for the world has only begun.







*/









