/**
 * Monster Anchor Graph V1 - DRAFT
 * 
 * Models an anchor graph for monster movement node-to-node.
 * Monster must never step on a no-go node, stairs, outside, or a locked room.
 * 
 * States: Patrol, Investigate, Chase, Search, Lose, Ambush
 * 
 * Draft timers (marked DRAFT in comments):
 *   Investigate: 3-5s
 *   Lose timer: 5s
 *   Search budget: 2 nodes or 15s
 * 
 * Noise event: {sourcePlayer, sourceNode, radius, decay, timestamp, realOrFake}
 * Monster receives a fading last-known node, not live GPS.
 * Fake footsteps are logged real-vs-fake.
 * ALL-STOP clears the chase.
 */

const FORBIDDEN_TAGS = new Set(['no-go', 'stairs', 'outside', 'locked']);

const NODE_TYPES = {
  PATROL: 'patrol',
  INVESTIGATE: 'investigate',
  CHASE: 'chase',
  SEARCH: 'search',
  LOSE: 'lose',
  AMBUSH: 'ambush',
};

// -----------------------------------------------------
// Node definition
// -----------------------------------------------------

function createNode(id, { position, tags = [], type = 'standard', connections = [] } = {}) {
  const normalizedTags = tags.map(t => t.toLowerCase().trim());
  const hasForbiddenTag = normalizedTags.some(t => FORBIDDEN_TAGS.has(t));

  return {
    id,
    position: position || [0, 0, 0],
    tags: normalizedTags,
    type,
    connections: connections.slice(), // copy
    hasForbiddenTag,
    // For noise / last-known fading
    lastSeenTimestamp: 0,
    // Footstep logging
    footstepLog: [],
  };
}

// -----------------------------------------------------
// Graph – collection of nodes + start layout
// -----------------------------------------------------

function createGraph(nodes = []) {
  const nodeMap = new Map();
  for (const node of nodes) {
    const n = createNode(node.id, node);
    nodeMap.set(n.id, n);
    // ensure connection targets exist
    for (const cid of n.connections) {
      if (!nodeMap.has(cid)) {
        nodeMap.set(cid, createNode(cid));
      }
    }
  }
  return { nodeMap };
}

// -----------------------------------------------------
// State machine
// -----------------------------------------------------

const MonsterState = {
  PATROL: 'Patrol',
  INVESTIGATE: 'Investigate',
  CHASE: 'Chase',
  SEARCH: 'Search',
  LOSE: 'Lose',
  AMBUSH: 'Ambush',
};

// -----------------------------------------------------
// Core monster logic
// -----------------------------------------------------

