import { tickCeo, PILE_TABLE } from "./tickCeo.js";
import { strict as assert } from "node:assert";

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL: ${name} - ${e.message}`);
  }
}

// Test 1: Basic fixture with new pile rules
// Pile table: COM-18=3, COM-17=6, COM-20=9
// Even minutes steal, odd minutes don't. Interest on minute 5.
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 30, moneyItem: "COM-17" },
    { id: "p2", heldMoney: 15, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  let minute5 = null;
  for (let minute = 1; minute <= 5; minute++) {
    const result = tickCeo(players, ceoId, minute);
    if (minute === 5) minute5 = result;
  }

  const ceo = players.find((p) => p.id === ceoId);
  const p1 = players.find((p) => p.id === "p1");
  const p2 = players.find((p) => p.id === "p2");

  // Minute 1: odd, no steal
  // Minute 2: p1-=6→24, p2-=3→12, CEO+=9
  // Minute 3: odd, no steal
  // Minute 4: p1-=6→18, p2-=3→9, CEO+=9
  // Minute 5: odd, no steal, interest = 0.2*(18+9+18)=9
  assert.strictEqual(ceo.heldMoney, 27, `CEO heldMoney expected 27, got ${ceo.heldMoney}`);
  assert.strictEqual(p1.heldMoney, 18, `p1 heldMoney expected 18, got ${p1.heldMoney}`);
  assert.strictEqual(p2.heldMoney, 9, `p2 heldMoney expected 9, got ${p2.heldMoney}`);
  assert.strictEqual(minute5.interest, 9, `minute 5 interest expected 9, got ${minute5.interest}`);
  assert.strictEqual(minute5.stolen, 0, `minute 5 stolen expected 0 (odd minute), got ${minute5.stolen}`);
  passed++;
  console.log(`PASS: Basic fixture with new pile rules`);
}

// Test 2: Player with playing=false is unchanged and not in pool
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: "COM-17" },
    { id: "p1", heldMoney: 100, moneyItem: "COM-18", playing: false },
    { id: "p2", heldMoney: 15, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  // Minute 1 (odd, no steal anyway)
  tickCeo(players, ceoId, 1);

  const ceo = players.find((p) => p.id === ceoId);
  const p1 = players.find((p) => p.id === "p1");
  const p2 = players.find((p) => p.id === "p2");

  assert.strictEqual(p1.heldMoney, 100, `p1 with playing:false expected 100, got ${p1.heldMoney}`);
  assert.strictEqual(ceo.heldMoney, 0, `CEO expected 0, got ${ceo.heldMoney}`);
  assert.strictEqual(p2.heldMoney, 15, `p2 expected 15, got ${p2.heldMoney}`);
  passed++;
  console.log(`PASS: Player with playing=false unchanged`);
}

// Test 3: COM-19 Credit Card is debt, not a pile - not stolen from
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 50, moneyItem: "COM-19" },
    { id: "p2", heldMoney: 40, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  // Minute 2 (even, should steal from p2 only)
  tickCeo(players, ceoId, 2);

  const ceo = players.find((p) => p.id === ceoId);
  const p1 = players.find((p) => p.id === "p1");
  const p2 = players.find((p) => p.id === "p2");

  assert.strictEqual(p1.heldMoney, 50, `p1 with COM-19 expected 50, got ${p1.heldMoney}`);
  assert.strictEqual(p2.heldMoney, 37, `p2 expected 37 (40-3), got ${p2.heldMoney}`);
  assert.strictEqual(ceo.heldMoney, 3, `CEO expected 3 from p2, got ${ceo.heldMoney}`);
  passed++;
  console.log(`PASS: COM-19 debt not stolen from`);
}

// Test 4: A player with no money item is not stolen from
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 50, moneyItem: null },
    { id: "p2", heldMoney: 40, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  // Minute 2 (even, should steal from p2 only)
  tickCeo(players, ceoId, 2);

  const ceo = players.find((p) => p.id === ceoId);
  const p1 = players.find((p) => p.id === "p1");
  const p2 = players.find((p) => p.id === "p2");

  assert.strictEqual(p1.heldMoney, 50, `p1 with no moneyItem expected 50, got ${p1.heldMoney}`);
  assert.strictEqual(p2.heldMoney, 37, `p2 expected 37 (40-3), got ${p2.heldMoney}`);
  assert.strictEqual(ceo.heldMoney, 3, `CEO expected 3 from p2, got ${ceo.heldMoney}`);
  passed++;
  console.log(`PASS: Player with no money item not stolen from`);
}

// Test 5: minute < 1 does nothing
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: "COM-17" },
    { id: "p1", heldMoney: 50, moneyItem: "COM-18" },
    { id: "p2", heldMoney: 40, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  const result0 = tickCeo(players, ceoId, 0);
  const resultNeg = tickCeo(players, ceoId, -1);

  assert.strictEqual(result0.stolen, 0, `stolen expected 0 for minute 0, got ${result0.stolen}`);
  assert.strictEqual(result0.interest, 0, `interest expected 0 for minute 0, got ${result0.interest}`);
  assert.strictEqual(resultNeg.stolen, 0, `stolen expected 0 for minute -1, got ${resultNeg.stolen}`);
  assert.strictEqual(resultNeg.interest, 0, `interest expected 0 for minute -1, got ${resultNeg.interest}`);

  assert.strictEqual(players[1].heldMoney, 50, `p1 expected 50 unchanged, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 40, `p2 expected 40 unchanged, got ${players[2].heldMoney}`);
  passed++;
  console.log(`PASS: minute < 1 does nothing`);
}

