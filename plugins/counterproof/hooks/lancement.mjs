import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const lanceDirectement = (url) => process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(url);
