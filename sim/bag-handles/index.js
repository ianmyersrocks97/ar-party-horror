const descriptors = [
  { name: 'flat document-sleeve', status: 'OPEN', matchedInterior: null },
  { name: 'heavy-load compartment', status: 'OPEN', matchedInterior: null },
  { name: 'soft-lined pocket', status: 'OPEN', matchedInterior: null },
  { name: 'waterproof sea-chest', status: 'OPEN', matchedInterior: null },
  { name: 'open basket-weave', status: 'OPEN', matchedInterior: null },
  { name: 'natural-fibre', status: 'OPEN', matchedInterior: null },
  { name: 'rolling-case', status: 'OPEN', matchedInterior: null },
  { name: 'overgrown/vine-lined', status: 'OPEN', matchedInterior: null },
  { name: 'feather-lined', status: 'OPEN', matchedInterior: null },
  { name: 'evidence-pocket', status: 'OPEN', matchedInterior: null },
  { name: 'umbrella-pocket', status: 'OPEN', matchedInterior: null },
  { name: 'shell-lined pocket', status: 'OPEN', matchedInterior: null },
  { name: "gambler's pocket", status: 'OPEN', matchedInterior: null },
  { name: 'paint-splattered work', status: 'OPEN', matchedInterior: null },
]

const cosmeticOnly = true
const unlockSeparately = true

const borderline = [
  { name: 'single-pocket', flaggedInterior: 'BI-17', assigned: false },
  { name: 'coin-purse pocket', flaggedInterior: 'BI-22', assigned: false },
]

function lookup(name) {
  const known = descriptors.find((d) => d.name === name)
  if (known) {
    return { name: known.name, status: 'OPEN', matchedInterior: null }
  }
  return { status: 'OPEN', matchedInterior: null }
}

module.exports = { descriptors, cosmeticOnly, unlockSeparately, borderline, lookup }