#!/usr/bin/env node

// src/cli.js
import { readFile as readFile3, writeFile } from "node:fs/promises";
import { extname } from "node:path";

// src/boards.js
var BOARDS = {
  uno: { engine: "avr", mcu: "atmega328p", analogPins: 6 },
  nano: { engine: "avr", mcu: "atmega328p", analogPins: 8 },
  mega: { engine: "avr", mcu: "atmega2560", analogPins: 16 },
  pico: { engine: "pico" },
  esp32: { engine: "esp32" }
};
function parseBoards(value) {
  const parts = (Array.isArray(value) ? value.map(String) : [String(value ?? "")]).flatMap((v) => v.split(/[\s,]+/)).map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!parts.length) return [];
  if (parts.includes("all")) return Object.keys(BOARDS);
  const out = [];
  for (const p of parts) {
    boardInfo(p);
    if (!out.includes(p)) out.push(p);
  }
  return out;
}
function boardInfo(name) {
  const b = BOARDS[String(name || "").toLowerCase()];
  if (!b) throw new Error(`board "${name}" can't be simulated in tests. Boards: ${Object.keys(BOARDS).join(", ")}, or all`);
  return { name: String(name).toLowerCase(), ...b };
}
function pinKey(board, pin) {
  const s = String(pin).trim().toUpperCase();
  const bad = () => new Error(`pin "${pin}" isn't a pin on the ${board.name}`);
  if (board.engine === "avr") {
    let m2 = /^D?(\d+)$/.exec(s);
    if (m2) return String(Number(m2[1]));
    m2 = /^A(\d+)$/.exec(s);
    if (m2 && Number(m2[1]) < board.analogPins) return `A${Number(m2[1])}`;
    throw bad();
  }
  if (board.engine === "pico") {
    if (s === "LED") return "25";
    let m2 = /^(?:GP|GPIO)?(\d+)$/.exec(s);
    if (m2 && Number(m2[1]) < 30) return String(Number(m2[1]));
    m2 = /^A([0-2])$/.exec(s);
    if (m2) return String(26 + Number(m2[1]));
    throw bad();
  }
  const m = /^(?:GPIO|IO|D)?(\d+)$/.exec(s);
  if (m && Number(m[1]) < 40) return String(Number(m[1]));
  throw bad();
}
function analogChannel(board, key) {
  if (board.engine === "avr") {
    const m = /^A(\d+)$/.exec(key);
    if (!m) throw new Error(`pin ${key} has no analog input on the ${board.name}; use A0..A${board.analogPins - 1}`);
    return Number(m[1]);
  }
  if (board.engine === "pico") {
    const g = Number(key);
    if (g < 26 || g > 28) throw new Error(`GP${key} has no analog input on the Pico; use GP26..GP28 (A0..A2)`);
    return g;
  }
  return Number(key);
}

