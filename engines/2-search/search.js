import { check } from "../../auth.js";
export function tokens(s) {
  return (
    s
      .normalize("NFC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) || []
  ).map((w) => Array.from(w).slice(0, 90).join(""));
}
export function parse(s) {
  check(
    typeof s === "string" && s.trim() && s.length <= 300,
    "Enter a query of 1–300 characters",
  );
  const list = s.match(/"[^"]*"|[()]|"|[^\s"()]+/g) || [];
  let i = 0;
  const terms = new Set();
  function atom() {
    const x = list[i++];
    check(
      x && !["AND", "OR", ")", '"'].includes(x),
      "Check your search expression",
    );
    if (x === "(") {
      const child = or();
      check(list[i++] === ")", "Missing closing parenthesis");
      return child;
    }
    if (x === "NOT") return { op: "NOT", a: atom() };
    const words = tokens(x);
    check(words.length, "Enter a word or phrase");
    words.forEach((w) => terms.add(w));
    return { words };
  }
  function and() {
    let a = atom();
    while (i < list.length && !["OR", ")"].includes(list[i])) {
      if (list[i] === "AND") i++;
      a = { op: "AND", a, b: atom() };
    }
    return a;
  }
  function or() {
    let a = and();
    while (list[i] === "OR") {
      i++;
      a = { op: "OR", a, b: and() };
    }
    return a;
  }
  const tree = or();
  check(i === list.length, "Unexpected parenthesis");
  return { tree, terms: [...terms] };
}
export function rank(ids, rows, tree) {
  const index = new Map();
  for (const r of rows) {
    if (!index.has(r.term)) index.set(r.term, new Map());
    index
      .get(r.term)
      .set(
        r.doc,
        new Set(
          typeof r.positions === "string"
            ? JSON.parse(r.positions)
            : r.positions,
        ),
      );
  }
  const scores = new Map(ids.map((id) => [id, 0]));
  function evaluate(node, negative = false) {
    const { op, a, b, words } = node;
    if (op === "NOT") {
      const sub = evaluate(a, !negative);
      return new Set(ids.filter((id) => !sub.has(id)));
    }
    if (op) {
      const x = evaluate(a, negative),
        y = evaluate(b, negative);
      return op === "OR"
        ? new Set([...x, ...y])
        : new Set([...x].filter((id) => y.has(id)));
    }
    const maps = words.map((w) => index.get(w) || new Map());
    const matches = new Set();
    for (const [id, positions] of maps[0]) {
      if (
        !scores.has(id) ||
        ![...positions].some((p) => maps.every((m, i) => m.get(id)?.has(p + i)))
      )
        continue;
      matches.add(id);
      if (!negative)
        for (const m of maps)
          scores.set(
            id,
            scores.get(id) +
              (1 + Math.log(m.get(id).size)) *
                (1 + Math.log((1 + ids.length) / (1 + m.size))),
          );
    }
    return matches;
  }
  return [...evaluate(tree)]
    .map((id) => ({ id, score: +scores.get(id).toFixed(4) }))
    .sort((a, b) => b.score - a.score || b.id - a.id);
}
