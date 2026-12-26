import { fork } from "node:child_process";
import assert from "node:assert/strict";
const child = fork("netlify/runtime/parser.cjs", [], {
  execArgv: ["--max-old-space-size=256"],
  serialization: "advanced",
  stdio: ["ignore", "inherit", "inherit", "ipc"],
});
const timer = setTimeout(() => { child.kill(); process.exitCode = 1; }, 30000);
child.once("message", (message) => {
  clearTimeout(timer);
  try {
    assert.deepEqual(message.value, [["name"], ["Example"]]);
    console.log("Netlify parser smoke test passed");
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  } finally { child.kill(); }
});
child.once("error", (error) => { clearTimeout(timer); console.error(error); process.exitCode = 1; });
child.send({ task: "sheet", data: Buffer.from("name\nExample\n") });
