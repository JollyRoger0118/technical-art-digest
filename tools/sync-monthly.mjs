import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "content", "monthly");
const noteDirectory = path.join("Worknotes", "010渲染月报");
const monthPattern = /^\d{4}-(0[1-9]|1[0-2])$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const issueNames = /^渲染材质月报 (\d{4}-\d{2})\.md$/;
const linkPattern = /(?<!\!)\[([^\[\]]+)\]\((https?:\/\/[^\s)]+)\)/g;

function links(text) {
  return [...text.matchAll(linkPattern)].map(([, label, url]) => ({ label, url }));
}

function plain(text) {
  return text.replace(linkPattern, "").replace(/\[\[[^\]|]+\|([^\]]+)\]\]/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(?<!\*)\*([^*]+)\*/g, "$1")
    .replace(/[　 ]+·[　 ]*$/u, "").replace(/^\s*-\s+/, "").trim();
}

const writeJson = (file, data) => fs.writeFile(file, JSON.stringify(data, null, 2) + "\n");
const readJson = async file => JSON.parse(await fs.readFile(file, "utf8"));
const indexPath = path.join(output, "index.json");

function required(condition, message) {
  if (!condition) throw new Error(message);
}

function searchableCases(items) {
  return items.map(({ id, title, topic, metadata, summary, images }) => ({
    id, title, topic, metadata, summary, image: images[0].src,
  }));
}

