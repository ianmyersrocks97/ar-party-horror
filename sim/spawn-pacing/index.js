export const shopFollowsPacing = false

export function spawnPacing(phase) {
  const mix = {
    prep: { basic: 80, mythology: 10, religious: 10 },
    r1: { basic: 50, mythology: 25, religious: 25 },
    r2: { basic: 35, mythology: 30, religious: 35 },
    r3: { basic: 25, mythology: 35, religious: 40 },
  }[phase]
  if (!mix) {
    throw new Error(`Unknown phase: ${phase}`)
  }
  return { ...mix, status: 'DRAFT' }
}