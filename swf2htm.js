
"use strict";

const fs = require("fs");
const path = require("path");
const os = require("os");
const { spawn } = require("child_process");

const VERSION = "2.0.0";
const TEMPLATE_NAME = "ruffle-template.html";

function die(message) {
  console.error(`Error: ${message}`);
  process.exit(1);
}

function printHelp() {
  console.log(`
swf2htm v${VERSION}

Convert SWF files into standalone, offline Ruffle HTML files.

Usage:
  node swf2htm.js <file.swf> [more.swf ...] [options]

Options:
  -o, --out <file>       Output HTML file (only for one input)
  -t, --title <title>    HTML page title
      --open             Open generated HTML files
  -h, --help             Show this help

Examples:
  node swf2htm.js game.swf
  node swf2htm.js game.swf --open
  node swf2htm.js game.swf -o output.html -t "My Game"
  node swf2htm.js game1.swf game2.swf

The converter uses ${TEMPLATE_NAME} from the same folder.
No internet connection or local web server is required.
`);
}

function parseArgs(argv) {
  const args = {
    inputs: [],
    output: null,
    title: null,
    open: false,
    help: false
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];

    switch (arg) {
      case "-h":
      case "--help":
        args.help = true;
        break;

      case "-o":
      case "--out":
        if (!argv[i + 1]) {
          die(`Missing value after ${arg}.`);
        }

        args.output = argv[++i];
        break;

      case "-t":
      case "--title":
        if (!argv[i + 1]) {
          die(`Missing value after ${arg}.`);
        }

        args.title = argv[++i];
        break;

      case "--open":
        args.open = true;
        break;

      case "--ruffle-dir":
        die("--ruffle-dir is no longer used. Ruffle is embedded in the HTML template.");
        break;

      default:
        if (arg.startsWith("-")) {
          die(`Unknown option: ${arg}`);
        }

        args.inputs.push(arg);
        break;
    }
  }

  return args;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSwf(data) {
  if (!Buffer.isBuffer(data) || data.length < 8) {
    return false;
  }

  const signature = data.toString("ascii", 0, 3);

  return (
    signature === "FWS" ||
    signature === "CWS" ||
    signature === "ZWS"
  );
}

function decodeBase64Input(data, filePath) {
  let text = data.toString("utf8").trim();

  if (text.startsWith("data:")) {
    const comma = text.indexOf(",");

    if (comma === -1) {
      die(`Invalid data URI in ${filePath}.`);
    }

    text = text.slice(comma + 1);
  }

  text = text.replace(/\s+/g, "");
  text = text.replace(/-/g, "+").replace(/_/g, "/");

  if (!text.length) {
    die(`The input file is empty: ${filePath}`);
  }

  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) {
    die(`The input is neither a binary SWF nor valid Base64: ${filePath}`);
  }

  if (text.length % 4 === 1) {
    die(`Invalid Base64 length in ${filePath}.`);
  }

  const decoded = Buffer.from(text, "base64");

  if (!isSwf(decoded)) {
    die(`The decoded Base64 data does not contain a valid SWF header: ${filePath}`);
  }

  return decoded;
}

function readSwf(filePath) {
  if (!fs.existsSync(filePath)) {
    die(`Input file does not exist: ${filePath}`);
  }

  if (!fs.statSync(filePath).isFile()) {
    die(`Input path is not a file: ${filePath}`);
  }

  const raw = fs.readFileSync(filePath);

  if (isSwf(raw)) {
    return raw;
  }

  return decodeBase64Input(raw, filePath);
}

function loadTemplate() {
  const templatePath = path.join(__dirname, TEMPLATE_NAME);

  if (!fs.existsSync(templatePath)) {
    die(
      `Missing ${TEMPLATE_NAME}.\n` +
      `Place your working run.html beside swf2htm.js and rename it to ${TEMPLATE_NAME}.`
    );
  }

  const template = fs.readFileSync(templatePath, "utf8");

  if (!template.includes('id="swf-data"')) {
    die(`Invalid template: missing id="swf-data".`);
  }

  if (!/<title>[\s\S]*?<\/title>/i.test(template)) {
    die("Invalid template: missing <title> element.");
  }

  return template;
}

function createHtml(template, swfData, title) {
  const base64 = swfData.toString("base64");

  let html = template.replace(
    /(<script\b[^>]*\bid="swf-data"[^>]*>)[\s\S]*?(<\/script>)/i,
    (_, openingTag, closingTag) => {
      return openingTag + base64 + closingTag;
    }
  );

  html = html.replace(
    /<title>[\s\S]*?<\/title>/i,
    `<title>${escapeHtml(title)}</title>`
  );

  return html;
}

function openFile(filePath) {
  const absolutePath = path.resolve(filePath);

  let command;
  let args;

  if (process.platform === "win32") {
    command = "cmd.exe";
    args = ["/c", "start", "", absolutePath];
  } else if (process.platform === "darwin") {
    command = "open";
    args = [absolutePath];
  } else {
    command = "xdg-open";
    args = [absolutePath];
  }

  const child = spawn(command, args, {
    detached: true,
    stdio: "ignore",
    windowsHide: true
  });

  child.on("error", (error) => {
    console.error(`Could not open ${absolutePath}: ${error.message}`);
  });

  child.unref();
}

function getOutputPath(inputPath, customOutput, multipleInputs) {
  if (customOutput) {
    if (multipleInputs) {
      die("--out can only be used with one input file.");
    }

    return path.resolve(customOutput);
  }

  const absoluteInput = path.resolve(inputPath);
  const directory = path.dirname(absoluteInput);
  const stem = path.basename(absoluteInput, path.extname(absoluteInput));

  return path.join(directory, `${stem}.html`);
}

function convertFile(inputPath, outputPath, template, customTitle) {
  const swfData = readSwf(inputPath);

  const stem = path.basename(inputPath, path.extname(inputPath));
  const title = customTitle || stem;

  const html = createHtml(template, swfData, title);

  const outputDirectory = path.dirname(outputPath);

  fs.mkdirSync(outputDirectory, {
    recursive: true
  });

  if (fs.existsSync(outputPath)) {
    die(`Output file already exists: ${outputPath}`);
  }

  fs.writeFileSync(outputPath, html, "utf8");

  console.log(`Created: ${outputPath}`);
  console.log(`SWF size: ${(swfData.length / 1024 / 1024).toFixed(2)} MB`);
  console.log(`HTML size: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB`);
  console.log(`Title: ${title}`);
  console.log("");
}

function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    printHelp();
    return;
  }

  if (args.inputs.length === 0) {
    printHelp();
    die("No input files specified.");
  }

  if (args.output && args.inputs.length > 1) {
    die("--out can only be used with one input file.");
  }

  const template = loadTemplate();

  for (const inputPath of args.inputs) {
    const outputPath = getOutputPath(
      inputPath,
      args.output,
      args.inputs.length > 1
    );

    convertFile(
      inputPath,
      outputPath,
      template,
      args.title
    );

    if (args.open) {
      openFile(outputPath);
    }
  }
}

main();
