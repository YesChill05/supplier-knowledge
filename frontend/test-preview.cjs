const { JSDOM } = require("jsdom"),
  assert = require("node:assert/strict");
const page = new JSDOM(require("fs").readFileSync("../preview.html", "utf8"), {
  url: "file:///demo.html",
  runScripts: "dangerously",
  beforeParse(w) {
    w.structuredClone = structuredClone;
  },
});
const doc = page.window.document;
const wait = () => new Promise((resolve) => setTimeout(resolve, 80));
(async () => {
  await wait();
  console.log(doc.body.textContent.slice(0, 160));
  assert.equal(doc.querySelectorAll(".recent button").length, 3);
  doc.querySelector(".chips button").click();
  await wait();
  assert.match(doc.querySelector(".turn").textContent, /山野行户外/);
  assert.equal(doc.querySelectorAll("article").length, 2);
  let pages = doc.querySelectorAll("nav button");
  pages[1].click();
  await wait();
  assert.equal(doc.querySelectorAll("article").length, 5);
  pages[2].click();
  await wait();
  assert.equal(doc.querySelectorAll("article").length, 15);
  pages[3].click();
  await wait();
  assert.ok(doc.querySelector("form"));
  console.log("Preview OK");
  page.window.close();
})();
