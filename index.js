const puppeteer = require('puppeteer');
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const config = require('./config');

const DOWNLOAD_DIR = path.resolve(__dirname, 'downloads');
const TXT_FILE = path.resolve(__dirname, 'centralTxtFile.txt');

const {
    START_URL,
    TOTAL_IMAGES_TO_DOWNLOAD
} = config;

const DOWNLOAD_BTN_SELECTOR = 'div[role="toolbar"] button[title="Download"]:has(svg.lucide-arrow-down-to-line)';
const NEXT_BTN_SELECTOR = 'button[title="Next"], button[aria-label="Next"], .yarl__navigation_next';

// Ensure directories and files exist
if (!fs.existsSync(DOWNLOAD_DIR)) {
    fs.mkdirSync(DOWNLOAD_DIR);
}
if (!fs.existsSync(TXT_FILE)) {
    fs.writeFileSync(TXT_FILE, '');
}

function prompt(question) {
    const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
    });
    return new Promise(resolve => rl.question(question, ans => {
        rl.close();
        resolve(ans);
    }));
}

async function waitForDownload(downloadPath, initialFilesCount) {
    return new Promise((resolve, reject) => {
        let attempts = 0;
        const interval = setInterval(() => {
            attempts++;
            if (attempts > 120) { // 120 seconds timeout
                clearInterval(interval);
                reject(new Error('Download timeout'));
            }
            const files = fs.readdirSync(downloadPath);
            if (files.length > initialFilesCount) {
                // Find the new file
                const isDownloading = files.some(f => f.endsWith('.crdownload'));
                if (!isDownloading) {
                    clearInterval(interval);
                    // Return the most recently modified file (the new one)
                    const sortedFiles = files
                        .map(name => ({ name, time: fs.statSync(path.join(downloadPath, name)).mtime.getTime() }))
                        .sort((a, b) => b.time - a.time);
                    resolve(sortedFiles[0].name);
                }
            }
        }, 1000);
    });
}

(async () => {
    console.log('Launching browser...');
    const browser = await puppeteer.launch({
        headless: false, // UI visible so you can log in
        defaultViewport: null,
        userDataDir: path.resolve(__dirname, 'chrome-data')
    });
    
    const page = await browser.newPage();
    
    // Set up download path for the browser
    const client = await page.target().createCDPSession();
    await client.send('Page.setDownloadBehavior', {
        behavior: 'allow',
        downloadPath: DOWNLOAD_DIR,
    });

    console.log(`Navigating to ${START_URL}`);
    await page.goto(START_URL, { waitUntil: 'networkidle2' });

    console.log('\n======================================================');
    console.log('Please log in manually if required.');
    console.log('Navigate to the exact image where you want to start.');
    console.log('======================================================\n');
    await prompt('Press ENTER here in the console once you are ready to start the automation...');

    // Load existing downloaded records into a Set
    const downloadedRecords = new Set();
    const fileContent = fs.readFileSync(TXT_FILE, 'utf-8');
    fileContent.split('\n').forEach(line => {
        if (line.trim()) {
            const [filename] = line.split(',');
            // Example filename: 1_69ec55d98506641f4707aeb0.jpg
            const idPart = filename.split('.')[0]; 
            downloadedRecords.add(idPart);
        }
    });

    console.log(`Found ${downloadedRecords.size} previously downloaded images in text file.`);

    let downloadCount = 0;

    while (downloadCount < TOTAL_IMAGES_TO_DOWNLOAD) {
        // Give the page a moment to ensure URL is updated and buttons are interactable
        await new Promise(r => setTimeout(r, 1500));
        
        const currentUrl = page.url();
        const urlObj = new URL(currentUrl);
        const pageParam = urlObj.searchParams.get('page') || 'unknown';
        const imageIdParam = urlObj.searchParams.get('imageId') || 'unknown';
        
        if (imageIdParam === 'unknown') {
            console.log('Could not find imageId in URL. Waiting 2s and retrying...');
            await new Promise(r => setTimeout(r, 2000));
            continue;
        }

        const identifier = `${pageParam}_${imageIdParam}`;

        console.log(`\n[${downloadCount + 1}/${TOTAL_IMAGES_TO_DOWNLOAD}] Processing: ${identifier}`);

        if (downloadedRecords.has(identifier)) {
            console.log(`-> Already downloaded (${identifier}). Skipping...`);
        } else {
            console.log(`-> Not downloaded yet. Initiating download...`);
            
            const initialFiles = fs.readdirSync(DOWNLOAD_DIR);
            
            try {
                // Find and click the download button
                // If the generic selectors fail, we evaluate a script to find a button by text
                const clicked = await page.evaluate((sel) => {
                    const btn = document.querySelector(sel);
                    if (btn) {
                        btn.click();
                        return true;
                    }
                    // Fallback: try to find a button or link with download icon or text
                    const elements = Array.from(document.querySelectorAll('button, a, div[role="button"]'));
                    const dlElement = elements.find(el => el.innerText.toLowerCase().includes('download') || el.innerHTML.toLowerCase().includes('download'));
                    if (dlElement) {
                        dlElement.click();
                        return true;
                    }
                    return false;
                }, DOWNLOAD_BTN_SELECTOR);

                if (!clicked) {
                    throw new Error('Download button not found! Please update DOWNLOAD_BTN_SELECTOR in the script.');
                }

                console.log('-> Waiting for download to complete...');
                const newFilename = await waitForDownload(DOWNLOAD_DIR, initialFiles.length);
                
                const oldFilePath = path.join(DOWNLOAD_DIR, newFilename);
                const extension = path.extname(newFilename) || '.jpg';
                const finalFilename = `${identifier}${extension}`;
                const newFilePath = path.join(DOWNLOAD_DIR, finalFilename);
                
                fs.renameSync(oldFilePath, newFilePath);
                console.log(`-> Saved as: ${finalFilename}`);
                
                // Write to text file
                const recordLine = `${finalFilename},${currentUrl}\n`;
                fs.appendFileSync(TXT_FILE, recordLine);
                
                // Add to our Set
                downloadedRecords.add(identifier);
                
            } catch (err) {
                console.error('-> Error during download:', err.message);
                console.log('-> Pausing for 5 seconds before retrying or exiting...');
                await new Promise(r => setTimeout(r, 5000));
                // You can choose to break or continue here. We continue to try next.
            }
        }

        downloadCount++;

        console.log('-> Clicking Next...');
        try {
            const nextClicked = await page.evaluate((sel) => {
                const btn = document.querySelector(sel);
                if (btn) {
                    btn.click();
                    return true;
                }
                const elements = Array.from(document.querySelectorAll('button, div[role="button"], a'));
                // Common right arrow SVG path or class
                const nextEl = elements.find(el => el.getAttribute('aria-label') === 'Next' || el.getAttribute('aria-label') === 'Next image' || el.innerText.toLowerCase() === 'next' || el.innerHTML.includes('right'));
                if (nextEl) {
                    nextEl.click();
                    return true;
                }
                return false;
            }, NEXT_BTN_SELECTOR);

            if (!nextClicked) {
                console.error('-> Next button not found! Script might stall.');
            }
            
            // Wait for URL to change
            try {
                await page.waitForFunction((oldUrl) => window.location.href !== oldUrl, { timeout: 5000 }, currentUrl);
            } catch (e) {
                console.log('-> URL did not change within 5s after clicking next. It might be the last image or button click failed.');
            }

        } catch (err) {
            console.error('-> Error clicking next:', err.message);
        }
    }

    console.log('\nDone! Completed requested number of cycles.');
    await browser.close();
})();
