import { describe, it } from 'node:test'
import { strictEqual } from 'node:assert'
import * as pacing from './index.js'

describe('spawn pacing', () => {
  describe('percentage mix', () => {
    it('Prep/Explore: 80 basic, 10 mythology, 10 religious', () => {
      const mix = pacing.spawnPacing('prep')
      strictEqual(mix.basic, 80)
      strictEqual(mix.mythology, 10)
      strictEqual(mix.religious, 10)
    })

    it('R1: 50 basic, 25 mythology, 25 religious', () => {
      const mix = pacing.spawnPacing('r1')
      strictEqual(mix.basic, 50)
      strictEqual(mix.mythology, 25)
      strictEqual(mix.religious, 25)
    })

    it('R2: 35 basic, 30 mythology, 35 religious', () => {
      const mix = pacing.spawnPacing('r2')
      strictEqual(mix.basic, 35)
      strictEqual(mix.mythology, 30)
      strictEqual(mix.religious, 35)
    })

    it('R3: 25 basic, 35 mythology, 40 religious', () => {
      const mix = pacing.spawnPacing('r3')
      strictEqual(mix.basic, 25)
      strictEqual(mix.mythology, 35)
      strictEqual(mix.religious, 40)
    })
  })

  describe('basic share never drops below 0', () => {
    it('every phase keeps basic above 0', () => {
      const phases = ['prep', 'r1', 'r2', 'r3']
      for (const phase of phases) {
        const mix = pacing.spawnPacing(phase)
        strictEqual(mix.basic > 0, true)
      }
    })
  })

  it('shopFollowsPacing is false', () => {
    strictEqual(pacing.shopFollowsPacing, false)
  })

  it('basics are abundant before haunt, mythology/religious rise after', () => {
    const prep = pacing.spawnPacing('prep')
    const r3 = pacing.spawnPacing('r3')
    strictEqual(prep.basic > r3.basic, true)
    strictEqual(r3.mythology > prep.mythology, true)
    strictEqual(r3.religious > prep.religious, true)
  })
})