// src/project.js
import { readFile, readdir } from "node:fs/promises";
import { basename, join, resolve, relative } from "node:path";
var SOURCE = /\.(ino|c|cc|cpp|cxx|h|hh|hpp)$/i;
var SAFE_NAME = /^[A-Za-z0-9_.-]+$/;
var ProjectError = class extends Error {
};
async function readJson(path) {
  let text;
  try {
    text = await readFile(path, "utf8");
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new ProjectError(`${path}: ${e.message}`);
  }
}
async function readLines(path) {
  try {
    return (await readFile(path, "utf8")).split(/\r?\n/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
}
async function loadProject(dir = ".", { board, sketch } = {}) {
  dir = resolve(dir);
  let names;
  try {
    names = (await readdir(dir, { withFileTypes: true })).filter((d) => d.isFile()).map((d) => d.name).sort();
  } catch (e) {
    throw new ProjectError(`can't read the folder ${dir}: ${e.code || e.message}`);
  }
  const config = await readJson(join(dir, "pulsemira.json")) || {};
  const libs = Array.isArray(config.libs) ? config.libs.map(String) : await readLines(join(dir, "libraries.txt")) || [];
  const ino = names.filter((n) => /\.ino$/i.test(n));
  const sketchName = sketch || config.sketch || ino.find((n) => n === `${basename(dir)}.ino`) || ino.find((n) => n === "sketch.ino") || (ino.length === 1 ? ino[0] : null);
  if (!sketchName) {
    throw new ProjectError(ino.length ? `found ${ino.length} .ino files in ${dir}; say which is the sketch with --sketch or "sketch" in pulsemira.json` : `no .ino sketch in ${dir}`);
  }
  let source;
  try {
    source = await readFile(join(dir, sketchName), "utf8");
  } catch (e) {
    throw new ProjectError(`can't read the sketch ${sketchName}: ${e.code || e.message}`);
  }
  const files = [];
  for (const n of names) {
    if (n === basename(sketchName) || !SOURCE.test(n)) continue;
    if (!SAFE_NAME.test(n)) throw new ProjectError(`${n}: file names may only use letters, digits, ".", "_" and "-"`);
    files.push({ name: n, content: await readFile(join(dir, n), "utf8") });
  }
  const libZips = [];
  for (const z of Array.isArray(config.libZips) ? config.libZips : []) {
    const path = resolve(dir, String(z));
    try {
      libZips.push({ name: basename(path), buffer: await readFile(path) });
    } catch (e) {
      throw new ProjectError(`can't read the library zip ${z}: ${e.code || e.message}`);
    }
  }
  return {
    dir,
    // One board ("uno"), several ("uno,pico", or a list in pulsemira.json) or "all".
    board: boardSetting(board || config.board),
    sketchName,
    source,
    files,
    libs,
    libZips,
    scenarios: Array.isArray(config.scenarios) ? config.scenarios.map((s) => resolve(dir, String(s))) : null,
    timeout: config.timeout ?? null,
    rel: (p) => relative(process.cwd(), p) || "."
  };
}
function boardSetting(v) {
  if (Array.isArray(v)) v = v.map(String).join(",");
  return String(v || "").trim().toLowerCase() || null;
}
async function findScenarios(dir) {
  const out = [];
  for (const sub of ["", "test", "tests"]) {
    let names;
    try {
      names = (await readdir(join(dir, sub))).sort();
    } catch {
      continue;
    }
    for (const n of names) {
      if (/\.test\.(ya?ml|json)$/i.test(n) || /^(test|scenario)\.(ya?ml|json)$/i.test(n)) out.push(join(dir, sub, n));
    }
  }
  return out;
}

// src/scenario.js
import { readFile as readFile2 } from "node:fs/promises";

// src/yaml.js
var YamlError = class extends Error {
  constructor(message, line) {
    super(line ? `line ${line}: ${message}` : message);
    this.line = line;
  }
};
function parseYaml(text) {
  const lines = [];
  String(text).replace(/\r\n?/g, "\n").split("\n").forEach((raw, i) => {
    if (/^\s*\t/.test(raw)) throw new YamlError("use spaces, not tabs, to indent", i + 1);
    const body = stripComment(raw);
    if (!body.trim() || body.trim() === "---") return;
    const indent = body.length - body.trimStart().length;
    lines.push({ indent, text: body.trim(), n: i + 1 });
  });
  if (!lines.length) return null;
  const state = { lines, i: 0 };
  const value = parseBlock(state, lines[0].indent);
  if (state.i < lines.length) throw new YamlError("unexpected indentation", lines[state.i].n);
  return value;
}
function stripComment(line) {
  let q = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === q) {
        if (q === "'" && line[i + 1] === "'") {
          i++;
          continue;
        }
        q = null;
      } else if (c === "\\" && q === '"') i++;
    } else if (c === '"' || c === "'") {
      if (i === 0 || /[\s:[{,-]/.test(line[i - 1])) q = c;
    } else if (c === "#" && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).replace(/\s+$/, "");
    }
  }
  return line.replace(/\s+$/, "");
}
function parseBlock(state, indent) {
  const line = state.lines[state.i];
  return isListItem(line.text) ? parseList(state, indent) : parseMap(state, indent);
}
var isListItem = (t) => t === "-" || t.startsWith("- ");
function parseList(state, indent) {
  const out = [];
  while (state.i < state.lines.length) {
    const line = state.lines[state.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw new YamlError("unexpected indentation", line.n);
    if (!isListItem(line.text)) throw new YamlError('expected a "- " list item', line.n);
    const rest = line.text.slice(1).trimStart();
    if (!rest) {
      state.i++;
      const next = state.lines[state.i];
      out.push(next && next.indent > indent ? parseBlock(state, next.indent) : null);
      continue;
    }
    const inner = line.indent + (line.text.length - rest.length);
    if (splitKey(rest, line.n)) {
      state.lines[state.i] = { indent: inner, text: rest, n: line.n };
      out.push(parseMap(state, inner));
    } else if (isListItem(rest)) {
      state.lines[state.i] = { indent: inner, text: rest, n: line.n };
      out.push(parseList(state, inner));
    } else {
      out.push(parseScalarOrFlow(rest, line.n));
      state.i++;
    }
  }
  return out;
}
function parseMap(state, indent) {
  const out = {};
  while (state.i < state.lines.length) {
    const line = state.lines[state.i];
    if (line.indent < indent) break;
    if (line.indent > indent) throw new YamlError("unexpected indentation", line.n);
    if (isListItem(line.text)) throw new YamlError("a list item can't sit beside map keys", line.n);
    const kv = splitKey(line.text, line.n);
    if (!kv) throw new YamlError(`expected "key: value", got "${line.text}"`, line.n);
    if (Object.prototype.hasOwnProperty.call(out, kv.key)) throw new YamlError(`"${kv.key}" appears twice`, line.n);
    state.i++;
    if (kv.value === "") {
      const next = state.lines[state.i];
      if (next && (next.indent > indent || next.indent === indent && isListItem(next.text))) {
        out[kv.key] = parseBlock(state, next.indent);
      } else out[kv.key] = null;
    } else {
      out[kv.key] = parseScalarOrFlow(kv.value, line.n);
    }
  }
  return out;
}
function splitKey(text, n) {
  let key, rest;
  if (text[0] === '"' || text[0] === "'") {
    const end = quotedEnd(text, 0);
    if (end < 0) return null;
    if (text[end + 1] !== ":") return null;
    key = parseQuoted(text.slice(0, end + 1), n);
    rest = text.slice(end + 2);
  } else {
    if (text[0] === "{" || text[0] === "[") return null;
    const m = /^([^:]*?):(\s|$)/.exec(text);
    if (!m) return null;
    key = m[1].trim();
    rest = text.slice(m[1].length + 1);
  }
  if (rest && !/^\s/.test(rest)) return null;
  return { key, value: rest.trim() };
}
function quotedEnd(text, start) {
  const q = text[start];
  for (let i = start + 1; i < text.length; i++) {
    if (q === '"' && text[i] === "\\") {
      i++;
      continue;
    }
    if (text[i] === q) {
      if (q === "'" && text[i + 1] === "'") {
        i++;
        continue;
      }
      return i;
    }
  }
  return -1;
}
function parseQuoted(s, n) {
  if (s[0] === "'") return s.slice(1, -1).replace(/''/g, "'");
  try {
    return JSON.parse(s);
  } catch {
    throw new YamlError(`bad string ${s}`, n);
  }
}
function parseScalarOrFlow(s, n) {
  if (s[0] === "{" || s[0] === "[") {
    const p = { s, i: 0, n };
    const v = parseFlow(p);
    skipWs(p);
    if (p.i < s.length) throw new YamlError(`unexpected "${s.slice(p.i)}"`, n);
    return v;
  }
  return parseScalar(s, n);
}
function parseScalar(s, n) {
  s = s.trim();
  if (s[0] === "|" || s[0] === ">") throw new YamlError("multi-line strings (| and >) aren't supported; use a quoted string", n);
  if (s[0] === "&" || s[0] === "*" || s[0] === "!") throw new YamlError("anchors, aliases and tags aren't supported", n);
  if (s[0] === '"' || s[0] === "'") {
    if (quotedEnd(s, 0) !== s.length - 1) throw new YamlError(`bad string ${s}`, n);
    return parseQuoted(s, n);
  }
  if (s === "" || s === "~" || s === "null") return null;
  if (s === "true") return true;
  if (s === "false") return false;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s)) return Number(s);
  if (/^0x[0-9a-fA-F]+$/.test(s)) return parseInt(s, 16);
  return s;
}
function skipWs(p) {
  while (p.i < p.s.length && /\s/.test(p.s[p.i])) p.i++;
}
function parseFlow(p) {
  skipWs(p);
  const c = p.s[p.i];
  if (c === "{") {
    p.i++;
    const out = {};
    skipWs(p);
    if (p.s[p.i] === "}") {
      p.i++;
      return out;
    }
    for (; ; ) {
      skipWs(p);
      const key = String(parseFlowScalar(p, ":"));
      skipWs(p);
      if (p.s[p.i] !== ":") throw new YamlError(`expected ":" after "${key}"`, p.n);
      p.i++;
      out[key] = parseFlowValue(p, ",}");
      skipWs(p);
      if (p.s[p.i] === ",") {
        p.i++;
        continue;
      }
      if (p.s[p.i] === "}") {
        p.i++;
        return out;
      }
      throw new YamlError('expected "," or "}"', p.n);
    }
  }
  if (c === "[") {
    p.i++;
    const out = [];
    skipWs(p);
    if (p.s[p.i] === "]") {
      p.i++;
      return out;
    }
    for (; ; ) {
      out.push(parseFlowValue(p, ",]"));
      skipWs(p);
      if (p.s[p.i] === ",") {
        p.i++;
        continue;
      }
      if (p.s[p.i] === "]") {
        p.i++;
        return out;
      }
      throw new YamlError('expected "," or "]"', p.n);
    }
  }
  throw new YamlError('expected "{" or "["', p.n);
}
function parseFlowValue(p, stops) {
  skipWs(p);
  if (p.s[p.i] === "{" || p.s[p.i] === "[") return parseFlow(p);
  return parseFlowScalar(p, stops);
}
function parseFlowScalar(p, stops) {
  skipWs(p);
  if (p.s[p.i] === '"' || p.s[p.i] === "'") {
    const end = quotedEnd(p.s, p.i);
    if (end < 0) throw new YamlError("unterminated string", p.n);
    const v = parseQuoted(p.s.slice(p.i, end + 1), p.n);
    p.i = end + 1;
    return v;
  }
  let j = p.i;
  while (j < p.s.length && !stops.includes(p.s[j])) j++;
  const raw = p.s.slice(p.i, j);
  p.i = j;
  return parseScalar(raw, p.n);
}

