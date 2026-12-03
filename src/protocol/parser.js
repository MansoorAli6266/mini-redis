// SET name "Ali Khan" EX 60  ->  ["SET","name","Ali Khan","EX","60"]
export function parse(line) {
  const out = [], re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m;
  while ((m = re.exec(line))) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}
