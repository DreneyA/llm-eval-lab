import { describe, expect, it } from "vitest";
import { groundedName } from "../../src/groundedName.ts";

const resume = "Payroll Specialist\na.rowntree@example.com\nhttps://example.com/dana-voss @dvoss";

describe("groundedName", () => {
  it.each(["a.rowntree", "A. Rowntree", "Rowntree", "Dana Voss", "dvoss", "Somebody Else"])(
    "removes a name that is only in an address or nowhere: %s",
    (name) => expect(groundedName(name, resume)).toBeNull(),
  );

  it.each([
    ["Priya Holmqvist", "PRIYA HOLMQVIST\npriya@example.com"],
    ["Priya Holmqvist", "Holmqvist, Priya"],
    ["Priya Holmqvist", "Priya\nHolmqvist"],
    ["Priya", "P R I Y A"],
    ["Ana-María O'Neil", "Ana-María O'Neil"],
    ["José Peña", "José Peña".normalize("NFD")],
    ["Олена Коваль", "Олена Коваль"],
    ["王芳", "王芳 QA"],
  ])("keeps %s from %j", (name, text) => expect(groundedName(name, text)).toBe(name));

  it("keeps null", () => expect(groundedName(null, resume)).toBeNull());
});
