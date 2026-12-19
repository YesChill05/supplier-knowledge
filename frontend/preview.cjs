const fs = require("fs"),
  postcss = require("postcss");
async function bundle() {
  const js = require("esbuild").buildSync({
    entryPoints: ["preview.tsx"],
    bundle: true,
    jsx: "automatic",
    minify: true,
    write: false,
    define: { "process.env.NODE_ENV": '"production"' },
  }).outputFiles[0].text;
  const file = "app/globals.css",
    css = (
      await postcss([require("@tailwindcss/postcss")()]).process(
        fs.readFileSync(file, "utf8"),
        { from: file },
      )
    ).css;
  fs.writeFileSync(
    "../preview.html",
    '<html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>途笺 · 离线预览</title><style>' +
      css +
      '</style><div id="root"></div><script>' +
      js.replaceAll("</script", "<\\/script") +
      "</script></html>",
  );
}
bundle();
