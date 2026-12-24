// The game's files load each other with ?v=<version>. The tests must ask for the same addresses, or they would get a second,
// separate copy of a file (that is how the snowman in Snowman Defense went missing in version 11).
import { readFileSync } from 'node:fs';
export const VERSION = JSON.parse(readFileSync(new URL('../version.json', import.meta.url))).v;
export const load = (name) => import(`../js/${name}.js?v=${VERSION}`);
