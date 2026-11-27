const fs = require('fs');
const path = require('path');

const ROOT_DIR = 'C:\\Users\\Mahdi\\source\\repos\\Project-SDSG';
const ZIP_NAME = 'Project-SDSG.zip';

const ZIP_PATH = path.join(ROOT_DIR, ZIP_NAME);
const OUTPUT_DIR = 'D:\\BLD\\SDSG';
const OUTPUT_PATH = path.join(OUTPUT_DIR, ZIP_NAME);

if (!fs.existsSync(ZIP_PATH)) {
    console.error(`Error: ${ZIP_PATH} not found!`);
    process.exit(1);
}

if (!fs.existsSync(OUTPUT_DIR)) {
    fs.mkdirSync(OUTPUT_DIR, { recursive: true });
}

try {
    fs.renameSync(ZIP_PATH, OUTPUT_PATH);
    console.log(`Successfully moved ZIP to: ${OUTPUT_PATH}`);
} catch (error) {
    console.error(`Failed to move ZIP: ${error.message}`);
    process.exit(1);
}