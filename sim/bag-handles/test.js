import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { descriptors, cosmeticOnly, unlockSeparately, borderline, lookup } from './index.js'

const NAMES = [
  'flat document-sleeve',
  'heavy-load compartment',
  'soft-lined pocket',
  'waterproof sea-chest',
  'open basket-weave',
  'natural-fibre',
  'rolling-case',
  'overgrown/vine-lined',
  'feather-lined',
  'evidence-pocket',
  'umbrella-pocket',
  'shell-lined pocket',
  "gambler's pocket",
  'paint-splattered work',
]

describe('bag-handles', () => {
  describe('descriptors count', () => {
    it('should export exactly 14 descriptors', () => {
      assert.strictEqual(descriptors.length, 14)
    })

    it('keeps the 14 open names in order', () => {
      assert.deepStrictEqual(descriptors.map((d) => d.name), NAMES)
    })
  })

  describe('descriptors format', () => {
    it('each descriptor should have name, status, matchedInterior', () => {
      for (const d of descriptors) {
        assert.ok(d.name)
        assert.strictEqual(d.status, 'OPEN')
        assert.strictEqual(d.matchedInterior, null)
      }
    })
  })

  describe('borderline rows', () => {
    it('borderline rows should have assigned: false', () => {
      for (const b of borderline) {
        assert.strictEqual(b.assigned, false)
      }
    })

    it('borderline rows should have correct flaggedInterior', () => {
      assert.strictEqual(borderline[0].flaggedInterior, 'BI-17')
      assert.strictEqual(borderline[1].flaggedInterior, 'BI-22')
    })
  })

  describe('cosmeticOnly and unlockSeparately', () => {
    it('cosmeticOnly should be true', () => {
      assert.strictEqual(cosmeticOnly, true)
    })

    it('unlockSeparately should be true', () => {
      assert.strictEqual(unlockSeparately, true)
    })
  })

  describe('lookup function', () => {
    it('should return known descriptor with matchedInterior null', () => {
      const result = lookup('flat document-sleeve')
      assert.strictEqual(result.name, 'flat document-sleeve')
      assert.strictEqual(result.status, 'OPEN')
      assert.strictEqual(result.matchedInterior, null)
    })

    it('should return OPEN with null matchedInterior for unknown names', () => {
      const result = lookup('nonexistent descriptor')
      assert.strictEqual(result.status, 'OPEN')
      assert.strictEqual(result.matchedInterior, null)
    })

    it('should NOT copy BI-17 or BI-22 into matchedInterior for borderline names', () => {
      const result1 = lookup('single-pocket')
      assert.strictEqual(result1.matchedInterior, null, 'single-pocket should not have BI-17 in matchedInterior')

      const result2 = lookup('coin-purse pocket')
      assert.strictEqual(result2.matchedInterior, null, 'coin-purse pocket should not have BI-22 in matchedInterior')
    })

    it('should return OPEN with null matchedInterior for any other name', () => {
      const result = lookup('any random name')
      assert.strictEqual(result.status, 'OPEN')
      assert.strictEqual(result.matchedInterior, null)
    })
  })

  describe('no matchedInterior should be set', () => {
    it('all descriptors must have matchedInterior === null', () => {
      for (const d of descriptors) {
        assert.strictEqual(d.matchedInterior, null, `${d.name} should have matchedInterior === null`)
      }
    })
  })
})