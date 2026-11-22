const droppedIds = new Set(["D43", "D49", "D59", "D60", "D64", "D80", "D144", "D148"]);
const droppedNames = {
  D43: "Coffee Cup Blessing",
  D49: "Volunteer Lanyard",
  D59: "Relief Society Basket",
  D60: "Deseret Honey Jar",
  D64: "Challah Bread",
  D80: "Meditation Cushion",
  D144: "Bridge Chart",
  D148: "Thetan Token",
};

function item(id) {
  if (droppedIds.has(id)) {
    return {
      live: false,
      history: true,
      name: droppedNames[id],
    };
  }
  if (id === "D01") {
    return { status: "OPEN" };
  }
  return { status: "OPEN" };
}

module.exports = { item };