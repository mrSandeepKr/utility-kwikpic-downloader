# Kwikpic Downloader

A Puppeteer script to automate downloading images from a Kwikpic gallery. 

## Requirements
- [Node.js](https://nodejs.org/) installed on your machine.

## Installation

1. Open your terminal and navigate to the project directory:
   ```bash
   cd kwikpic-downloader
   ```
2. Install the required dependencies:
   ```bash
   npm install
   ```

## Usage

1. Start the script:
   ```bash
   node index.js
   ```
2. A Chrome browser window will open automatically. **Log in** to your Kwikpic account if required.
3. In the browser, navigate to the specific image where you want the downloads to start.
4. Return to your terminal and press **ENTER** to begin the automated downloading.

## Notes
- Downloaded images will be saved in the `downloads/` folder.
- A `centralTxtFile.txt` file is generated to keep track of downloaded images. If the script is stopped and restarted, it will automatically skip images that have already been downloaded.
- Your login sessions are saved locally in the `chrome-data/` folder, so you won't need to log in every time.
