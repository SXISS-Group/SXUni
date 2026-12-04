import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { Checkbox, Switch, Button, DatePicker } from "./index.ts";
test("styled controls preserve native semantics", () => {
  assert.match(renderToStaticMarkup(Checkbox({ checked: true, readOnly: true })), /type="checkbox"/);
  assert.match(renderToStaticMarkup(Switch({ checked: true, readOnly: true })), /role="switch"/);
  assert.match(renderToStaticMarkup(Button({ disabled: true })), /disabled/);
  assert.match(renderToStaticMarkup(DatePicker({ value: "2026-12-03", readOnly: true })), /type="date"/);
});
