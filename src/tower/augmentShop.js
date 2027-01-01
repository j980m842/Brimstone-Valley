// Which of the Tower's augments this player can be offered: the common and
// uncommon ones, and the stronger ones they have bought with gold.
import { AUGMENTS } from './augments.js';
import { myProgress, skeletonKeyOpen } from '../achievements/achievementsClient.js';
import { augmentGold, boughtBy } from '../../shared/gold.js';

export const ownsAugment = (aug) => !augmentGold(aug) || skeletonKeyOpen() || boughtBy(myProgress(), 'augments').includes(aug.id);

// The ones for sale by tier, cheapest first.
export const augmentsForSale = () => ['rare', 'epic', 'legendary'].map((tier) => ({
  tier,
  price: augmentGold({ tier }),
  list: Object.values(AUGMENTS).filter((a) => a.tier === tier && !a.bossExclusive),
}));