// src/scenario.js
var ScenarioError = class extends Error {
};
var STEP_KINDS = ["wait-serial", "write-serial", "delay", "set-pin", "set-analog", "expect-pin", "wait-pin"];
var DEFAULT_TIMEOUT_MS = 3e4;
function parseDuration(v, what = "time") {
  if (typeof v === "number" && Number.isFinite(v) && v >= 0) return v;
  const m = /^\s*(\d+(?:\.\d+)?)\s*(ms|s|m|us)?\s*$/i.exec(String(v ?? ""));
  if (!m) throw new ScenarioError(`${what} "${v}" isn't a time like 500ms, 2s or 1m`);
  const n = Number(m[1]);
  const unit = (m[2] || "ms").toLowerCase();
  return unit === "us" ? n / 1e3 : unit === "s" ? n * 1e3 : unit === "m" ? n * 6e4 : n;
}
function parseLevel(v, where) {
  if (v === 1 || v === true || /^(1|high|on|true)$/i.test(String(v))) return 1;
  if (v === 0 || v === false || /^(0|low|off|false)$/i.test(String(v))) return 0;
  throw new ScenarioError(`${where}: value must be 0 or 1 (or low/high), got "${v}"`);
}
function textMatcher(v, where) {
  if (typeof v !== "string" && typeof v !== "number") throw new ScenarioError(`${where}: needs some text to wait for`);
  const s = String(v);
  const m = /^\/(.+)\/([gimsuy]*)$/.exec(s);
  if (m) {
    let re;
    try {
      re = new RegExp(m[1], m[2].replace("g", ""));
    } catch (e) {
      throw new ScenarioError(`${where}: bad pattern ${s}: ${e.message}`);
    }
    return { label: s, test: (line) => re.test(line) };
  }
  return { label: JSON.stringify(s), test: (line) => line.includes(s) };
}
function pinOf(arg, where) {
  if (arg && typeof arg === "object" && arg["part-id"] !== void 0) {
    throw new ScenarioError(`${where}: parts (part-id) aren't supported in tests yet; name the board pin instead, e.g. pin: 13`);
  }
  const pin = arg?.pin;
  if (pin === void 0 || pin === null || pin === "") throw new ScenarioError(`${where}: needs a pin, e.g. { pin: 13, value: 1 }`);
  return String(pin);
}
function boardsOf(v, source) {
  if (v === void 0 || v === null || v === "") return null;
  const list = (Array.isArray(v) ? v : String(v).split(/[\s,]+/)).map((b) => String(b).trim().toLowerCase()).filter(Boolean);
  if (!list.length) return null;
  for (const b of list) {
    if (!BOARDS[b]) throw new ScenarioError(`${source}: boards: "${b}" isn't a board. Boards: ${Object.keys(BOARDS).join(", ")}`);
  }
  return list;
}
var scenarioRunsOn = (scenario, board) => !scenario.boards || scenario.boards.includes(board);
function normalizeScenario(raw, source = "scenario") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ScenarioError(`${source}: expected a map with "steps"`);
  }
  const steps = raw.steps;
  if (!Array.isArray(steps) || !steps.length) throw new ScenarioError(`${source}: "steps" must be a list with at least one step`);
  const out = {
    name: raw.name ? String(raw.name) : source,
    timeoutMs: raw.timeout !== void 0 ? parseDuration(raw.timeout, `${source}: timeout`) : DEFAULT_TIMEOUT_MS,
    boards: boardsOf(raw.boards, source),
    steps: []
  };
  steps.forEach((s, i) => {
    const where = `${source} step ${i + 1}`;
    if (!s || typeof s !== "object" || Array.isArray(s)) throw new ScenarioError(`${where}: expected one "kind: value" entry`);
    const keys = Object.keys(s);
    if (keys.length !== 1) throw new ScenarioError(`${where}: expected one step kind, got ${keys.join(", ") || "none"}`);
    const kind = keys[0];
    const arg = s[kind];
    switch (kind) {
      case "wait-serial": {
        const opts = arg && typeof arg === "object" ? arg : { text: arg };
        out.steps.push({
          kind,
          match: textMatcher(opts.text, where),
          timeoutMs: opts.timeout !== void 0 ? parseDuration(opts.timeout, `${where} timeout`) : null
        });
        break;
      }
      case "write-serial":
        if (arg === null || arg === void 0 || typeof arg === "object") throw new ScenarioError(`${where}: needs the text to send`);
        out.steps.push({ kind, text: String(arg) });
        break;
      case "delay":
        out.steps.push({ kind, ms: parseDuration(arg, `${where} delay`) });
        break;
      case "set-pin":
      case "expect-pin":
        out.steps.push({ kind, pin: pinOf(arg, where), value: parseLevel(arg?.value, where) });
        break;
      case "wait-pin":
        out.steps.push({
          kind,
          pin: pinOf(arg, where),
          value: parseLevel(arg?.value, where),
          timeoutMs: arg?.timeout !== void 0 ? parseDuration(arg.timeout, `${where} timeout`) : null
        });
        break;
      case "set-analog": {
        const v = Number(arg?.value);
        if (!Number.isFinite(v) || v < 0 || v > 1023) throw new ScenarioError(`${where}: value must be 0..1023`);
        out.steps.push({ kind, pin: pinOf(arg, where), value: Math.round(v) });
        break;
      }
      default:
        throw new ScenarioError(`${where}: unknown step "${kind}". Steps: ${STEP_KINDS.join(", ")}`);
    }
  });
  return out;
}
function parseScenarioText(text, source = "scenario") {
  let raw;
  if (/\.json$/i.test(source)) {
    try {
      raw = JSON.parse(text);
    } catch (e) {
      throw new ScenarioError(`${source}: ${e.message}`);
    }
  } else {
    try {
      raw = parseYaml(text);
    } catch (e) {
      throw new ScenarioError(`${source}: ${e.message}`);
    }
  }
  return normalizeScenario(raw, source);
}
async function loadScenario(path) {
  let text;
  try {
    text = await readFile2(path, "utf8");
  } catch (e) {
    throw new ScenarioError(`can't read ${path}: ${e.code || e.message}`);
  }
  return parseScenarioText(text, path);
}

