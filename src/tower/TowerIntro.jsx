// src/tower/TowerIntro.jsx
// Intro exposition screen for Tower of Shattered Champions

import React from 'react';
import { RunScreen, RunPanel, RunActions, RunButton } from '../components/RunParts.jsx';

const introLines = [
  'Welcome, adventurer, to Brimstone Valley. This world has been a long-standing passion project of mine—an idea I carried for years but could never fully bring to life until the rise of AI tools made it possible to code, illustrate, and finally shape the game into something I’m proud to share. It means a great deal to welcome you, and anyone who loves classic strategy RPGs and competitive gaming, into this universe.',
  'The Tower of Shattered Champions stands as the ultimate challenge—the true end-game of Brimstone Valley. To experience it in the spirit it was designed, I encourage you to dive in without guides, walkthroughs, or outside help until you feel you’ve exhausted every strategy you can muster. The Tower is meant to test your creativity, your adaptability, and your ability to forge a team capable of overcoming brutal bosses, unforgiving set-piece battles, and the occasional chaos of pure randomness.',
  'My hope is that, by the time you reach the summit, you’ll feel the same sense of triumph I used to chase in the strategy RPGs I grew up with—the ones that hid some outrageously difficult dungeon or boss that demanded hours of experimentation, grinding, and stubborn determination before victory finally came. I want this end-game to challenge you, but also to empower you, giving you the freedom to craft clever, unexpected solutions within the system I’ve built.',
  'Above all, I hope you enjoy the journey—and the hard-won satisfaction that comes with conquering a truly formidable challenge.'
];

export default function TowerIntro({ onBegin, onBack }) {
  return (
    <RunScreen mode="tower" title="Tower of Shattered Champions" onExit={onBack}>
      <RunPanel className="run-panel--wide">
        {introLines.map((line, idx) => <p key={idx} className="run-text run-text--left">{line}</p>)}
      </RunPanel>
      <RunActions>
        <RunButton quiet onClick={onBack}>Back</RunButton>
        <RunButton onClick={onBegin}>Begin Ascent</RunButton>
      </RunActions>
    </RunScreen>
  );
}