// Test 6: Even minutes steal, odd minutes do not
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 30, moneyItem: "COM-17" },
    { id: "p2", heldMoney: 15, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  // Minute 1 (odd): no steal
  tickCeo(players, ceoId, 1);
  assert.strictEqual(players[1].heldMoney, 30, `p1 minute 1 expected 30, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 15, `p2 minute 1 expected 15, got ${players[2].heldMoney}`);

  // Minute 2 (even): steal
  tickCeo(players, ceoId, 2);
  // p1-=6→24, p2-=3→12, CEO+=9
  assert.strictEqual(players[1].heldMoney, 24, `p1 minute 2 expected 24, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 12, `p2 minute 2 expected 12, got ${players[2].heldMoney}`);

  // Minute 3 (odd): no steal
  tickCeo(players, ceoId, 3);
  assert.strictEqual(players[1].heldMoney, 24, `p1 minute 3 expected 24, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 12, `p2 minute 3 expected 12, got ${players[2].heldMoney}`);

  // Minute 4 (even): steal again
  tickCeo(players, ceoId, 4);
  // p1-=6→18, p2-=3→9, CEO+=9 (total CEO=18)
  assert.strictEqual(players[1].heldMoney, 18, `p1 minute 4 expected 18, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 9, `p2 minute 4 expected 9, got ${players[2].heldMoney}`);
  passed++;
  console.log(`PASS: Even minutes steal, odd minutes do not`);
}

// Test 7: Minute 5 pays interest and does not steal
{
  const players2 = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 30, moneyItem: "COM-17" },
    { id: "p2", heldMoney: 15, moneyItem: "COM-18" },
  ];
  const ceoId2 = "ceo";

  // Minutes 1-4
  tickCeo(players2, ceoId2, 1); // odd
  tickCeo(players2, ceoId2, 2); // p1-=6→24, p2-=3→12, CEO+=9
  tickCeo(players2, ceoId2, 3); // odd
  tickCeo(players2, ceoId2, 4); // p1-=6→18, p2-=3→9, CEO+=9 (CEO=18)

  // Minute 5: interest only
  const m5 = tickCeo(players2, ceoId2, 5);
  
  // After interest: totalMoney = p1(18) + p2(9) + CEO(18) = 45, interest = 9
  // CEO after interest: 18 + 9 = 27
  assert.strictEqual(m5.interest, 9, `minute 5 interest expected 9, got ${m5.interest}`);
  assert.strictEqual(m5.stolen, 0, `minute 5 stolen expected 0 (odd minute), got ${m5.stolen}`);
  assert.strictEqual(players2[1].heldMoney, 18, `p1 after minute 5 expected 18, got ${players2[1].heldMoney}`);
  assert.strictEqual(players2[2].heldMoney, 9, `p2 after minute 5 expected 9, got ${players2[2].heldMoney}`);
  assert.strictEqual(players2[0].heldMoney, 27, `CEO after minute 5 expected 27, got ${players2[0].heldMoney}`);
  passed++;
  console.log(`PASS: Minute 5 pays interest and does not steal`);
}

