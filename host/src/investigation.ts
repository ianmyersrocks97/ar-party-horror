import { randomInt, randomUUID } from 'node:crypto';

type Card = { lit: boolean; watched: boolean; moved: boolean };
type Step = 1 | 2;
type Option = { id: string; label: string };
type Answer = { choice: string; correct: boolean };
type Trial = { caseId: string; cards: Card[]; options: Option[]; answer?: Answer };
type Notebook = Partial<Record<Step, Trial>>;

export type InvestigationView = {
  caseId: string;
  step: Step;
  mode: 'question' | 'result' | 'recap';
  title: string;
  prompt: string;
  cards: Card[];
  options: Option[];
  choice?: string;
  correct?: boolean;
  feedback?: string;
};

// Authored reconstructions only. Nothing here attributes an action to a live player.
const evidence: Card[] = [
  { lit: true, watched: true, moved: false },
  { lit: false, watched: true, moved: false },
  { lit: true, watched: false, moved: false },
  { lit: false, watched: false, moved: true },
];

// Each of the four settings selects a bit in a candidate truth table.
function moves(rule: number, lit: boolean, watched: boolean): boolean {
  const setting = Number(!lit) + 2 * Number(!watched);
  return (rule & (1 << setting)) !== 0;
}

/** Fail closed for ambiguous, incomplete or contradictory evidence. */
export function solveInvestigation(cards: readonly Card[]): number | undefined {
  let solution: number | undefined;
  for (let rule = 0; rule < 16; rule++) {
    if (!cards.every(c => moves(rule, c.lit, c.watched) === c.moved)) continue;
    if (solution !== undefined) return undefined;
    solution = rule;
  }
  return solution;
}

const rule = solveInvestigation(evidence);
const deductions = [
  { id: 'a', label: 'Candle out alone', rule: 0b1010 },
  { id: 'b', label: 'Candle out AND unseen', rule: 0b1000 },
  { id: 'c', label: 'Unseen alone', rule: 0b1100 },
];

// A missed or skipped deduction gets a second chance with the free candle.
function predictions(solved: boolean) {
  return solved
    ? [{ id: 'a', label: 'Keep one camera on it', lit: false, watched: true },
       { id: 'b', label: 'Turn all cameras away', lit: false, watched: false }]
    : [{ id: 'b', label: 'Snuff the candle', lit: false, watched: false },
       { id: 'a', label: 'Keep the candle lit', lit: true, watched: false }];
}

const stories = {
  doll: {
    1: {
      title: 'The porcelain doll', prop: 'doll',
      skip: 'The spare candle is lit. The doll stays on its shelf.',
      hit: 'One camera stays on the doll. The flame dies. The doll stays put.',
      miss: 'Replay: no flame, no cameras. The doll slips from its shelf to the stairs.',
    },
    2: {
      title: 'The wooden lamb', prop: 'lamb',
      skip: 'The spare candle keeps the wooden lamb in its cradle.',
      hit: 'The lamb stays in its cradle. The scratching under the bed stops.',
      miss: 'In the dark, unseen, the lamb slips away. Only hoofprints remain.',
    },
  },
  alternate: {
    1: {
      title: 'The stitched crow', prop: 'crow',
      skip: 'The spare candle keeps the crow on its perch.',
      hit: 'The flame dies. One camera holds the crow still. Its beak clicks shut.',
      miss: 'Replay: no flame, no cameras. The crow lands on the scarecrow’s arm.',
    },
    2: {
      title: 'The straw bride', prop: 'bride',
      skip: 'The spare candle holds the straw bride at the gate.',
      hit: 'The bride stays at the gate. A ring of straw unravels.',
      miss: 'In the dark, unseen, the bride vanishes. Straw spills from the keyhole.',
    },
  },
};

function shuffled<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
  }
  return copy;
}

function stepFor(phase: string): Step | undefined {
  if (phase === 'BREATHER_1' || phase === 'R2') return 1;
  if (phase === 'BREATHER_2' || phase === 'R3') return 2;
  return undefined;
}

/** One instance per haunt. Only serialize view() for the authenticated seat. */
export class Investigation {
  private readonly notebooks = new Map<string, Notebook>();

  constructor(private readonly variant: keyof typeof stories = 'doll') {}

  forget(playerId: string): void {
    this.notebooks.delete(playerId);
  }

  view(playerId: string, phase: string): InvestigationView | undefined {
    const step = stepFor(phase);
    if (!step || rule !== 0b1000) return undefined;
    const book: Notebook = this.notebooks.get(playerId) ?? {};
    this.notebooks.set(playerId, book);
    const solved = book[1]?.answer?.correct === true;
    const trial = book[step] ??= {
      caseId: randomUUID(), cards: shuffled(evidence),
      options: shuffled((step === 1 ? deductions : predictions(solved)).map(({ id, label }) => ({ id, label }))),
    };
    const { caseId, answer } = trial;
    const { title, prop, skip, hit, miss } = stories[this.variant][step];
    const outcome = !answer ? skip : answer.correct ? hit : miss;
    if (phase === 'R2' || phase === 'R3') {
      return { caseId, step, title, mode: 'recap', prompt: 'Reconstruction',
        cards: [], options: [], ...answer, feedback: outcome };
    }

    const prompt = step === 1 ? `When can the ${prop} move?`
      : solved ? `Same rule. The flame dies. What keeps the ${prop} still?`
      : `Same rule. No camera sees the ${prop}. What keeps it still?`;
    // Recall only after a demonstrated deduction. Keep a fair path after a skip or miss.
    const recall = step === 2 && solved && !answer;
    const base = { caseId, step, title, prompt, cards: recall ? [] : trial.cards.map(c => ({ ...c })) } as const;
    if (!answer) return { ...base, mode: 'question', options: trial.options.map(o => ({ ...o })) };
    const feedback = (answer.correct ? 'Correct. ' : 'Look again. ') +
      'It moves only in darkness with no camera watching. ' + outcome;
    return { ...base, mode: 'result', options: [], ...answer, feedback };
  }

  answer(playerId: string, phase: string, caseId: string, choice: string): boolean {
    const step = stepFor(phase);
    if (!step || rule !== 0b1000) return false;
    const book = this.notebooks.get(playerId);
    const trial = book?.[step];
    if (!book || !trial || trial.caseId !== caseId) return false;
    if (trial.answer) return trial.answer.choice === choice;
    if (phase === 'R2' || phase === 'R3') return false;
    const options = step === 1 ? deductions : predictions(book[1]?.answer?.correct === true);
    const option = options.find(o => o.id === choice);
    if (!option) return false;
    const correct = 'rule' in option ? option.rule === rule : !moves(rule, option.lit, option.watched);
    trial.answer = { choice, correct };
    return true;
  }
}
