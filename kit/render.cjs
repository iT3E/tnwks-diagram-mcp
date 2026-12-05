// Render .excalidraw files to SVG with Excalidraw's own exportToSvg, offline, and make a PNG to look at.
// Usage: CHROME=/path/to/chrome node render.cjs <preview-dir> [--scale=N] [--crop=x,y,w,h] [--no-svg] <file.excalidraw> [...]
// The SVG goes beside its source. The PNG goes to the preview directory, outside the repo: it is a raster
// image for the author to look at, and the repo holds no raster images. Each folder of views has its own
// preview folder, so two checkouts of one repo do not write over the previews of each other.
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const puppeteer = require("puppeteer-core");
const root = __dirname;
const fonts = path.join(root, "node_modules/@excalidraw/excalidraw/dist/prod/fonts");

const [previews, ...rest] = process.argv.slice(2);
const files = rest.filter((a) => !a.startsWith("--"));
const option = (name) => (rest.find((a) => a.startsWith(`--${name}=`)) || "").split("=")[1];
const scale = Number(option("scale") || 1);
const crop = option("crop") ? option("crop").split(",").map(Number) : null;
const writeSvg = !rest.includes("--no-svg");
const timings = process.env.COE_DIAGRAM_TIMINGS ? [] : null;

// Headless Chromium stops now and then with no error. Each stage has a time limit and a name, so a stop
// says where it was, and the file gets one more try in a new browser.
const stage = (name, promise, ms = 40000) => {
  let timer;
  const start = Date.now();
  const limit = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`no answer in ${ms / 1000} s at: ${name}`)), ms); });
  return Promise.race([promise, limit]).finally(() => { clearTimeout(timer); if (timings) timings.push(`${name} ${Date.now() - start} ms`); });
};

async function open() {
  const browser = await stage("start the browser", puppeteer.launch({ executablePath: process.env.CHROME, args: [
    "--no-sandbox", "--allow-file-access-from-files",
    // No GPU process at all. Under WSL2 the software GPU process takes a minute or more to give the first
    // frame on about one start in two, and the canvas needs none of it.
    "--disable-gpu", "--disable-software-rasterizer", "--disable-accelerated-2d-canvas",
  ] }));
  const page = await stage("open a page", browser.newPage());
  page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("workers for subsetting")) console.error("page:", m.text()); });
  fs.writeFileSync(path.join(root, "blank.html"), "<html><body></body></html>");
  await stage("load the blank page", page.goto("file://" + path.join(root, "blank.html")));
  await page.evaluate((a) => { window.EXCALIDRAW_ASSET_PATH = a; }, "file://" + path.join(root, "node_modules/@excalidraw/excalidraw/dist/prod/"));
  await stage("load the exporter", page.addScriptTag({ path: path.join(root, "build/bundle.js") }));
  await stage("start the exporter", page.waitForFunction("window.ready === true"));
  return { browser, page };
}

async function one(page, file) {
  // A machine with no Arial or Helvetica shows a wider font, and labels seem too long. Liberation Sans has
  // the widths of Arial, so the PNG shows what most readers see.
  const liberation = fs.readFileSync(path.join(fonts, "Liberation/LiberationSans-Regular.woff2")).toString("base64");
  const scene = JSON.parse(fs.readFileSync(file, "utf8"));
  const svg = await stage("export the SVG", page.evaluate(async (scene) => {
    const el = await window.exportToSvg({
      elements: scene.elements,
      appState: { ...(scene.appState || {}), exportBackground: true, viewBackgroundColor: "#ffffff", exportEmbedScene: false },
      files: scene.files || {},
    });
    return el.outerHTML;
  }, scene));
  const out = file.replace(/\.excalidraw$/, ".svg");
  if (writeSvg) fs.writeFileSync(out, svg + "\n");
  // The PNG comes from the SVG itself, drawn on a canvas in the same page. A screenshot waits for the
  // browser to paint a frame, and a headless browser on a busy machine can take a minute to do that.
  const shot = await stage("draw the PNG", page.evaluate(async (svg, font, scale, crop) => {
    const face = `<style>@font-face{font-family:Helvetica;src:url(data:font/woff2;base64,${font})}</style>`;
    const url = URL.createObjectURL(new Blob([svg.replace(/<svg[^>]*>/, (m) => m + face)], { type: "image/svg+xml" }));
    const img = new Image();
    await new Promise((done, fail) => { img.onload = done; img.onerror = () => fail(new Error("the SVG did not load as an image")); img.src = url; });
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight;
    const [x, y, cw, ch] = crop || [0, 0, w, h];
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(cw * scale);
    canvas.height = Math.round(ch * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let pass = 0; pass < 2; pass++) {  // the font inside the image is ready on the second pass at the latest
      ctx.drawImage(img, x, y, cw, ch, 0, 0, canvas.width, canvas.height);
      await new Promise((r) => setTimeout(r, 150));
    }
    URL.revokeObjectURL(url);
    return { png: canvas.toDataURL("image/png").split(",")[1], w, h };
  }, svg, liberation, scale, crop));
  const folder = path.dirname(path.resolve(file));
  const dir = path.join(previews, path.basename(path.dirname(folder)) + "-" + crypto.createHash("sha256").update(folder).digest("hex").slice(0, 6));
  fs.mkdirSync(dir, { recursive: true });
  const tag = (scale !== 1 ? `@${scale}x` : "") + (crop ? `-crop-${crop.join("-")}` : "");
  const png = path.join(dir, path.basename(out).replace(/\.svg$/, tag + ".png"));
  fs.writeFileSync(png, Buffer.from(shot.png, "base64"));
  console.log(`${writeSvg ? "rendered " + out : "looked at " + file} (${shot.w}x${shot.h})\n  look at ${png}`);
}

(async () => {
  let session = null;
  for (const file of files) {
    for (let attempt = 1; ; attempt++) {
      try {
        session = session || await open();
        await one(session.page, file);
        break;
      } catch (e) {
        if (session) { try { session.browser.process().kill("SIGKILL"); } catch (_) { /* already gone */ } }
        session = null;
        if (attempt >= 2) throw e;
        console.error(`${path.basename(file)}: ${e.message}. One more try in a new browser`);
      }
    }
  }
  if (session) await stage("close the browser", session.browser.close(), 10000).catch(() => { try { session.browser.process().kill("SIGKILL"); } catch (_) { /* already gone */ } });
  if (timings) console.error(timings.join("\n"));
})().catch((e) => { if (timings) console.error(timings.join("\n")); console.error(String(e.message || e)); process.exit(1); });