// Test 8: Minute 10 does both steal and interest
{
  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "p1", heldMoney: 30, moneyItem: "COM-17" },
    { id: "p2", heldMoney: 15, moneyItem: "COM-18" },
  ];
  const ceoId = "ceo";

  // Minutes 1-9
  // Minute 1: odd, no effect
  tickCeo(players, ceoId, 1);
  // Minute 2: steal, p1-=6→24, p2-=3→12, CEO+=9
  tickCeo(players, ceoId, 2);
  // Minute 3: odd, no effect
  tickCeo(players, ceoId, 3);
  // Minute 4: steal, p1-=6→18, p2-=3→9, CEO+=9 (CEO=18)
  tickCeo(players, ceoId, 4);
  // Minute 5: interest only, totalMoney=18+9+18=45, interest=9, CEO=27
  tickCeo(players, ceoId, 5);
  // Minute 6: steal, p1-=6→12, p2-=3→6, CEO+=9 (CEO=36)
  tickCeo(players, ceoId, 6);
  // Minute 7: odd, no effect
  tickCeo(players, ceoId, 7);
  // Minute 8: steal, p1-=6→6, p2-=3→3, CEO+=9 (CEO=45)
  tickCeo(players, ceoId, 8);
  // Minute 9: odd, no effect
  tickCeo(players, ceoId, 9);

  // Minute 10: both steal and interest
  // After steal on minute 10: p1 has 6, p2 has 3, both can pay their piles
  // p1-=6→0, p2-=3→0, CEO+=9 (CEO=54)
  // After interest: totalMoney = p1(0) + p2(0) + CEO(54) = 54, interest = 0.2*54 = 10.8
  
  // Minute 10: both steal and interest
  // After mins 1-9: p1=6, p2=3, CEO=45 (from the earlier test sequence)
  // Minute 10: steal p1-=6→0, p2-=3→0, CEO+=9→54, then interest: totalMoney=54, interest=10.8, CEO+=10.8→64.8
  const m10 = tickCeo(players, ceoId, 10);
  
  // Verify steal happened (both players lost their full piles)
  assert.strictEqual(players[1].heldMoney, 0, `p1 after minute 10 expected 0, got ${players[1].heldMoney}`);
  assert.strictEqual(players[2].heldMoney, 0, `p2 after minute 10 expected 0, got ${players[2].heldMoney}`);
  // CEO: 45 after mins 1-9 + 9 stolen on minute 10 + 10.8 interest on minute 10 = 64.8
  assert.strictEqual(players[0].heldMoney, 64.8, `CEO after minute 10 expected 64.8, got ${players[0].heldMoney}`);
  // Verify the returned results have both steal and interest
  assert.ok(m10.stolen > 0, `minute 10 should have stolen > 0, got ${m10.stolen}`);
  assert.strictEqual(m10.stolen, 9, `minute 10 stolen expected 9, got ${m10.stolen}`);
  assert.ok(m10.interest > 0, `minute 10 should have interest > 0, got ${m10.interest}`);
  assert.strictEqual(m10.interest, 10.8, `minute 10 interest expected 10.8, got ${m10.interest}`);
  
  passed++;
  console.log(`PASS: Minute 10 does both steal and interest`);
}

// Test 9: COM-20 is 9 coins, and a short pile is not partially taken
{
  assert.deepStrictEqual(PILE_TABLE, { "COM-18": 3, "COM-17": 6, "COM-20": 9 });

  const players = [
    { id: "ceo", heldMoney: 0, moneyItem: null },
    { id: "satchel", heldMoney: 20, moneyItem: "COM-20" },
    { id: "short", heldMoney: 5, moneyItem: "COM-17" },
  ];
  const result = tickCeo(players, "ceo", 2);
  assert.strictEqual(result.stolen, 9);
  assert.strictEqual(players[1].heldMoney, 11);
  assert.strictEqual(players[2].heldMoney, 5);
  assert.strictEqual(players[0].heldMoney, 9);
  passed++;
  console.log(`PASS: COM-20 steals 9 and a short pile is left alone`);
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);