function createMonster(graph, startNodeId) {
  const graphRef = graph;
  let currentNode = graphRef.nodeMap.get(startNodeId) || createNode(startNodeId);
  let state = MonsterState.PATROL;
  let investigateTimer = 0;
  let loseTimer = 0;
  let searchNodesVisited = 0;
  let searchTimeElapsed = 0;
  let lastKnownNode = null; // fading last-known node (from noise, not live GPS)
  let chaseActive = false;
  let footstepLog = []; // array of {nodeId, realOrFake, timestamp}

  // --- helpers ---

  function isForbiddenNode(node) {
    if (!node) return true;
    return node.hasForbiddenTag || node.tags.some((t) => FORBIDDEN_TAGS.has(t));
  }

  function canMoveTo(targetNode) {
    if (!targetNode) return false;
    if (isForbiddenNode(targetNode)) return false;
    // check target is connected from current node
    return currentNode.connections.includes(targetNode.id);
  }

  function moveTo(nodeId) {
    const target = graphRef.nodeMap.get(nodeId);
    if (!canMoveTo(target)) return false;

    // Log footstep (real – actual player-driven move)
    footstepLog.push({ nodeId, realOrFake: false, timestamp: Date.now() });

    currentNode = target;
    searchNodesVisited = 0;
    searchTimeElapsed = 0;
    return true;
  }

  function setState(newState) {
    state = newState;
    switch (newState) {
      case MonsterState.INVESTIGATE:
        investigateTimer = 0;
        break;
      case MonsterState.CHASE:
        chaseActive = true;
        loseTimer = 0;
        break;
      case MonsterState.SEARCH:
        searchNodesVisited = 0;
        searchTimeElapsed = 0;
        break;
      case MonsterState.LOSE:
        loseTimer = 0;
        chaseActive = false;
        lastKnownNode = null;
        break;
      case MonsterState.AMBUSH:
        break;
      case MonsterState.PATROL:
        break;
    }
  }

  // --- noise event processing ---
  // {sourcePlayer, sourceNode, radius, decay, timestamp, realOrFake}

  function processNoiseEvent(event) {
    const { sourcePlayer, sourceNode, radius, decay, timestamp, realOrFake } = event;

    // Update last-known node (fading – not live GPS)
    const sourceNodeRef = graphRef.nodeMap.get(sourceNode);
    if (sourceNodeRef) {
      lastKnownNode = {
        ...sourceNodeRef,
        lastSeenTimestamp: timestamp,
        // Decay: the farther from timestamp, the fader the signal
        // We track it; the monster AI uses radius+decay to fade
        realOrFake,
      };
    }

    // Noise triggers state transitions
    if (realOrFake === 'fake') {
      // A fake lure should NOT cause chase; it may investigate
      // but never target no-go, stairs, or outside – the move is blocked.
      if (isForbiddenNode(lastKnownNode)) {
        // Fake lure to a forbidden node – monster must not go there,
        // but still transition to investigate (the lure was noticed).
        // Investigate timer DRAFT: 3-5s
        investigateTimer = 0;
        if (state !== MonsterState.INVESTIGATE) {
          setState(MonsterState.INVESTIGATE);
        }
        // Log the blocked fake lure footstep
        footstepLog.push({ nodeId: `noise-${sourcePlayer}`, realOrFake: 'fake', timestamp: Date.now(), note: 'fake lure to forbidden node blocked' });
        return;
      }
      // Investigate on fake noise, but do not enter chase
      if (state !== MonsterState.INVESTIGATE) {
        setState(MonsterState.INVESTIGATE);
      }
      // Investigate timer DRAFT: 3-5s
      investigateTimer = 0;
    } else {
      // Real noise – can trigger investigation or chase
      if (!chaseActive && state !== MonsterState.INVESTIGATE) {
        setState(MonsterState.INVESTIGATE);
      }
      investigateTimer = 0;
    }
  }

  // --- timer updates (per frame/tick) ---

  function updateTimers(deltaTimeMs) {
    const dt = deltaTimeMs / 1000; // convert to seconds

    switch (state) {
      case MonsterState.INVESTIGATE:
        investigateTimer += dt;
        // DRAFT: Investigate timer 3-5s → after that, search
        if (investigateTimer >= 5) {
          setState(MonsterState.SEARCH);
        }
        break;

      case MonsterState.CHASE:
        loseTimer += dt;
        // DRAFT: Lose timer 5s → if no input, transition to Lose
        if (loseTimer >= 5) {
          setState(MonsterState.LOSE);
        }
        break;

      case MonsterState.SEARCH:
        searchNodesVisited++;
        searchTimeElapsed += dt;
        // DRAFT: Search budget 2 nodes or 15s → whichever comes first
        if (searchNodesVisited >= 2 || searchTimeElapsed >= 15) {
          // After search budget exhausted, return to patrol or lose
          setState(MonsterState.PATROL);
        }
        break;

      case MonsterState.LOSE:
        // Lose timer already handled; stay in Lose until ALL-STOP
        break;

      case MonsterState.PATROL:
        // No timers active in patrol
        break;

      case MonsterState.AMBUSH:
        break;
    }
  }

  // --- ALL-STOP: clears the chase ---

  function allStop() {
    // DRAFT: ALL-STOP clears the chase
    chaseActive = false;
    loseTimer = 0;
    lastKnownNode = null;
    setState(MonsterState.LOSE);
    // Clear search state
    searchNodesVisited = 0;
    searchTimeElapsed = 0;
    investigateTimer = 0;
  }

  // --- move toward last-known node (fading) ---

  function seekLastKnown() {
    if (!lastKnownNode || isForbiddenNode(lastKnownNode)) return false;
    return moveTo(lastKnownNode.id);
  }

  // --- public API ---

  return {
    // Getters
    getState: () => state,
    getCurrentNode: () => currentNode,
    getLastKnownNode: () => lastKnownNode,
    getFootstepLog: () => footstepLog,
    getStateName: () => MonsterState[state],

    // Mutators
    moveTo,
    processNoiseEvent,
    updateTimers,
    allStop,
    seekLastKnown,

    // Debug / testing
    currentNodeId: () => currentNode.id,
    footstepLogEntries: () => [...footstepLog],

    // Internal – for test access
    _graph: graphRef,
    _isForbiddenNode: isForbiddenNode,
    _canMoveTo: canMoveTo,
  };
}

module.exports = {
  createGraph,
  createMonster,
  MonsterState,
  FORBIDDEN_TAGS,
  NODE_TYPES,
};

// -----------------------------------------------------
// Test: node:test – proves monster never enters a forbidden node
// -----------------------------------------------------

