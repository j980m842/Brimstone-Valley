/**
 * AI Module - Central export for all AI difficulty levels
 */

import * as superEasyAI from './superEasyAI.js';
import * as easyAI from './easyAI.js';
import * as easyAIPlusAI from './easyAIPlusAI.js';
import * as mediumAI from './mediumAI.js';
import * as neuralAI from './neuralAI.js';
import * as hardAI from './hardAI.js';
import * as extraHardAI from './extraHardAI.js';
import { computerById } from './computers.js';

/**
 * Get the AI module for a specific difficulty
 * @param {string} difficulty - Player-selectable difficulty, or internal 'easy-plus'
 * @returns {Object} AI module with decision-making functions
 */
export const getAI = (difficulty) => {
  switch (difficulty) {
    case 'super-easy':
      return superEasyAI;
    case 'easy':
      return easyAI;
    case 'easy-plus':
      return easyAIPlusAI;
    case 'medium':
      return mediumAI;
    case 'hard':
      return hardAI;
    case 'extra-hard':
      return computerById('cpu6').ai;
    case 'cpu1':
    case 'cpu4':
    case 'cpu5':
    case 'cpu6':
    case 'cpu7':
    case 'cpu8':
    case 'cpu9':
    case 'cpu10':
    case 'cpu11':
    case 'seer':
    case 'floren':
    case 'cpu12':
      return computerById(difficulty).ai;
    default:
      return superEasyAI;
  }
};

export { superEasyAI, easyAI, easyAIPlusAI, mediumAI, neuralAI, hardAI, extraHardAI };