// src/compile.js
var BuildError = class extends Error {
  constructor(message, { status, code, log } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.log = log;
  }
};
async function compileProject(project, board, { url, token, fetchImpl = fetch } = {}) {
  const fd = new FormData();
  fd.append("board", board);
  fd.append("source", new Blob([project.source], { type: "text/plain" }), "sketch.ino");
  if (project.libs.length) fd.append("libs", project.libs.join(","));
  for (const f of project.files) fd.append("files", new Blob([f.content], { type: "text/plain" }), f.name);
  for (const z of project.libZips) fd.append("libzip", new Blob([z.buffer]), z.name);
  const headers = { "X-Pulse-Surface": "ci" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetchImpl(`${url.replace(/\/+$/, "")}/compile`, { method: "POST", body: fd, headers });
  } catch (e) {
    throw new BuildError(`couldn't reach the compile server at ${url}: ${e.message}`);
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new BuildError(`the compile server answered HTTP ${res.status} with no build result`, { status: res.status });
  }
  if (!data.success || !data.binary) {
    const log = data.log || "";
    throw new BuildError(buildMessage(res.status, data), { status: res.status, code: data.error, log });
  }
  return { firmware: Buffer.from(data.binary, "base64"), filename: data.filename, log: data.log || "" };
}
function buildMessage(status, data) {
  switch (data.error) {
    case "sign_in_required":
      return data.log || "CI builds need a PulseMIRA API key in PULSEMIRA_TOKEN";
    case "ci_minutes_used":
      return data.log || "this month's CI minutes are used up";
    case "pro_required":
      return data.log || "custom libraries need PulseMIRA Pro";
    case "rate_limited":
      return data.log || "too many builds; try again shortly";
    default:
      return status >= 500 && !data.log ? `the compile server failed (HTTP ${status})` : "the sketch didn't build";
  }
}

// src/usage.js
var base = (url) => url.replace(/\/+$/, "");
async function ciAllowance({ url, token, fetchImpl = fetch }) {
  let res;
  try {
    res = await fetchImpl(`${base(url)}/ci/allowance`, { headers: { Authorization: `Bearer ${token}` } });
  } catch (e) {
    throw new Error(`couldn't reach the compile server at ${url}: ${e.message}`);
  }
  if (res.status === 404) return null;
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error(data.log || "PULSEMIRA_TOKEN isn't a PulseMIRA API key that works; make one under API keys in the editor");
  if (!res.ok) return null;
  return data.ci ? data : null;
}
async function reportCiRun({ url, token, seconds, run = null, fetchImpl = fetch }) {
  if (!seconds && !run) return false;
  try {
    const res = await fetchImpl(`${base(url)}/ci/usage`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(run ? { seconds, run } : { seconds })
    });
    return res.ok;
  } catch {
    return false;
  }
}
var RUN_SERIAL_LINES = 200;
var RUN_SERIAL_CHARS = 8e3;
function lastOf(lines = []) {
  const out = [];
  let chars = 0;
  for (let i = lines.length - 1; i >= 0 && out.length < RUN_SERIAL_LINES; i--) {
    const line = String(lines[i]).slice(0, 500);
    if (chars + line.length + 1 > RUN_SERIAL_CHARS) break;
    chars += line.length + 1;
    out.unshift(line);
  }
  return { text: out.join("\n"), cut: out.length < lines.length };
}
function runSource(env = {}) {
  if (env.GITHUB_ACTIONS === "true") {
    const server = env.GITHUB_SERVER_URL || "https://github.com";
    return {
      ci: "github",
      repo: env.GITHUB_REPOSITORY || null,
      ref: env.GITHUB_REF_NAME || null,
      sha: env.GITHUB_SHA || null,
      url: env.GITHUB_REPOSITORY && env.GITHUB_RUN_ID ? `${server}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}` : null
    };
  }
  if (env.GITLAB_CI === "true") {
    return {
      ci: "gitlab",
      repo: env.CI_PROJECT_PATH || null,
      ref: env.CI_COMMIT_REF_NAME || null,
      sha: env.CI_COMMIT_SHA || null,
      url: env.CI_JOB_URL || null
    };
  }
  return env.CI ? { ci: "other" } : { ci: "local" };
}
function runReport({ board, results, env = {} }) {
  return {
    board,
    passed: results.every((r) => r.ok),
    source: runSource(env),
    scenarios: results.map((r) => {
      const serial = lastOf(r.serial);
      return {
        name: r.name,
        ok: !!r.ok,
        sim_ms: Math.round(r.simMs || 0),
        message: r.ok ? null : r.message || null,
        serial: serial.text,
        serial_cut: serial.cut
      };
    })
  };
}

// src/runner.js
var SLICE_MS = 5;
var StepFailure = class extends Error {
  constructor(index, label, message, atMs) {
    super(message);
    this.index = index;
    this.label = label;
    this.atMs = atMs;
  }
};
var SerialWatch = class {
  constructor(onLine = () => {
  }) {
    this.lines = [];
    this.open = /* @__PURE__ */ new Map();
    this.openMatched = /* @__PURE__ */ new Set();
    this.cursor = 0;
    this.onLine = onLine;
  }
  push({ line, partial, stream = "" }) {
    if (partial) {
      this.open.set(stream, line);
      return;
    }
    this.open.delete(stream);
    this.lines.push(line);
    if (this.openMatched.delete(stream)) this.cursor = this.lines.length;
    this.onLine(line);
  }
  find(match) {
    for (let i = this.cursor; i < this.lines.length; i++) {
      if (match.test(this.lines[i])) {
        this.cursor = i + 1;
        return this.lines[i];
      }
    }
    for (const [stream, text] of this.open) {
      if (!this.openMatched.has(stream) && match.test(text)) {
        this.openMatched.add(stream);
        this.cursor = this.lines.length;
        return text;
      }
    }
    return null;
  }
  // Everything printed, the unfinished lines included.
  all() {
    return [...this.lines, ...this.open.values()];
  }
  tail(n = 5) {
    const t = this.lines.slice(-n);
    for (const text of this.open.values()) t.push(text);
    return t.slice(-n);
  }
};
var fmtMs = (ms) => ms >= 1e3 ? `${(ms / 1e3).toFixed(ms % 1e3 ? 3 : 0).replace(/\.?0+$/, "")}s` : `${Math.round(ms)}ms`;
function describeStep(s) {
  switch (s.kind) {
    case "wait-serial":
      return `wait-serial ${s.match.label}`;
    case "write-serial":
      return `write-serial ${JSON.stringify(s.text)}`;
    case "delay":
      return `delay ${fmtMs(s.ms)}`;
    case "set-pin":
      return `set-pin ${s.pin} = ${s.value}`;
    case "set-analog":
      return `set-analog ${s.pin} = ${s.value}`;
    case "expect-pin":
      return `expect-pin ${s.pin} = ${s.value}`;
    case "wait-pin":
      return `wait-pin ${s.pin} = ${s.value}`;
    default:
      return s.kind;
  }
}
async function runScenario(session, serial, scenario, { onStep = () => {
}, sliceMs = SLICE_MS } = {}) {
  const t0 = session.simMs;
  const deadline = t0 + scenario.timeoutMs;
  const now = () => session.simMs - t0;
  const runUntil = async (done, limit) => {
    if (done()) return true;
    while (session.simMs < limit) {
      await session.runTo(Math.min(limit, session.simMs + sliceMs));
      if (done()) return true;
    }
    return false;
  };
  for (let i = 0; i < scenario.steps.length; i++) {
    const step = scenario.steps[i];
    const label = describeStep(step);
    const fail = (msg) => {
      throw new StepFailure(i, label, msg, now());
    };
    const limitFor = (t) => Math.min(deadline, t == null ? deadline : session.simMs + t);
    const timedOut = (t) => t != null && session.simMs + t <= deadline ? `within ${fmtMs(t)}` : `before the scenario's ${fmtMs(scenario.timeoutMs)} timeout`;
    if (session.simMs >= deadline) fail(`the scenario's ${fmtMs(scenario.timeoutMs)} timeout passed before this step`);
    switch (step.kind) {
      case "wait-serial": {
        const why = timedOut(step.timeoutMs);
        if (!await runUntil(() => serial.find(step.match) !== null, limitFor(step.timeoutMs))) {
          fail(`didn't see ${step.match.label} on serial ${why}`);
        }
        break;
      }
      case "write-serial":
        session.writeSerial(step.text);
        await session.sync();
        break;
      case "delay": {
        const target = session.simMs + step.ms;
        await session.runTo(Math.min(target, deadline));
        if (target > deadline) fail(`the scenario's ${fmtMs(scenario.timeoutMs)} timeout passed during this delay`);
        break;
      }
      case "set-pin":
        session.setPin(pinKey(session.board, step.pin), step.value);
        await session.sync();
        break;
      case "set-analog":
        session.setAnalog(analogChannel(session.board, pinKey(session.board, step.pin)), step.value);
        await session.sync();
        break;
      case "expect-pin": {
        const got = session.level(pinKey(session.board, step.pin));
        if (got !== step.value) fail(`pin ${step.pin} is ${got ? "HIGH" : "LOW"}, expected ${step.value ? "HIGH" : "LOW"}`);
        break;
      }
      case "wait-pin": {
        const key = pinKey(session.board, step.pin);
        const why = timedOut(step.timeoutMs);
        if (!await runUntil(() => session.level(key) === step.value, limitFor(step.timeoutMs))) {
          fail(`pin ${step.pin} didn't go ${step.value ? "HIGH" : "LOW"} ${why}`);
        }
        break;
      }
      default:
        fail(`unknown step ${step.kind}`);
    }
    onStep({ index: i, label, atMs: now() });
  }
  return { simMs: now() };
}

