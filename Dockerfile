FROM node:20-slim

WORKDIR /app

COPY server/package*.json ./server/
RUN npm --prefix server install --omit=dev

COPY server/server.js server/bettingMode.js server/asyncMatches.js server/monthlyBudget.js server/accounts.js server/friends.js server/ratings.js server/moderation.js server/bugReports.js server/gameReviews.js server/duelClock.js ./server/
COPY shared/heroUnlocks.js shared/gold.js shared/heroQuests.js shared/gameLogic.js shared/statePatch.js shared/protocol.js shared/gameStats.js shared/achievements.js shared/maps.js shared/mapSetup.js shared/dailyChallenges.js shared/challenge.js ./shared/
COPY src/battleEngine.js src/targeting.js src/spell.js src/spells.js src/effects.js src/heroes.js ./src/
COPY src/tower/augments.js ./src/tower/
COPY src/trial/trialHeroes.js ./src/trial/
COPY src/challenge/burnHero.js ./src/challenge/
COPY src/ai/easyAIPlusAI.js src/ai/easyAI.js src/ai/mediumAI.js src/ai/effectValue.js src/ai/effectEvaluationOverrides.js ./src/ai/
COPY src/ai/training/easyAIPlusTeacher.js ./src/ai/training/

EXPOSE 3002

CMD ["node", "server/server.js"]