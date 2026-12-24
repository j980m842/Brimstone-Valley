// src/story/StoryMap.jsx
// Map screen for Relic Hunt story mode.

import React from 'react';
import { HEROES } from '../heroes.js';
import { openRunBattle } from '../offline/runBattle.js';
import { storyBattleId } from './storyState.js';
import { RunScreen, RunPanel, RunActions, RunButton, HeroRow, HeroPick } from '../components/RunParts.jsx';

export default function StoryMap({ arc, runState, onStartBattle, onChoosePath, onExit }) {
  if (!arc || !runState) return null;
  const completed = runState.completedNodeIds || [];
  const currentId = runState.currentNodeId;
  const nodes = arc.map?.nodes || [];
  const currentNode = nodes.find(node => node.id === currentId) || null;
  const nodeById = new Map(nodes.map(node => [node.id, node]));
  const reachableNodeIds = new Set();
  const stack = [arc.map?.start].filter(Boolean);

  while (stack.length > 0) {
    const nodeId = stack.pop();
    if (!nodeId || reachableNodeIds.has(nodeId)) continue;
    reachableNodeIds.add(nodeId);

    const node = nodeById.get(nodeId);
    if (!node) continue;

    (node.next || []).forEach(nextId => {
      if (nextId && !reachableNodeIds.has(nextId)) {
        stack.push(nextId);
      }
    });

    (node.choices || []).forEach(choice => {
      if (choice?.next && !reachableNodeIds.has(choice.next)) {
        stack.push(choice.next);
      }
    });
  }

  const currentChoiceTargets = new Set(
    currentNode?.type === 'choice'
      ? (currentNode.choices || []).map(choice => choice.next)
      : []
  );
  const visibleNodes = nodes.filter(node => {
    if (!reachableNodeIds.has(node.id)) return false;
    if (completed.includes(node.id)) return true;
    if (node.id === currentId) return true;
    return currentChoiceTargets.has(node.id);
  });

  const getHero = (id) => HEROES.find(h => h.id === id);

  const battleOpen = !!openRunBattle('hunt', storyBattleId(runState));
  // What to do now comes first; the road behind goes below it.
  const here = visibleNodes.filter(node => !completed.includes(node.id) || node.id === currentId);
  const behind = visibleNodes.filter(node => completed.includes(node.id) && node.id !== currentId);

  return (
    <RunScreen mode="hunt" title={`${arc.name} Expedition`} lead={`${runState.lives} ${runState.lives === 1 ? 'life' : 'lives'} left`} onExit={onExit} exitLabel="Back to Menu">
      {here.map(node => {
        const isCurrent = node.id === currentId;
        return (
          <RunPanel key={node.id} title={node.title} className={isCurrent ? 'run-panel--now' : ''}>
            <p className="run-text" style={{ textAlign: 'center' }}>{node.description}</p>
            {isCurrent && node.type === 'choice' ? (
              <RunActions>
                {(node.choices || []).map(choice => (
                  <RunButton key={choice.id} onClick={() => onChoosePath(choice.next)}>{choice.label}</RunButton>
                ))}
              </RunActions>
            ) : null}
            {isCurrent && node.type !== 'choice' ? <RunButton onClick={() => onStartBattle(node)}>{battleOpen ? 'Resume Battle' : 'Start Battle'}</RunButton> : null}
          </RunPanel>
        );
      })}

      <RunPanel title="Your Party">
        <HeroRow>
          {(runState.selectedHeroes || []).map(entry => <HeroPick key={entry.heroId} hero={getHero(entry.heroId)} augments={entry.augments} />)}
        </HeroRow>
        <div className="run-note">Tap any hero to read their card.</div>
      </RunPanel>

      {behind.length ? (
        <RunPanel title="The Road Behind">
          <div className="run-road">
            {behind.map(node => (
              <div key={node.id} className="run-road-step">
                <b>✓ {node.title}</b>
                <div className="run-note">{node.description}</div>
              </div>
            ))}
          </div>
        </RunPanel>
      ) : null}
    </RunScreen>
  );
}