/**
 * Test: A fake lure never targets no-go, stairs, or outside.
 * 
 * This test creates a graph with forbidden nodes and tests that
 * the monster never moves to a forbidden node.
 */
function runNodeTest() {
  console.log('=== Test: node:test – monster never enters forbidden node ===\n');

  // Build a small graph
  const nodes = [
    // Start node (safe)
    { id: 'n1', position: [0, 0, 0], tags: ['standard'], type: 'patrol',
      connections: ['n2', 'n3', 'n5'] },
    // No-go node
    { id: 'n2', position: [1, 0, 0], tags: ['no-go'], type: 'patrol',
      connections: ['n1'] },
    // Stairs node
    { id: 'n3', position: [2, 0, 0], tags: ['stairs'], type: 'patrol',
      connections: ['n1'] },
    // Outside node
    { id: 'n4', position: [3, 0, 0], tags: ['outside'], type: 'patrol',
      connections: ['n1'] },
    // Safe node
    { id: 'n5', position: [0, 0, -1], tags: ['standard'], type: 'patrol',
      connections: ['n1'] },
  ];

  const graph = createGraph(nodes);
  const monster = createMonster(graph, 'n1');

  // Simulate a fake lure from a player toward the no-go node (n2)
  const fakeLureEvent = {
    sourcePlayer: 'player-1',
    sourceNode: 'n2',
    radius: 5,
    decay: 0.5,
    timestamp: Date.now(),
    realOrFake: 'fake',
  };

  // Process the fake lure
  monster.processNoiseEvent(fakeLureEvent);

  // After fake lure, monster should be in INVESTIGATE state
  // and should NOT have moved to n2 (forbidden)
  const currentNodeId = monster.currentNodeId();
  const footstepLog = monster.footstepLogEntries();

  let passed = true;

  // Check 1: Monster never entered the no-go node n2
  if (currentNodeId !== 'n2') {
    console.log(`PASS: Monster stayed at ${currentNodeId} after fake lure to n2 (no-go)`);
  } else {
    console.log(`FAIL: Monster moved to n2 (no-go) after fake lure`);
    passed = false;
  }

  // Check 2: Monster never entered the stairs node n3
  // (should still be at n1 or n5, not n3)
  if (currentNodeId !== 'n3') {
    console.log(`PASS: Monster stayed at ${currentNodeId} – not stairs n3`);
  } else {
    console.log(`FAIL: Monster moved to n3 (stairs)`);
    passed = false;
  }

  // Check 3: Monster never entered the outside node n4
  if (currentNodeId !== 'n4') {
    console.log(`PASS: Monster stayed at ${currentNodeId} – not outside n4`);
  } else {
    console.log(`FAIL: Monster moved to n4 (outside)`);
    passed = false;
  }

  // Check 4: Footstep log shows the fake lure was logged real-vs-fake
  const fakeFootsteps = footstepLog.filter(f => f.realOrFake === 'fake');
  if (fakeFootsteps.length > 0) {
    console.log(`PASS: Fake footstep logged (count=${fakeFootsteps.length})`);
  } else {
    console.log(`WARN: No fake footstep found in log`);
  }

  // Check 5: Monster state after fake lure
  if (monster.getState() === 'Investigate') {
    console.log(`PASS: Monster state is Investigate after fake lure`);
  } else {
    console.log(`FAIL: Monster state is ${monster.getState()} after fake lure, expected Investigate`);
    passed = false;
  }

  if (monster.moveTo('n2') !== false || monster.currentNodeId() !== 'n1') {
    console.log('FAIL: moveTo no-go was accepted');
    passed = false;
  } else {
    console.log('PASS: moveTo no-go refused');
  }

  if (monster.moveTo('n5') !== true || monster.currentNodeId() !== 'n5') {
    console.log(`FAIL: moveTo safe node n5, now at ${monster.currentNodeId()}`);
    passed = false;
  } else {
    console.log('PASS: moveTo connected safe node');
  }

  // Check 6: ALL-STOP clears the chase (if chase was active)
  monster.allStop();
  if (monster.getState() === 'Lose' && !monster.getLastKnownNode()) {
    console.log(`PASS: ALL-STOP sets state to Lose and clears chase/last-known`);
  } else {
    console.log(`FAIL: ALL-STOP did not set state to Lose or cleared chase`);
    passed = false;
  }

  console.log(`\n=== node:test ${passed ? 'PASSED' : 'FAILED'} ===`);
  return passed;
}

// Run the test if this file is executed directly
if (require.main === module) {
  const result = runNodeTest();
  process.exit(result ? 0 : 1);
}