// src/sim/localSession.js
import { Worker } from "node:worker_threads";
import { fileURLToPath } from "node:url";
var BUNDLED = true;
var PUBLIC_DIR = BUNDLED ? fileURLToPath(new URL("./", import.meta.url)) : fileURLToPath(new URL("../../../web/public/", import.meta.url));
var workerUrl = (engine) => BUNDLED ? new URL(engine === "avr" ? "./avrWorker.mjs" : "./picoWorker.mjs", import.meta.url) : new URL(engine === "avr" ? "./avrWorker.js" : "./picoWorker.js", import.meta.url);
var START_TIMEOUT_MS = 2e4;
var LocalSession = class {
  constructor(board, { onSerial = () => {
  } } = {}) {
    this.board = board;
    this.onSerial = onSerial;
    this.simMs = 0;
    this.pins = /* @__PURE__ */ new Map();
    this._waiters = [];
    this._error = null;
  }
  async start(firmware) {
    this._w = new Worker(workerUrl(this.board.engine), { workerData: { publicDir: PUBLIC_DIR } });
    this._w.on("message", (m) => this._onMessage(m));
    this._w.on("error", (e) => this._fail(new Error(`simulator crashed: ${e.message}`)));
    this._w.on("exit", (code) => {
      if (!this._stopping) this._fail(new Error(`simulator stopped (exit ${code})`));
    });
    const started = this._wait("started", START_TIMEOUT_MS);
    if (this.board.engine === "avr") {
      this._freq = 16e6;
      this._w.postMessage({
        type: "start",
        hexData: Buffer.from(firmware).toString("base64"),
        mcu: this.board.mcu,
        startPaused: true
      });
    } else {
      const bytes = new Uint8Array(firmware);
      this._w.postMessage({ type: "load", uf2: bytes });
    }
    await started;
    const first = await this._run(this.board.engine === "avr" ? { cycle: 0 } : { nanos: 0 });
    this._base = this.board.engine === "avr" ? 0 : first.nanos;
    this.simMs = 0;
  }
  // Run until `ms` of simulated time since the start.
  async runTo(ms) {
    if (ms < this.simMs) ms = this.simMs;
    const msg = this.board.engine === "avr" ? { cycle: Math.round(ms * this._freq / 1e3) } : { nanos: this._base + Math.round(ms * 1e6) };
    const r = await this._run(msg);
    this.simMs = this.board.engine === "avr" ? r.cycle * 1e3 / this._freq : (r.nanos - this._base) / 1e6;
  }
  // Bring the pin snapshot up to date without moving time on.
  sync() {
    return this.runTo(this.simMs);
  }
  level(key) {
    const p = this.pins.get(String(key));
    if (!p) throw new Error(`pin ${key} isn't on the ${this.board.name}`);
    return p.high ? 1 : 0;
  }
  setPin(key, high) {
    if (this.board.engine === "avr") {
      const p = this.pins.get(String(key));
      if (!p) throw new Error(`pin ${key} isn't on the ${this.board.name}`);
      this._w.postMessage({ type: "pin-set", pin: p.index, high: !!high });
    } else {
      this._w.postMessage({ type: "pin-set", pin: Number(key), high: !!high });
    }
  }
  setAnalog(channel, value) {
    this._w.postMessage(this.board.engine === "avr" ? { type: "analog-set", channel, value } : { type: "analog-set", pin: channel, value });
  }
  writeSerial(text) {
    this._w.postMessage({ type: "serial-send", text: String(text) });
  }
  async stop() {
    this._stopping = true;
    if (this._w) await this._w.terminate().catch(() => {
    });
    this._w = null;
  }
  _run(msg) {
    if (this._error) return Promise.reject(this._error);
    const p = this._wait("ran");
    this._w.postMessage({ type: "run-until", ...msg });
    return p;
  }
  _wait(type, timeoutMs) {
    return new Promise((resolve2, reject) => {
      const w = { type, resolve: resolve2, reject };
      if (timeoutMs) {
        w.timer = setTimeout(() => {
          this._waiters = this._waiters.filter((x) => x !== w);
          reject(new Error(`the simulator didn't start within ${timeoutMs / 1e3}s`));
        }, timeoutMs);
      }
      this._waiters.push(w);
    });
  }
  _settle(type, value) {
    const hit = this._waiters.filter((w) => w.type === type);
    this._waiters = this._waiters.filter((w) => w.type !== type);
    for (const w of hit) {
      clearTimeout(w.timer);
      w.resolve(value);
    }
  }
  _fail(err) {
    if (this._error) return;
    this._error = err;
    const all = this._waiters;
    this._waiters = [];
    for (const w of all) {
      clearTimeout(w.timer);
      w.reject(err);
    }
  }
  _onMessage(m) {
    switch (m?.type) {
      case "started":
        this._settle("started", m);
        break;
      case "ran":
        this._settle("ran", m);
        break;
      case "pins":
        for (const p of m.pins || []) {
          this.pins.set(String(p.key), { index: p.pin, high: !!p.high, output: !!p.output, duty: p.duty ?? null });
        }
        break;
      case "serial":
        this.onSerial({ line: m.line, partial: !!m.partial, stream: m.stream || "" });
        break;
      case "error":
        this._fail(new Error(m.message || "simulator error"));
        break;
      default:
        break;
    }
  }
};

