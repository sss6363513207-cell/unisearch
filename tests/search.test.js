import test from "node:test";
import assert from "node:assert/strict";
import { parse, rank, tokens } from "../engines/2-search/search.js";
const texts = [
  "deep learning deep learning",
  "learning deep",
  "deep neural networks",
  "database",
];
const rows = texts.flatMap((s, doc) => {
  const words = tokens(s);
  return [...new Set(words)].map((term) => ({
    term,
    doc,
    positions: words.flatMap((w, i) => (w === term ? [i] : [])),
  }));
});
function search(s) {
  const { tree } = parse(s);
  return rank([0, 1, 2, 3], rows, tree).map((d) => d.id);
}
test("phrase order and adjacency", () =>
  assert.deepEqual(search('"Deep learning"'), [0]));
test("implicit AND ranks repeated matches first", () =>
  assert.deepEqual(search("learning DEEP"), [0, 1]));
test("NOT uses only the allowed universe", () =>
  assert.deepEqual(search("NOT deep"), [3]));
test("parentheses", () =>
  assert.deepEqual(search("(database OR deep) AND neural"), [2]));
test("AND before OR", () =>
  assert.deepEqual(search("database OR learning AND networks"), [3]));
test("Unicode words", () =>
  assert.deepEqual(tokens("ಕನ್ನಡ INDEX!"), ["ಕನ್ನಡ", "index"]));
test("malformed queries", () => {
  for (const q of ["", "AND", "deep OR", "(a", '"book', "a )", "NOT"])
    assert.throws(() => parse(q));
});
