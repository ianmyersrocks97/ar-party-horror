const BELIEFS = [
  "Catholic",
  "Hindu",
  "Muslim",
  "Sikh",
  "Mega Church",
  "Mormon",
  "Jewish",
  "Buddhist",
  "Taoist",
  "Witch Doctor / Folk Healer",
  "Flat Earther",
  "Satanism",
  "Astrology",
  "Atheism / Science",
  "Scientology",
  "Conspiracy Theorist",
  "Corporate Capitalist BAAL-lance Worshiper",
  "MAGA",
  "LGBTQ+",
  "Gymbro"
];

function levelOrder(name) {
  if (name === "Catholic") {
    return { status: "LOCKED", levels: ["Altar Boy", "Priest", "Bishop"] };
  }
  if (name === 21 || name === "21") {
    return { status: "LOCKED", levels: ["Corner Kid", "Big Homie", "OG"] };
  }
  if (name === 23 || name === "23") {
    return { status: "LOCKED", levels: ["Plant Curious", "Plant-Based", "Ethical Vegan"] };
  }
  if (name === 26 || name === "26") {
    return { status: "LOCKED", levels: ["New Solo Parent", "Holding It Together", "Unstoppable"] };
  }
  if (name === 22 || name === "22" || name === 24 || name === "24" || name === 25 || name === "25") {
    return { status: "OPEN" };
  }
  return { status: "OPEN" };
}

module.exports = { BELIEFS, levelOrder };