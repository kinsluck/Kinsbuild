import { expect, test } from "nsh/test";
import { open } from "nsh/test";

test("界面截图", async () => {
  const app = await open("./App.tsx", { width: 1180, height: 820, colorScheme: "dark" });
  await app.waitFor("id:card-jax", { timeout: 8000 });
  await app.screenshot("shots/_home.png");

  await app.press("id:card-jax");
  await app.waitFor("id:detail-close", { timeout: 4000 });
  await app.screenshot("shots/_detail.png");
  await app.press("id:detail-close");

  await app.press("id:card-lissandra");
  await app.waitFor("id:detail-close", { timeout: 4000 });
  await app.screenshot("shots/_detail-mage.png");
  await app.waitFor("id:pane-blocks", { timeout: 4000 });
  await app.scroll("id:detail-scroll", 9999);
  await app.screenshot("shots/_blocks.png");
  await app.press("id:detail-close");

  await app.press("id:btn-augments");
  await app.waitFor("id:aug-row-windspeaker-s-blessing", { timeout: 4000 });
  await app.screenshot("shots/_aug.png");
  await app.press("id:aug-row-windspeaker-s-blessing");
  await app.screenshot("shots/_aug-detail.png");

  const app2 = await open("./App.tsx", { width: 1180, height: 820, colorScheme: "dark" });
  await app2.waitFor("id:btn-import", { timeout: 6000 });
  await app2.press("id:btn-import");
  await app2.waitFor("id:import-sync", { timeout: 4000 });
  await app2.screenshot("shots/_import.png");
  await app2.press("id:import-local-toggle");
  await app2.waitFor("id:import-path", { timeout: 4000 });
  await app2.screenshot("shots/_import-local.png");
  expect(true).toBe(true);
});