// src/sim/esp32Session.js
var START_TIMEOUT_MS2 = 3e4;
var Esp32Session = class {
  constructor(board, { url, token, onSerial = () => {
  } } = {}) {
    this.board = board;
    this.url = url;
    this.token = token;
    this.onSerial = onSerial;
    this.simMs = 0;
    this.pins = /* @__PURE__ */ new Map();
    this._error = null;
  }
  async start(firmware) {
    if (typeof WebSocket !== "function") throw new Error("ESP32 tests need Node 22 or newer (for WebSocket)");
    if (!this.url) throw new Error("ESP32 tests need the ESP32 simulator address: set PULSEMIRA_ESP32_URL (wss://\u2026)");
    if (!this.token) throw new Error("ESP32 tests need a PulseMIRA API key in PULSEMIRA_TOKEN");
    await new Promise((resolve2, reject) => {
      const ws = this._ws = new WebSocket(this.url);
      const timer = setTimeout(() => reject(new Error("the ESP32 simulator didn't start within 30s")), START_TIMEOUT_MS2);
      ws.onopen = () => this._send({
        type: "load",
        flash: Buffer.from(firmware).toString("base64"),
        board: this.board.name,
        surface: "ci",
        credential: this.token
      });
      ws.onerror = () => {
        clearTimeout(timer);
        reject(this._error || new Error("couldn't reach the ESP32 simulator"));
      };
      ws.onclose = () => {
        clearTimeout(timer);
        if (!this._started) reject(this._error || new Error("the ESP32 simulator closed before the board started"));
        else if (!this._stopping && !this._error) this._error = new Error("the ESP32 simulator closed the session");
      };
      ws.onmessage = (e) => {
        let m;
        try {
          m = JSON.parse(e.data);
        } catch {
          return;
        }
        if (m.type === "started") {
          clearTimeout(timer);
          this._started = true;
          this._t0 = Date.now();
          this._send({ type: "resume" });
          resolve2();
        } else if (m.type === "error") {
          this._error = new Error(m.message || "ESP32 simulator error");
          if (!this._started) {
            clearTimeout(timer);
            reject(this._error);
          }
        } else if (m.type === "pins") {
          for (const [k, v] of Object.entries(m.map || {})) this.pins.set(String(k), v === "high" || v === 1 || v === true ? 1 : 0);
        } else if (m.type === "serial") {
          this.onSerial({ line: m.line, partial: !!m.partial, stream: m.stream || "" });
        }
      };
    });
  }
  async runTo(ms) {
    if (this._error) throw this._error;
    const wait = this._t0 + ms - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (this._error) throw this._error;
    this.simMs = Date.now() - this._t0;
  }
  // Changes travel over the network; give them a moment to land.
  async sync() {
    await this.runTo(this.simMs + 50);
  }
  level(key) {
    return this.pins.get(String(key)) ?? 0;
  }
  setPin(key, high) {
    this._send({ type: "pin_set", pin: Number(key), high: !!high });
  }
  setAnalog(gpio, value) {
    this._send({ type: "adc_inject", pin: gpio, mv: Math.round(value / 1023 * 3300) });
  }
  writeSerial(text) {
    this._send({ type: "uart_tx", text: String(text) });
  }
  async stop() {
    this._stopping = true;
    try {
      this._send({ type: "stop" });
    } catch {
    }
    try {
      this._ws?.close();
    } catch {
    }
  }
  _send(obj) {
    if (this._ws && this._ws.readyState === 1) this._ws.send(JSON.stringify(obj));
  }
};

