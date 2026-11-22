function placeTv(where) {
  if (where === "room" || where === "starting-hall") {
    return { where, satisfies: true };
  }
  if (where === "nowhere") {
    return { where, satisfies: false };
  }
  return { where, satisfies: false };
}

const tvRoom = {
  safe: false,
  monstersCanEnter: true,
  id: "tv-room"
};

module.exports = { placeTv, tvRoom };
