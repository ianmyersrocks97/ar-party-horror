'use strict';

/**
 * B2-05 — Host Tools + Lobby (UPDATED)
 * Export the lobby order as an ordered step list with owner, timing label, and exit condition.
 * Timings marked DRAFT stay DRAFT. No Phase 2 systems required.
 * ALL-STOP has no confirm dialog; Reading B is presented not locked.
 */

module.exports = {
  lobbyOrder: [
    {
      name: 'host setup',
      owner: 'host',
      timing: '10 min DRAFT',
      exit: 'host ready',
    },
    {
      name: 'host films the house (Scan)',
      owner: 'host',
      timing: 'Phase 1',
      exit: 'house scanned',
    },
    {
      name: 'phones sign in',
      owner: 'phones',
      timing: 'Phase 0, <30s for 4 phones',
      exit: 'all phones signed in',
    },
    {
      name: 'Belief-first character pick',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'character selected',
    },
    {
      name: 'front-camera/mic opt-in',
      owner: 'phone',
      timing: 'DRAFT',
      exit: 'opt-in complete',
    },
    {
      name: 'T-01–T-12 tutorial jumpscares',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'tutorial complete (T-11 as second ALL-STOP press)',
    },
    {
      name: 'fade S-01–S-10',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'fades complete',
    },
    {
      name: 'genre reveal',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'genre revealed',
    },
    {
      name: 'haunt',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'haunt starts',
    },
    {
      name: 'reel',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'reel complete',
    },
    {
      name: 'shop',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'shop complete',
    },
    {
      name: 'debrief',
      owner: 'host',
      timing: 'DRAFT',
      exit: 'night end',
    },
  ],
};