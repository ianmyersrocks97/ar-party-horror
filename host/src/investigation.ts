import { randomInt, randomUUID } from 'node:crypto';
import { z } from 'zod';
import type { HauntType } from './unified-haunt.js';
import { caseObjects, type Prop } from './case-objects.js';

type Card = { lit: boolean; watched: boolean; moved: boolean };
type Step = 1 | 2;
type Option = { id: string; label: string };
type Answer = { choice: string; correct: boolean };
type Trial = { caseId: string; cards: Card[]; options: Option[]; answer?: Answer; generated?: Challenge };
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

// Authored fallback. Nothing here attributes an action to a live player.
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

// The model can combine conditions and props, never supply text, evidence or a verdict.
const propIndex = z.number().int().min(0).max(3);
export const caseRecipe = z.object({
  cause: z.enum(['both', 'light', 'eye']),
  light: z.enum(['lit', 'dark']), eye: z.enum(['seen', 'unseen']),
  first: propIndex, second: propIndex, retry: z.enum(['light', 'eye']),
}).strict();
export type CaseRecipe = z.infer<typeof caseRecipe>;

export function caseProps(haunt: HauntType) {
  const [first, second] = caseObjects[haunt];
  return { first: first.map(([name]) => name), second: second.map(([name]) => name) };
}

// The reconstruction is separate from combat. Don't reward dropping a light or
// looking away in a haunt where the players must hold that very condition.
export function caseConstraints(haunt: HauntType) {
  const protectLight = ['darkness', 'camazotz', 'deep-one', 'hanged', 'kraken', 'llorona', 'pharaoh', 'star-spawn'].includes(haunt);
  const protectGaze = ['scarecrow', 'golem', 'mech', 'darkness'].includes(haunt);
  return {
    cause: haunt === 'scarecrow' ? ['both', 'eye'] : ['both', 'light', 'eye'],
    light: protectLight ? ['dark'] : ['lit', 'dark'],
    eye: protectGaze ? ['unseen'] : ['seen', 'unseen'],
  };
}

function authoredStory(haunt: HauntType) {
  if (haunt === 'werewolf') return stories.doll;
  if (haunt === 'scarecrow') return stories.alternate;
  const describe = ([prop, motion]: Prop) => ({
    title: `The ${prop}`, prop,
    skip: `A spare candle keeps the ${prop} still.`,
    hit: `The ${prop} stays still.`,
    miss: `In the dark and unseen, the ${prop} ${motion}.`,
  });
  const [first, second] = caseObjects[haunt];
  return { 1: describe(first[0]), 2: describe(second[0]) };
}

export function investigationFor(haunt: HauntType): Investigation {
  return new Investigation(haunt);
}

type Challenge = {
  title: string; prompt: string; labels: string[]; solution: string;
  hit: string; miss: string; skip: string;
};

function compileRecipe(r: CaseRecipe, haunt: HauntType) {
  const lit = r.light === 'lit', watched = r.eye === 'seen';
  const rules = {
    both: (c: Card) => c.lit === lit && c.watched === watched,
    light: (c: Card) => c.lit === lit,
    eye: (c: Card) => c.watched === watched,
  };
  const cards = evidence.map(c => ({ ...c, moved: rules[r.cause](c) }));
  const solved = solveInvestigation(cards);
  if (solved === undefined || !moves(solved, lit, watched)) return;

  // All three hypotheses explain the same positive observation. Only the
  // remaining evidence distinguishes joint causation from either single cause.
  const deduction = [
    { label: `${lit ? 'Lit' : 'Out'} AND ${watched ? 'watched' : 'unseen'}`, test: rules.both },
    { label: lit ? 'Candle lit alone' : 'Candle out alone', test: rules.light },
    { label: watched ? 'Watched alone' : 'Unseen alone', test: rules.eye },
  ].map(({ label, test }) => ({ label, correct: cards.every(c => test(c) === c.moved) }));

  function challenge([prop, motion]: Prop, axis: CaseRecipe['retry'], infer = false): Challenge | undefined {
    // In a single-cause case only the causal variable can stop the object.
    // Vary the irrelevant condition between the recall and retry branches.
    const changeLight = r.cause === 'light' || (r.cause === 'both' && axis === 'light');
    const flame = r.cause === 'eye' && axis === 'light' ? !lit : lit;
    const camera = r.cause === 'light' && axis === 'eye' ? !watched : watched;
    const fixed = changeLight ? (camera ? 'A camera watches.' : 'No camera watches.')
      : (flame ? 'The candle is lit.' : 'The candle is out.');
    const choices = infer ? deduction : [true, false].map(on => ({
      label: changeLight ? (on ? 'Light the candle' : 'Snuff the candle')
        : (on ? 'Aim a camera at it' : 'Turn cameras away'),
      correct: !moves(solved!, changeLight ? on : flame, changeLight ? camera : on),
    }));
    const answers = choices.filter(c => c.correct);
    const labels = choices.map(c => c.label);
    if (answers.length !== 1 || new Set(labels).size !== (infer ? 3 : 2)) return;
    const block = changeLight ? (lit ? 'With the candle out' : 'With the candle lit')
      : (watched ? 'Unseen' : 'Watched');
    const safe = `${block}, the ${prop} stays still.`;
    return {
      title: `The ${prop}`, labels, solution: answers[0]!.label,
      prompt: infer ? `Which rule fits all four tests of the ${prop}?` : `Same rule. ${fixed} What keeps the ${prop} still?`,
      hit: safe, skip: safe,
      miss: `${flame ? 'Lit' : 'In the dark'} and ${camera ? 'watched' : 'unseen'}, the ${prop} ${motion}.`,
    };
  }

  const [first, second] = caseObjects[haunt];
  const deductionTrial = challenge(first[r.first]!, r.retry, true);
  const retry = challenge(second[r.second]!, r.retry);
  const recall = challenge(second[r.second]!, r.retry === 'light' ? 'eye' : 'light');
  if (!deductionTrial || !retry || !recall) return;
  const light = `the candle is ${lit ? 'lit' : 'out'}`;
  const eye = watched ? 'a camera watches' : 'no camera watches';
  const explanation = r.cause === 'both' ? `It moves only when ${light} and ${eye}.`
    : r.cause === 'light' ? `It moves whenever ${light}, watched or not.`
    : `It moves whenever ${eye}, lit or not.`;
  return { cards, explanation, deductionTrial, retry, recall };
}

