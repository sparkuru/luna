import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect, compare } from './check-ui.mjs';

const file = 'src/renderer/features/sample.tsx';
const scan = source => inspect(file, source);

test('accepts semantic structure, navigation and styled Mantine combinations', () => {
  assert.deepEqual(scan(`
    import { Button, SimpleGrid } from '@mantine/core';
    import { MonthPickerInput } from '@mantine/dates';
    export const View = () => <main><a href="/" onClick={navigate}>Home</a>
      <form><MonthPickerInput /><SimpleGrid>
        <Button onClick={save}>Save</Button>
      </SimpleGrid></form></main>
  `), []);
});

test('rejects native controls, fake buttons, alternative libraries and style escapes', () => {
  for (const snippet of [
    '<div {...{ onClick: save }} />', '<div onPointerDown={save} />',
    '<span {...{ ...{ role: "button" } }} />', '<Box component="button" />',
    'import * as M from "@mantine/core"; <M.Box onClick={save} />',
    'import { HeadlessMantineProvider as Provider } from "@mantine/core"; <Provider />',
    'import * as M from "@mantine/core"; <M.HeadlessMantineProvider />',
    'React.createElement("div", {role:"button",onClick:save})',
    'import * as R from "react"; R.createElement("div", {onMouseDown:save})',
    'import { createElement as h } from "react"; h(Box, { component:"input" })',
    '<Center role="button" />', '<Card component="button" />', '<Container onClick={save} />',
    'import { Field } from "../components/form"', 'import { WebMonthPicker } from "./month-picker"',
    '<input />', '<button />', '<dialog />', '<textarea />', '<select />',
    '<div onClick={save} />', '<a onClick={save} />', '<span role={"button"} />',
    'import { Box as B } from "@mantine/core"; <B onPointerUp={save} />',
    'import { Button } from "antd";', 'export * from "@mui/material";',
    'import("../components/ui/button")', 'require("@radix-ui/react-slot")',
    '<Button unstyled />', '<Button {...{ unstyled: true }} />',
    'import { UnstyledButton as B } from "@mantine/core"; <B />',
    'import { createElement as h } from "react"; h("button")',
  ]) assert.ok(scan(snippet).length, snippet);
});

test('exceptions are limited by file, opening tag and occurrence count and can shrink', () => {
  const original = scan('<button id="old" />');
  const previous = { [file]: original.map(item => item.key) };
  assert.deepEqual(compare({ [file]: original }, previous), { errors: [], retained: previous });
  assert.equal(compare({ [file]: [...original, ...original] }, previous).errors.length, 1);
  assert.equal(compare({ [file]: scan('<button id="new" />') }, previous).errors.length, 1);
  assert.equal(compare({ 'src/shared/copy.tsx': original }, previous).errors.length, 1);
  assert.deepEqual(compare({}, previous), { errors: [], retained: {} });
});

test('existing legacy imports cannot be reused to render extra controls', () => {
  const source = 'import { Input as Legacy } from "../components/ui/input";';
  const previous = { [file]: scan(source).map(item => item.key) };
  assert.equal(compare({ [file]: scan(source + '<Legacy />') }, previous).errors.length, 1);
});