function parseNote(raw, month) {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const frontmatter = text.match(/^---\n([\s\S]+?)\n---\n/)?.[1] ?? "";
  const property = key => frontmatter.match(new RegExp(`^${key}:[ \t]*(\\d{4}-\\d{2}-\\d{2})[ \t]*$`, "m"))?.[1];
  const start = property("月起始");
  const end = property("统计截至");
  const title = text.match(/^# (.+)$/m)?.[1];
  const sections = [...text.matchAll(/^## (.+)\n([\s\S]*?)(?=^## |$(?![\s\S]))/gm)];
  const finds = pattern => sections.find(([, heading]) => pattern.test(heading))?.[2] ?? "";
  const intro = plain(text.match(/^# .+\n([\s\S]*?)(?=^## )/m)?.[1].replace(/^\s*\*\*[^*]+\*\*\s*/u, "") ?? "");
  const embeds = body => [...body.matchAll(/^!\[\[([^\]|]+)(?:\|[^\]]+)?\]\]\s*$/gm)];
  const cover = embeds(text.slice(0, text.search(/^# /m)))[0]?.[1];
  const galleryBody = finds(/图集/);
  const gallery = embeds(galleryBody)[0]?.[1];
  const labels = new Map([...galleryBody.matchAll(/\[\[#(\d{2}) · [^|\]]+\|\d{2} ([^\]]+)\]\]/g)]
    .map(([, id, label]) => [id, label]));
  required(title && datePattern.test(start) && datePattern.test(end) && start <= end && end.startsWith(month),
    `${month}: invalid monthly title or dates`);
  required(cover && gallery, `${month}: cover and gallery required`);

  const items = [];
  for (const [, topic, body] of sections) {
    for (const [, id, heading, block] of body.matchAll(/^### (\d{2}) · (.+)\n([\s\S]*?)(?=^### |$(?![\s\S]))/gm)) {
      const paragraphs = block.trim().split(/\n\s*\n/);
      const first = paragraphs.shift();
      const metadata = first.match(/^\*\*(.*?)\*\*\s*([\s\S]*)$/);
      const sources = links(first);
      const value = paragraphs.find(p => /^\*\*值得试\*\*/u.test(p)) ?? "";
      const pictures = embeds(block);
      required(metadata && sources.length && pictures.length, `${month} #${id}: missing metadata, source or image`);
      const images = pictures.map((match, i) => {
        const tail = block.slice(match.index + match[0].length, pictures[i + 1]?.index);
        const captionLine = tail.trim().split("\n")[0];
        const source = links(captionLine)[0]?.url;
        required(source, `${month} #${id}: missing image source`);
        return { local: match[1], caption: plain(captionLine).replace(/^图\s*[｜|]\s*/, ""), source };
      });
      items.push({
        id, title: heading, label: labels.get(id) || heading.split("｜")[0], topic,
        metadata: metadata[1].replace(/。$/, ""), summary: plain(metadata[2]),
        value: plain(value.replace(/^\*\*值得试\*\*/u, "")), sources, images,
      });
    }
  }
  required(items.length > 0 && new Set(items.map(item => item.id)).size === items.length, `${month}: missing or duplicate cases`);
  const recommendations = [...finds(/最值得/).matchAll(/^\d+\.\s+\*\*(.+?)\*\*\s*(.*)$/gm)].map(([, name, reason]) => {
    const source = links(reason)[0]?.url;
    const item = items.find(row => row.sources.some(link => link.url === source));
    return { title: name.replace(/。$/, ""), reason: plain(reason), itemId: item?.id };
  });
  const trend = finds(/共性|可复用|趋势/).trim().split(/\n+/).filter(Boolean)
    .map(line => ({ text: plain(line), sources: links(line) }));
  const audit = finds(/选稿|来源核验/).trim().split(/\n+/).filter(Boolean)
    .map(line => ({ text: plain(line), sources: links(line) }));
  return { month, title, start, end, intro, cover, gallery, recommendations, items, trend, audit };
}

async function exportImage(vault, relative, temporary, assetDir, width) {
  const source = await fs.realpath(path.resolve(vault, relative));
  const inVault = path.relative(vault, source);
  required(inVault && !inVault.startsWith("..") && !path.isAbsolute(inVault)
    && inVault.startsWith(path.join(noteDirectory, "渲染月报附件") + path.sep)
    && /\.(png|jpe?g|webp|gif)$/i.test(source), "Unexpected attachment outside report folders");
  const bytes = await fs.readFile(source);
  const fingerprint = createHash("sha256").update(`v1:${width}:`).update(bytes).digest("hex").slice(0, 16);
  const name = fingerprint + ".webp";
  const destination = path.join(assetDir, name);
  try {
    await fs.access(destination);
  } catch {
    const file = path.join(temporary, name);
    const isGif = /\.gif$/i.test(source);
    await run("magick", [
      isGif ? source : source + "[0]", ...(isGif ? ["-coalesce"] : []),
      "-auto-orient", "-strip", "-resize", `${width}x${width}>`, "-quality", isGif ? "72" : "82", file,
    ], { windowsHide: true, timeout: 120_000 });
    await fs.copyFile(file, destination);
  }
  return `content/monthly/${path.basename(assetDir)}/${name}`;
}

async function readIndex() {
  try { return await readJson(indexPath); } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return [];
  }
}

async function validate() {
  const index = await readJson(indexPath);
  required(index.length > 0 && new Set(index.map(period => period.month)).size === index.length,
    "Monthly index is empty or has duplicate months");
  const assetFiles = new Set();
  let total = 0;
  for (const row of index) {
    required(monthPattern.test(row.month), "Invalid index month");
    const issue = await readJson(path.join(output, `${row.month}.json`));
    required(issue.month === row.month && issue.items.length === row.count && issue.items.length > 0
      && issue.cover === row.cover
      && JSON.stringify(row.cases) === JSON.stringify(searchableCases(issue.items)), `Index mismatch for ${row.month}`);
    required(issue.items.every(item => item.summary && item.metadata && item.images.length && item.sources.length),
      `Incomplete cases in ${row.month}`);
    const paths = [issue.cover, issue.gallery, ...issue.items.flatMap(item => item.images.map(img => img.src))];
    for (const file of paths) {
      required(file.startsWith(`content/monthly/${row.month}/`) && /^[a-f0-9]{16}\.webp$/.test(path.basename(file)), "Invalid image path");
      const data = await fs.readFile(path.join(root, file));
      required(data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP", `Invalid WebP: ${file}`);
      assetFiles.add(file);
    }
    total += issue.items.length;
  }
  console.log(`Verified ${index.length} monthly issues, ${total} cases and ${assetFiles.size} images.`);
}

async function sync(vaultArg, requested) {
  const vault = await fs.realpath(vaultArg);
  const notes = path.join(vault, noteDirectory);
  const months = requested.length ? [...new Set(requested)] :
    (await fs.readdir(notes)).flatMap(name => name.match(issueNames)?.[1] ?? []);
  required(months.length && months.every(month => monthPattern.test(month)), "Supply at least one valid note month");
  const index = new Map((await readIndex()).map(row => [row.month, row]));
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), "digest-monthly-"));
  try {
    for (const month of months.sort()) {
      const raw = await fs.readFile(path.join(notes, `渲染材质月报 ${month}.md`), "utf8");
      const report = parseNote(raw, month);
      const assetDir = path.join(output, month);
      await fs.mkdir(assetDir, { recursive: true });
      const convert = (file, width) => exportImage(vault, file, temporary, assetDir, width);
      report.cover = await convert(report.cover, 1440);
      report.gallery = await convert(report.gallery, 1440);
      for (const item of report.items) {
        item.images = await Promise.all(item.images.map(async ({ local, ...meta }) => ({
          ...meta, src: await convert(local, 1200),
        })));
      }
      await writeJson(path.join(output, month + ".json"), report);
      const { title, start, end, cover, intro } = report;
      index.set(month, { month, title, start, end, cover, intro, count: report.items.length, cases: searchableCases(report.items) });
      console.log(`Exported ${month} (${report.items.length} cases)`);
    }
    await writeJson(indexPath, [...index.values()].sort((a, b) => b.month.localeCompare(a.month)));
  } finally {
    for (const file of await fs.readdir(temporary)) await fs.unlink(path.join(temporary, file));
    await fs.rmdir(temporary);
  }
  await validate();
}

const [flag, vault, ...months] = process.argv.slice(2);
if (flag === "--check" && !vault) await validate();
else if (flag === "--vault" && vault) await sync(vault, months);
else {
  console.error("Usage: node tools/sync-monthly.mjs --vault <path> [YYYY-MM ...] or --check");
  process.exitCode = 1;
}
