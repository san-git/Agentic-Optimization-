import { expect, test, type Page } from "@playwright/test";

const count = (page: Page) => page.getByLabel("Count");
const press = (page: Page, name: string) => page.getByRole("button", { name }).click();

test.beforeEach(({ page }) => page.goto("/"));

test("AC-1: the page opens with a count of 0", async ({ page }) => {
  await expect(count(page)).toHaveText("0");
  await expect(page.getByRole("alert")).toBeEmpty();
});

test("AC-2: the buttons raise and lower the count by one", async ({ page }) => {
  await press(page, "Add one");
  await expect(count(page)).toHaveText("1");
  await press(page, "Add one");
  await expect(count(page)).toHaveText("2");
  await press(page, "Take one away");
  await expect(count(page)).toHaveText("1");
});

test("AC-3: the count never goes below 0", async ({ page }) => {
  await press(page, "Take one away");
  await expect(count(page)).toHaveText("0");
  await press(page, "Add one");
  await expect(count(page)).toHaveText("1");
});

test("AC-4: a reload keeps the count", async ({ page }) => {
  for (let visitor = 0; visitor < 12; visitor++) await press(page, "Add one");
  await press(page, "Take one away");
  await page.reload();
  await expect(count(page)).toHaveText("11");
  await press(page, "Add one");
  await expect(count(page)).toHaveText("12");
});

test("AC-4: a reload keeps a count too large for a Number", async ({ page }) => {
  await page.evaluate(() => localStorage.setItem("tally-count", "9007199254740991"));
  await page.reload();
  await press(page, "Add one");
  await press(page, "Add one");
  await expect(count(page)).toHaveText("9007199254740993");
  await page.reload();
  await expect(count(page)).toHaveText("9007199254740993");
  await press(page, "Take one away");
  await expect(count(page)).toHaveText("9007199254740992");
});

test("AC-4: a second tab does not overwrite the count", async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto("/");
  await press(page, "Add one");
  await expect(count(other)).toHaveText("1");
  await press(other, "Add one");
  await expect(count(page)).toHaveText("2");
});

test("AC-4: a count that cannot be saved says so and still works", async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error("full");
    };
  });
  await press(page, "Add one");
  await press(page, "Add one");
  await expect(count(page)).toHaveText("2");
  await expect(page.getByRole("alert")).toContainText("cannot be saved");
});

for (const { answer, expected } of [{ answer: "yes", expected: "0" }, { answer: "no", expected: "2" }]) {
  test(`AC-5: Reset, then ${answer}, leaves ${expected}`, async ({ page }) => {
    await press(page, "Add one");
    await press(page, "Add one");
    const asked: string[] = [];
    page.once("dialog", (dialog) => {
      asked.push(dialog.type());
      return answer === "yes" ? dialog.accept() : dialog.dismiss();
    });
    await press(page, "Reset");
    await expect(count(page)).toHaveText(expected);
    expect(asked).toEqual(["confirm"]);
    await page.reload();
    await expect(count(page)).toHaveText(expected);
  });
}

for (const damaged of ["", "abc", "-3", "007", "1.5", "NaN", "Infinity", "1e999", "null", "{}", "12abc"]) {
  test(`AC-6: a saved count of "${damaged}" is treated as 0`, async ({ page }) => {
    await page.evaluate((value) => localStorage.setItem("tally-count", value), damaged);
    await page.reload();
    await expect(count(page)).toHaveText("0");
    await expect(page.getByRole("alert")).toContainText("could not be read");
    await press(page, "Add one");
    await expect(count(page)).toHaveText("1");
    await expect(page.getByRole("alert")).toBeEmpty();
    await page.reload();
    await expect(count(page)).toHaveText("1");
  });
}