// src/junit.js
var esc = (s) => String(s).replace(/[<>&"']/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;" })[c]).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");
function junitXml(results, suite = "pulsemira") {
  const failures = results.filter((r) => !r.ok).length;
  const time = results.reduce((a, r) => a + (r.wallMs || 0), 0) / 1e3;
  const groups = /* @__PURE__ */ new Map();
  for (const r of results) {
    const name = r.board ? `${suite}-${r.board}` : suite;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(r);
  }
  if (!groups.size) groups.set(suite, []);
  const suites = [...groups].map(([name, rs]) => {
    const f = rs.filter((r) => !r.ok).length;
    const t = rs.reduce((a, r) => a + (r.wallMs || 0), 0) / 1e3;
    const cases = rs.map((r) => {
      const head = `    <testcase classname="${esc(name)}" name="${esc(r.name)}" time="${((r.wallMs || 0) / 1e3).toFixed(3)}"`;
      if (r.ok) return `${head}/>`;
      return `${head}>
      <failure message="${esc(r.message)}">${esc(r.detail || r.message)}</failure>
    </testcase>`;
    });
    return `  <testsuite name="${esc(name)}" tests="${rs.length}" failures="${f}" time="${t.toFixed(3)}">
${cases.join("\n")}${cases.length ? "\n" : ""}  </testsuite>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<testsuites tests="${results.length}" failures="${failures}" time="${time.toFixed(3)}">
${suites.join("\n")}
</testsuites>
`;
}

// src/cli.js
var VERSION = "1.1.0";
var DEFAULT_COMPILE_URL = "https://pulse-compiler-production.up.railway.app";
var DEFAULT_ESP32_URL = "wss://run.mira.pulsecoreengineering.com";
var HELP = `pulsemira ${VERSION} \u2014 build and test Arduino sketches with PulseMIRA

Usage:
  pulsemira test [folder] [options]      build the sketch and run its test scenarios
  pulsemira compile [folder] [options]   only build it

Options:
  -b, --board <name>       ${Object.keys(BOARDS).join(", ")} (or "board" in pulsemira.json);
                           "all" for every board, or a list such as uno,pico
  -s, --scenario <file>    a scenario to run; repeat for more (default: *.test.yaml)
      --sketch <file>      which .ino is the sketch, if the folder has several
      --firmware <file>    test this .hex/.uf2/.bin instead of building
      --timeout <time>     override every scenario's timeout, e.g. 20s
      --junit <file>       also write results as JUnit XML
  -o, --out <file>         compile: where to save the firmware
  -q, --quiet              don't print the board's serial output
      --compile-url <url>  compile server (or PULSEMIRA_COMPILE_URL)
      --esp32-url <url>    ESP32 simulator, wss://\u2026 (or PULSEMIRA_ESP32_URL;
                           default ${DEFAULT_ESP32_URL})
  -h, --help               show this
  -v, --version            show the version

With several boards, the sketch is built and tested on each one in turn,
and a pass/fail line is printed for each board. The exit code is the most
serious one: 3 a board didn't build, 2 setup, 1 a test failed. A scenario
with "boards: [uno, nano]" runs only on those boards. Each board's runs use
CI minutes.

Your PulseMIRA API key goes in the PULSEMIRA_TOKEN environment variable
(make one under API keys in the editor). Builds and ESP32 runs need it.
`;
function parseArgs(argv) {
  const a = { _: [], scenarios: [] };
  const takes = {
    "-b": "board",
    "--board": "board",
    "-s": "scenario",
    "--scenario": "scenario",
    "--sketch": "sketch",
    "--firmware": "firmware",
    "--timeout": "timeout",
    "--junit": "junit",
    "-o": "out",
    "--out": "out",
    "--compile-url": "compileUrl",
    "--esp32-url": "esp32Url"
  };
  for (let i = 0; i < argv.length; i++) {
    let arg = argv[i];
    let inline = null;
    const eq = arg.startsWith("--") ? arg.indexOf("=") : -1;
    if (eq > 0) {
      inline = arg.slice(eq + 1);
      arg = arg.slice(0, eq);
    }
    if (takes[arg]) {
      const v = inline ?? argv[++i];
      if (v === void 0) throw new UsageError(`${arg} needs a value`);
      if (takes[arg] === "scenario") a.scenarios.push(v);
      else a[takes[arg]] = v;
    } else if (arg === "-q" || arg === "--quiet") a.quiet = true;
    else if (arg === "-h" || arg === "--help") a.help = true;
    else if (arg === "-v" || arg === "--version") a.version = true;
    else if (arg.startsWith("-")) throw new UsageError(`unknown option ${arg}`);
    else a._.push(arg);
  }
  return a;
}
var UsageError = class extends Error {
};
async function main(argv, { env = process.env, out = process.stdout, err = process.stderr } = {}) {
  const say = (s = "") => out.write(s + "\n");
  const warn = (s) => err.write(s + "\n");
  let args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    warn(`pulsemira: ${e.message}

${HELP}`);
    return 2;
  }
  if (args.version) {
    say(VERSION);
    return 0;
  }
  const [command = "help", folder = "."] = args._;
  if (args.help || command === "help") {
    say(HELP);
    return 0;
  }
  if (command !== "test" && command !== "compile") {
    warn(`pulsemira: unknown command "${command}"

${HELP}`);
    return 2;
  }
  const url = args.compileUrl || env.PULSEMIRA_COMPILE_URL || DEFAULT_COMPILE_URL;
  const token = (env.PULSEMIRA_TOKEN || "").trim();
  try {
    const project = await loadProject(folder, { board: args.board, sketch: args.sketch });
    if (!project.board) throw new UsageError('say which board with --board (or "board" in pulsemira.json)');
    const boards = parseBoards(project.board).map(boardInfo);
    if (!boards.length) throw new UsageError('say which board with --board (or "board" in pulsemira.json)');
    const several = boards.length > 1;
    if (several && args.firmware) throw new UsageError("--firmware is one board's file; test it with a single --board");
    if (several && args.out) throw new UsageError("--out saves one board's file; leave it out and each board's firmware is saved as <board>-<name>");
    if (several && !token) throw new UsageError("testing several boards builds the sketch on PulseMIRA for each one, which needs a PulseMIRA API key in PULSEMIRA_TOKEN");
    let firmware;
    if (args.firmware) {
      firmware = await readFile3(args.firmware).catch((e) => {
        throw new UsageError(`can't read ${args.firmware}: ${e.code || e.message}`);
      });
      checkFirmwareKind(boards[0], args.firmware);
    }
    if (command === "compile") {
      if (!several) {
        const board = boards[0];
        const built = await build(project, board, { url, token, say, quiet: args.quiet });
        const file = args.out || built.filename || `firmware${firmwareExt(board)}`;
        await writeFile(file, built.firmware);
        say(`Saved ${file} (${built.firmware.length} bytes)`);
        return 0;
      }
      const summary2 = [];
      for (const board of boards) {
        say(`
\u2501\u2501 ${board.name} \u2501\u2501`);
        try {
          const built = await build(project, board, { url, token, say, quiet: args.quiet });
          const file = `${board.name}-${built.filename || `firmware${firmwareExt(board)}`}`;
          await writeFile(file, built.firmware);
          say(`Saved ${file} (${built.firmware.length} bytes)`);
          summary2.push({ board: board.name, code: 0, text: `built, saved ${file}` });
        } catch (e) {
          if (!(e instanceof BuildError)) throw e;
          if (e.log) warn(e.log.trimEnd());
          warn(`pulsemira: ${board.name}: ${e.message}`);
          summary2.push({ board: board.name, code: buildErrorCode(e), text: `didn't build: ${e.message}` });
          if (buildErrorCode(e) === 2) break;
        }
      }
      printBoardSummary(say, summary2, boards);
      return worstCode(summary2);
    }
    const files = args.scenarios.length ? args.scenarios : project.scenarios || await findScenarios(project.dir);
    if (!files.length) throw new UsageError(`no test scenarios: add a *.test.yaml file to ${project.rel(project.dir)} or pass --scenario`);
    const scenarios = [];
    for (const f of files) scenarios.push(await loadScenario(f));
    const timeoutOverride = args.timeout ?? project.timeout;
    if (timeoutOverride != null) {
      const ms = parseDuration(timeoutOverride, "--timeout");
      for (const s of scenarios) s.timeoutMs = ms;
    }
    if (!boards.some((b) => scenarios.some((s) => scenarioRunsOn(s, b.name)))) {
      throw new UsageError(`none of the scenarios runs on ${boards.map((b) => b.name).join(", ")} (see "boards:" in each scenario)`);
    }
    let allowance = null;
    if (token) {
      allowance = await ciAllowance({ url, token });
      const ci = allowance?.ci;
      if (ci?.enforced && ci.left_s <= 0) {
        warn(`pulsemira: this month's ${Math.round(ci.limit_s / 60)} CI minutes are used up` + (allowance.plan === "pro" ? "." : ". PulseMIRA Pro includes more."));
        return 2;
      }
    } else if (boards[0].engine === "esp32") {
      throw new UsageError("ESP32 tests need a PulseMIRA API key in PULSEMIRA_TOKEN");
    }
    const ctx = { project, scenarios, firmware, args, env, url, token, allowance, say, warn };
    if (!several) {
      const r = await testBoard(boards[0], ctx);
      if (r.error) throw r.error;
      const failed = r.results.filter((x) => !x.ok);
      say(`
${r.results.length - failed.length} passed, ${failed.length} failed` + (allowance?.ci ? ` \xB7 ${fmtMinutes(r.ciSeconds)} of CI time used` : ""));
      if (args.junit) await writeFile(args.junit, junitXml(r.results));
      return failed.length ? 1 : 0;
    }
    const summary = [];
    const allResults = [];
    let ciSeconds = 0;
    for (const board of boards) {
      say(`
\u2501\u2501 ${board.name} \u2501\u2501`);
      const r = await testBoard(board, ctx);
      ciSeconds += r.ciSeconds;
      allResults.push(...r.results.map((x) => ({ ...x, board: board.name })));
      if (r.skipped) {
        summary.push({ board: board.name, code: 0, skipped: true, text: "skipped: no scenario for this board" });
        continue;
      }
      if (r.error) {
        const code = r.error instanceof BuildError ? buildErrorCode(r.error) : 2;
        if (r.error instanceof BuildError && r.error.log) warn(r.error.log.trimEnd());
        warn(`pulsemira: ${board.name}: ${r.error.message}`);
        allResults.push({ board: board.name, name: "build", ok: false, simMs: 0, wallMs: 0, message: r.error.message });
        summary.push({ board: board.name, code, text: `${code === 3 ? "didn't build" : "couldn't run"}: ${r.error.message}` });
        if (code === 2) break;
        continue;
      }
      const failed = r.results.filter((x) => !x.ok).length;
      summary.push({
        board: board.name,
        code: failed ? 1 : 0,
        text: `${r.results.length - failed} passed, ${failed} failed`
      });
    }
    printBoardSummary(say, summary, boards, allowance?.ci ? ` \xB7 ${fmtMinutes(ciSeconds)} of CI time used` : "");
    if (args.junit) await writeFile(args.junit, junitXml(allResults));
    return worstCode(summary);
  } catch (e) {
    if (e instanceof BuildError) {
      if (e.log) warn(e.log.trimEnd());
      warn(`pulsemira: ${e.message}`);
      return buildErrorCode(e);
    }
    if (e instanceof UsageError || e instanceof ProjectError || e instanceof ScenarioError) {
      warn(`pulsemira: ${e.message}`);
      return 2;
    }
    warn(`pulsemira: ${e.message}`);
    return 2;
  }
}
async function testBoard(board, { project, scenarios, firmware, args, env, url, token, allowance, say }) {
  const mine = scenarios.filter((s) => scenarioRunsOn(s, board.name));
  if (!mine.length) {
    say(`No scenario runs on the ${board.name}, so it's skipped`);
    return { results: [], ciSeconds: 0, skipped: true };
  }
  if (mine.length < scenarios.length) say(`${scenarios.length - mine.length} scenario(s) skipped: not for the ${board.name}`);
  if (board.engine === "esp32" && !token) {
    return { results: [], ciSeconds: 0, error: new UsageError("ESP32 tests need a PulseMIRA API key in PULSEMIRA_TOKEN") };
  }
  try {
    if (!firmware) firmware = (await build(project, board, { url, token, say, quiet: args.quiet })).firmware;
  } catch (e) {
    if (e instanceof BuildError) return { results: [], ciSeconds: 0, error: e };
    throw e;
  }
  const results = [];
  let ciSeconds = 0;
  for (const scenario of mine) {
    say(`
\u25B6 ${scenario.name} (${board.name})`);
    const r = await runOne(board, firmware, scenario, { args, env, token, say });
    results.push(r);
    ciSeconds += Math.ceil(r.simMs / 1e3);
  }
  if (token && allowance) {
    await reportCiRun({ url, token, seconds: ciSeconds, run: runReport({ board: board.name, results, env }) });
  }
  return { results, ciSeconds };
}
function printBoardSummary(say, summary, boards, tail = "") {
  const width = Math.max(...boards.map((b) => b.name.length));
  say("\nBoards:");
  for (const s of summary) say(`  ${s.skipped ? "\u2013" : s.code ? "\u2717" : "\u2713"} ${s.board.padEnd(width)}  ${s.text}`);
  for (const b of boards.slice(summary.length)) say(`  \u2013 ${b.name.padEnd(width)}  not run`);
  const ran = summary.filter((s) => !s.skipped);
  const bad = ran.filter((s) => s.code).length;
  say(`
${ran.length - bad} of ${boards.length} boards passed, ${bad} failed` + (summary.length - ran.length ? `, ${summary.length - ran.length} skipped` : "") + (boards.length > summary.length ? `, ${boards.length - summary.length} not run` : "") + tail);
}
var worstCode = (summary) => summary.reduce((m, s) => Math.max(m, s.code), 0);
var buildErrorCode = (e) => e.code === "sign_in_required" || e.code === "ci_minutes_used" || e.code === "pro_required" ? 2 : 3;
var firmwareExt = (board) => board.engine === "avr" ? ".hex" : board.engine === "pico" ? ".uf2" : ".bin";
async function build(project, board, { url, token, say, quiet }) {
  say(`Building ${project.sketchName} for ${board.name}\u2026`);
  const t = Date.now();
  const built = await compileProject(project, board.name, { url, token });
  say(`Built in ${fmtMs(Date.now() - t)}`);
  if (!quiet && /warning:/i.test(built.log)) say(built.log.trimEnd());
  return built;
}
async function runOne(board, firmware, scenario, { args, env, token, say }) {
  const serial = new SerialWatch((line) => {
    if (!args.quiet) say(`  \u2502 ${line}`);
  });
  const onSerial = (m) => serial.push(m);
  const session = board.engine === "esp32" ? new Esp32Session(board, { url: args.esp32Url || env.PULSEMIRA_ESP32_URL || DEFAULT_ESP32_URL, token, onSerial }) : new LocalSession(board, { onSerial });
  const wall = Date.now();
  try {
    await session.start(firmware);
    const { simMs } = await runScenario(session, serial, scenario, {
      onStep: ({ label, atMs }) => say(`  \u2713 ${label}  (${fmtMs(atMs)})`)
    });
    say(`  PASS ${scenario.name} in ${fmtMs(simMs)} of simulated time`);
    return { name: scenario.name, ok: true, simMs, wallMs: Date.now() - wall, serial: serial.all() };
  } catch (e) {
    const simMs = session.simMs;
    if (e instanceof StepFailure) {
      const message = `step ${e.index + 1} (${e.label}): ${e.message}`;
      say(`  \u2717 ${e.label}  (${fmtMs(e.atMs)})
    ${e.message}`);
      const tail = serial.tail();
      if (tail.length) say(`    last serial output:
${tail.map((l) => `      ${l}`).join("\n")}`);
      say(`  FAIL ${scenario.name}`);
      return {
        name: scenario.name,
        ok: false,
        simMs,
        message,
        detail: [message, ...tail].join("\n"),
        wallMs: Date.now() - wall,
        serial: serial.all()
      };
    }
    say(`  \u2717 ${e.message}
  FAIL ${scenario.name}`);
    return { name: scenario.name, ok: false, simMs, message: e.message, wallMs: Date.now() - wall, serial: serial.all() };
  } finally {
    await session.stop();
  }
}
function checkFirmwareKind(board, file) {
  const ext = extname(file).toLowerCase();
  const want = firmwareExt(board);
  if (ext !== want) throw new UsageError(`${board.name} firmware should be a ${want} file, not ${ext || "a file with no extension"}`);
}
var fmtMinutes = (s) => s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;

// bin/pulsemira.mjs
main(process.argv.slice(2)).then((code) => {
  process.exitCode = code;
});
