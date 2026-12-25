import assert from "node:assert/strict";
import { it } from "node:test";

import { jsonForScript } from "./json-for-script";

it("keeps text from closing the script tag without changing the data", () => {
  const data = { name: "Sopa</script><script>alert(1)</script><!--" };
  const json = jsonForScript(data);
  assert.equal(json.includes("<"), false);
  assert.deepEqual(JSON.parse(json), data);
});