function issueGenerated(puzzle: NonNullable<ReturnType<typeof compileRecipe>>, step: Step, solved: boolean): Trial {
  const generated = step === 1 ? puzzle.deductionTrial : solved ? puzzle.recall : puzzle.retry;
  const ids = shuffled(['a', 'b', 'c'].slice(0, generated.labels.length));
  const options = shuffled(generated.labels.map((label, i) => ({ label, id: ids[i]! })));
  return { caseId: randomUUID(), cards: shuffled(puzzle.cards), options, generated };
}

function stepFor(phase: string): Step | undefined {
  if (phase === 'BREATHER_1' || phase === 'R2') return 1;
  if (phase === 'BREATHER_2' || phase === 'R3') return 2;
  return undefined;
}

/** One instance per haunt. Only serialize view() for the authenticated seat. */
export class Investigation {
  private readonly notebooks = new Map<string, Notebook>();
  private puzzle?: ReturnType<typeof compileRecipe>;
  private issued = false;

  private readonly haunt: HauntType;
  private readonly story: ReturnType<typeof authoredStory>;

  constructor(variant: HauntType | keyof typeof stories = 'doll') {
    this.haunt = variant === 'doll' ? 'werewolf' : variant === 'alternate' ? 'scarecrow' : variant;
    this.story = authoredStory(this.haunt);
  }

  // One immutable rule for both breaks, including late joins. Forgetting the last
  // notebook must never reopen an authored case for a delayed model response.
  installRecipe(raw: unknown): boolean {
    if (this.issued || this.puzzle) return false;
    const parsed = caseRecipe.safeParse(raw);
    if (!parsed.success) return false;
    const limits = caseConstraints(this.haunt);
    const { eye, cause, light } = parsed.data;
    if (!limits.eye.includes(eye) || !limits.cause.includes(cause) || !limits.light.includes(light)) return false;
    this.puzzle = compileRecipe(parsed.data, this.haunt);
    return !!this.puzzle;
  }

  forget(playerId: string): void {
    this.notebooks.delete(playerId);
  }

  view(playerId: string, phase: string): InvestigationView | undefined {
    const step = stepFor(phase);
    if (!step || rule !== 0b1000) return undefined;
    this.issued = true;
    const book: Notebook = this.notebooks.get(playerId) ?? {};
    this.notebooks.set(playerId, book);
    const solved = book[1]?.answer?.correct === true;
    const trial = book[step] ??= this.puzzle ? issueGenerated(this.puzzle, step, solved) : {
      caseId: randomUUID(), cards: shuffled(evidence),
      options: shuffled((step === 1 ? deductions : predictions(solved)).map(({ id, label }) => ({ id, label }))),
    };
    const { caseId, answer } = trial;
    const story = this.story[step];
    const { title, skip, hit, miss } = trial.generated ?? story;
    const outcome = !answer ? skip : answer.correct ? hit : miss;
    if (phase === 'R2' || phase === 'R3') {
      return { caseId, step, title, mode: 'recap', prompt: 'Reconstruction',
        cards: [], options: [], ...answer, feedback: outcome };
    }

    const { prop } = story;
    const prompt = trial.generated?.prompt ?? (step === 1 ? `When can the ${prop} move?`
      : solved ? `Same rule. The flame dies. What keeps the ${prop} still?`
      : `Same rule. No camera sees the ${prop}. What keeps it still?`);
    // Recall only after a demonstrated deduction. Keep a fair path after a skip or miss.
    const recall = step === 2 && solved && !answer;
    const base = { caseId, step, title, prompt, cards: recall ? [] : trial.cards.map(c => ({ ...c })) } as const;
    if (!answer) return { ...base, mode: 'question', options: trial.options.map(o => ({ ...o })) };
    const feedback = (answer.correct ? 'Correct. ' : 'Look again. ') +
      (this.puzzle?.explanation ?? 'It moves only in darkness with no camera watching.') + ' ' + outcome;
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
    if (trial.generated) {
      const selected = trial.options.find(o => o.id === choice);
      if (!selected) return false;
      trial.answer = { choice, correct: selected.label === trial.generated.solution };
      return true;
    }
    const options = step === 1 ? deductions : predictions(book[1]?.answer?.correct === true);
    const option = options.find(o => o.id === choice);
    if (!option) return false;
    const correct = 'rule' in option ? option.rule === rule : !moves(rule, option.lit, option.watched);
    trial.answer = { choice, correct };
    return true;
  }
}
