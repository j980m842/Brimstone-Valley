import React, { useEffect, useMemo, useState } from 'react';
import { HEROES } from '../heroes.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick, HOLD_HINT } from '../components/RunParts.jsx';

function getHeroById(heroId) {
  return HEROES.find(hero => hero.id === heroId) || null;
}

function describeAugments(entry) {
  const count = Array.isArray(entry?.augments) ? entry.augments.length : 0;
  if (count <= 0) return 'No relics attached';
  if (count === 1) return '1 relic will transfer';
  return `${count} relics will transfer`;
}

export default function StoryRosterTransition({ runState, event, onConfirm, onBack }) {
  const options = useMemo(() => {
    if (!event) return [];

    if (event.mode === 'choose_incoming') {
      return (event.incomingChoices || [])
        .map(heroId => getHeroById(heroId))
        .filter(Boolean)
        .map(hero => ({ heroId: hero.id, hero }));
    }

    if (event.mode === 'choose_outgoing') {
      const blocked = new Set(event.excludedOutgoingHeroIds || []);
      return (runState?.selectedHeroes || [])
        .filter(entry => entry?.heroId && entry.heroId !== event.incomingHeroId && !blocked.has(entry.heroId))
        .map(entry => ({ heroId: entry.heroId, hero: getHeroById(entry.heroId), entry }))
        .filter(option => option.hero);
    }

    return [];
  }, [event, runState]);

  const [selectedHeroId, setSelectedHeroId] = useState(options[0]?.heroId || null);

  useEffect(() => {
    setSelectedHeroId(options[0]?.heroId || null);
  }, [event?.id, options]);

  if (!event) return null;

  const focusHeroId = event.mode === 'choose_incoming' ? event.outgoingHeroId : event.incomingHeroId;
  const focusHero = getHeroById(focusHeroId);
  const focusEntry = (runState?.selectedHeroes || []).find(entry => entry?.heroId === focusHeroId) || null;
  const canConfirm = !!selectedHeroId;

  return (
    <RunScreen mode="hunt" title={event.title} lead={event.subtitle} onExit={onBack}>
      <RunPanel title={event.mode === 'choose_incoming' ? 'Leaving' : 'Returning'}>
        <HeroRow><HeroPick hero={focusHero} augments={focusEntry?.augments} /></HeroRow>
        <p className="run-text">
          {event.mode === 'choose_incoming'
            ? `${focusHero?.name || 'This hero'} is leaving the expedition. The replacement takes over the same roster slot, and ${describeAugments(focusEntry).replace(/^No/, 'no')}.`
            : `${focusHero?.name || 'This hero'} is asking to return to the expedition. Choose who steps aside, and ${focusHero?.name || 'the returning hero'} will inherit that hero's relics and position.`}
        </p>
      </RunPanel>

      <RunPanel title={event.mode === 'choose_incoming' ? 'Choose a Replacement' : 'Who leaves the team?'}>
        {event.helper ? <div className="run-note">{event.helper}</div> : null}
        <HeroRow>
          {options.map(option => (
            <HeroPick key={option.heroId} hero={option.hero} augments={option.entry?.augments} picked={selectedHeroId === option.heroId} tag={event.mode === 'choose_incoming' ? null : describeAugments(option.entry)} onClick={() => setSelectedHeroId(option.heroId)} />
          ))}
        </HeroRow>
        <div className="run-note">
          {event.mode === 'choose_incoming' ? '' : 'Lancer is protected from replacement in this scene. Your choice is permanent until another story event changes the roster. '}{HOLD_HINT}
        </div>
      </RunPanel>

      <RunActions>
        <RunButton quiet onClick={onBack}>Back</RunButton>
        <RunButton disabled={!canConfirm} onClick={() => onConfirm && onConfirm(selectedHeroId)}>Confirm Change</RunButton>
      </RunActions>
    </RunScreen>
  );
}
