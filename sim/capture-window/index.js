function windowFor(triggerTime) {
  return {
    start: triggerTime - 3,
    end: triggerTime + 5,
    status: 'DRAFT'
  }
}

function windowForOther(kind) {
  return {
    status: 'OPEN'
  }
}

const POLICY = {
  localOnly: true,
  deletedAfterPartyNight: true,
  frontCameraOptInRequired: true,
  publicUploadDefault: false
}

module.exports = { windowFor, windowForOther, POLICY }
