#!/usr/bin/env node
import { main } from "./src/cli.mjs";

const result = main(process.argv.slice(2), process.env);
process.stdout.write(result.output);
process.exitCode = result.code;
