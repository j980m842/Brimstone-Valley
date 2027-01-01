// Which of the Tower's augments this player can be offered: the common and
// uncommon ones, and the stronger ones they have bought with gold.
import { AUGMENTS } from './augments.js';
import { AUGMENT_LOOKS } from './augmentLooks.js';
import { myProgress, skeletonKeyOpen } from '../achievements/achievementsClient.js';
import { augmentGold, boughtBy } from '../../shared/gold.js';

export const ownsAugment = (aug) => !augmentGold(aug) || skeletonKeyOpen() || boughtBy(myProgress(), 'augments').includes(aug.id);

export const SHOP_TIERS = ['rare', 'epic', 'legendary'];

// Every augment for sale with its price and look, in the order the shop shows them.
export const augmentsForSale = () => Object.values(AUGMENTS)
  .filter((aug) => augmentGold(aug) && !aug.bossExclusive)
  .map((aug) => ({ aug, price: augmentGold(aug), ...(AUGMENT_LOOKS.get(aug.id) || { art: 'Field Upgrade', stats: [], order: 999 }) }))
  .sort((a, b) => a.order - b.order);
