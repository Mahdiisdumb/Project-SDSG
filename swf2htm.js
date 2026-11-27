"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { spawnSync } = require("node:child_process");

const RUFFLE_VERSION = "0.8.0";
const RUFFLE_PACKAGE = `@ruffle-rs/ruffle@${RUFFLE_VERSION}`;
const MAGIC = ["FWS", "CWS", "ZWS"];

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>@@TITLE@@</title>
<style>
html,body{height:100%;width:100%;margin:0;overflow:hidden;background:#000;overscroll-behavior:none;user-select:none}
#stage{position:fixed;inset:0;width:100%;height:100%}
ruffle-player{display:block;width:100%;height:100%}
#msg{position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;text-align:center;color:#ddd;font:16px/1.5 system-ui,sans-serif;background:#000}
#msg.hidden{display:none}
</style>
<script>
window.RufflePlayer = window.RufflePlayer || {};
window.RufflePlayer.config = {
  autoplay: "on",
  unmuteOverlay: "hidden",
  letterbox: "on",
  splashScreen: false,
  warnOnUnsupportedContent: false,
  logLevel: "error",
  contextMenu: "on"
};
</script>
<script src="./ruffle/ruffle.js"></script>
</head>
<body>
<div id="stage"></div>
<div id="msg">Loading Flash game…</div>
<script>
(async () => {
  const stage = document.getElementById("stage");
  const message = document.getElementById("msg");

  const showError = (text) => {
    message.textContent = text;
    message.classList.remove("hidden");
  };

  try {
    if (!window.RufflePlayer || !window.RufflePlayer.newest) {
      throw new Error("Ruffle could not be loaded. Make sure the ./ruffle folder is beside this HTML file.");
    }

    const encoded = "@@SWF@@";
    const binary = atob(encoded);
    const data = new Uint8Array(binary.length);

    for (let i = 0; i < binary.length; i++) {
      data[i] = binary.charCodeAt(i);
    }

    const player = window.RufflePlayer.newest().createPlayer();

    player.style.width = "100%";
    player.style.height = "100%";

    stage.appendChild(player);

    await player.ruffle().load({ data });

    message.classList.add("hidden");
  } catch (error) {
    showError("Could not play this game. " + (error && error.message ? error.message : String(error)));
  }
})();
</script>
</body>
</html>
`;

function die(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const result = {
    inputs: [],
    open: false,
    title: null,
    out: null,
    ruffleDir: null
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    if (arg === "-o" || arg === "--out") {
      if (!argv[i + 1]) die(`${arg} requires a path.`);
      result.out = argv[++i];
    } else if (arg === "-t" || arg === "--title") {
      if (!argv[i + 1]) die(`${arg} requires a title.`);
      result.title = argv[++i];
    } else if (arg === "--ruffle-dir") {
      if (!argv[i + 1]) die("--ruffle-dir requires a directory.");
      result.ruffleDir = argv[++i];
    } else if (arg === "--open") {
      result.open = true;
    } else if (arg === "-h" || arg === "--help") {
      console.log(`Usage:
  node swf2htm.js <file.swf> [more.swf ...] [-o output.html] [-t title] [--open]
  node swf2htm.js <file.swf> --ruffle-dir <extracted-ruffle-folder>

Options:
  -o, --out         Output HTML path (only for one input)
  -t, --title       HTML page title
      --ruffle-dir  Use an existing Ruffle distribution directory
      --open        Open generated HTML in your browser
  -h, --help        Show this help`);
      process.exit(0);
    } else if (arg.startsWith("-")) {
      die(`Unknown option: ${arg}`);
    } else {
      result.inputs.push(arg);
    }
  }

  if (result.inputs.length === 0) die("Provide at least one .swf file.");

  if (result.out && result.inputs.length > 1) {
    die("--out only works with a single input file.");
  }

  return result;
}

function readSwf(file) {
  let data;

  try {
    data = fs.readFileSync(file);
  } catch (error) {
    die(`Cannot read "${file}": ${error.message}`);
  }

  if (data.length >= 8 && MAGIC.includes(data.toString("ascii", 0, 3))) {
    return data;
  }

  let text = data.toString("utf8").replace(/^\uFEFF/, "").trim();

  text = text
    .replace(/^data:[^,]*,/i, "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    die(`"${file}" is not a SWF file or valid Base64-encoded SWF.`);
  }

  data = Buffer.from(text, "base64");

  if (data.length < 8 || !MAGIC.includes(data.toString("ascii", 0, 3))) {
    die(`"${file}" does not contain a valid SWF header.`);
  }

  return data;
}


function run(command, args, options = {}) {
  let result;

  if (process.platform === "win32") {
    const isNpm = command.toLowerCase() === "npm";

    if (isNpm) {
      const npmCmd = path.join(
        path.dirname(process.execPath),
        "npm.cmd"
      );

      result = spawnSync(
        process.env.ComSpec || "C:\\Windows\\System32\\cmd.exe",
        ["/d", "/c", npmCmd, ...args],
        {
          stdio: "inherit",
          windowsHide: true,
          ...options
        }
      );
    } else {
      result = spawnSync(command, args, {
        stdio: "inherit",
        windowsHide: true,
        shell: true,
        ...options
      });
    }
  } else {
    result = spawnSync(command, args, {
      stdio: "inherit",
      ...options
    });
  }

  if (result.error) {
    die(`Could not run ${command}: ${result.error.message}`);
  }

  if (result.status !== 0) {
    die(`${command} failed with exit code ${result.status}.`);
  }
}


function findRuffleRoot(root) {
  if (!fs.existsSync(root)) return null;

  const entries = fs.readdirSync(root, {
    withFileTypes: true
  });

  if (entries.some(entry => entry.isFile() && entry.name === "ruffle.js")) {
    return root;
  }

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name === "node_modules") continue;

    const found = findRuffleRoot(path.join(root, entry.name));

    if (found) return found;
  }

  return null;
}

function getRuffleAssets(localDir) {
  if (localDir) {
    const resolved = path.resolve(localDir);
    const root = findRuffleRoot(resolved);

    if (!root) {
      die(`No ruffle.js was found inside "${resolved}".`);
    }

    return root;
  }

  const cache = path.join(
    process.env.LOCALAPPDATA || path.join(os.homedir(), ".cache"),
    "swf2html-node",
    `ruffle-${RUFFLE_VERSION}`
  );

  const cachedRoot = findRuffleRoot(cache);

  if (cachedRoot) return cachedRoot;

  fs.mkdirSync(cache, { recursive: true });

  const temp = fs.mkdtempSync(
    path.join(os.tmpdir(), "ruffle-npm-")
  );

  try {
    console.error(`Downloading ${RUFFLE_PACKAGE}...`);

    run("npm", [
      "pack",
      RUFFLE_PACKAGE,
      "--pack-destination",
      temp
    ]);

    const tarball = fs.readdirSync(temp).find(
      name => name.endsWith(".tgz")
    );

    if (!tarball) {
      die("npm pack did not produce a package archive.");
    }

    const extractDir = path.join(temp, "extract");

    fs.mkdirSync(extractDir);

    run("tar", [
      "-xzf",
      path.join(temp, tarball),
      "-C",
      extractDir
    ]);

    const packageDir = path.join(extractDir, "package");

    const root = findRuffleRoot(packageDir);

    if (!root) {
      die("Downloaded Ruffle package did not contain ruffle.js.");
    }

    fs.cpSync(packageDir, cache, {
      recursive: true
    });

    const installedRoot = findRuffleRoot(cache);

    if (!installedRoot) {
      die("Could not locate installed Ruffle files.");
    }

    return installedRoot;
  } finally {
    fs.rmSync(temp, {
      recursive: true,
      force: true
    });
  }
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function openFile(file) {
  let command;
  let args;

  if (process.platform === "win32") {
    command = "cmd";
    args = ["/c", "start", "", file];
  } else if (process.platform === "darwin") {
    command = "open";
    args = [file];
  } else {
    command = "xdg-open";
    args = [file];
  }

  const child = spawnSync(command, args, {
    stdio: "ignore",
    windowsHide: true
  });

  if (child.error) {
    console.error(`Could not open browser: ${child.error.message}`);
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  const inputs = args.inputs.map(file => ({
    file,
    data: readSwf(file)
  }));

  const ruffleRoot = getRuffleAssets(args.ruffleDir);

  for (const item of inputs) {
    const absoluteInput = path.resolve(item.file);

    const stem = path.basename(
      item.file,
      path.extname(item.file)
    );

    const output = path.resolve(
      args.out || path.join(
        path.dirname(absoluteInput),
        `${stem}.html`
      )
    );

    if (output === absoluteInput) {
      die(`Refusing to overwrite input file "${output}".`);
    }

    const outputDir = path.dirname(output);
    const assetsDir = path.join(outputDir, "ruffle");

    fs.mkdirSync(outputDir, {
      recursive: true
    });

    fs.rmSync(assetsDir, {
      recursive: true,
      force: true
    });

    fs.cpSync(ruffleRoot, assetsDir, {
      recursive: true
    });

    const title = escapeHtml(args.title || stem);

    const html = HTML
      .replace("@@TITLE@@", title)
      .replace("@@SWF@@", item.data.toString("base64"));

    fs.writeFileSync(output, html, "utf8");

    console.log(`Created: ${output}`);
    console.log(`Ruffle version: ${RUFFLE_VERSION}`);
    console.log(`Game data: ${(item.data.length / 1024).toFixed(1)} KB`);

    if (args.open) {
      openFile(output);
    }
  }
}

main();
