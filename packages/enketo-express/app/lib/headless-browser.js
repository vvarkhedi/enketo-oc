const puppeteer = require('puppeteer');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// enketo-chromium-reap: the relaunch-on-disconnect handler now kills the previous
// browser's OS process and removes its temp profile BEFORE spawning a replacement.
// Without this, a lost DevTools connection (puppeteer emits 'disconnected' while the
// Chrome process is still alive) orphaned a live Chrome on every relaunch — an
// unbounded process/RAM/disk leak. Launch is also wrapped so a connect timeout
// retries instead of becoming an unhandled rejection that wedges the worker.
const args = ['--no-sandbox'];

/**
 * This class approach makes it easy to open multiple browser instances with
 * different arguments in case that is ever required.
 */
class BrowserHandler {
    constructor() {
        this.browser = false;
        this.userDataDir = null;
        let launching = false;

        // Best-effort teardown of a browser's OS process tree + its temp profile dir.
        const reap = (browser, userDataDir) => {
            try {
                const proc = browser && browser.process && browser.process();
                if (proc && proc.pid && !proc.killed) {
                    proc.kill('SIGKILL');
                }
            } catch (e) {
                // process already gone — nothing to do
            }
            if (userDataDir) {
                fs.rm(userDataDir, { recursive: true, force: true }, () => {});
            }
        };

        const onDisconnected = () => {
            launchBrowser();
        };

        const launchBrowser = async () => {
            // single-flight: ignore overlapping 'disconnected' events
            if (launching) {
                return;
            }
            launching = true;

            // Reap the previous browser BEFORE launching a replacement, so a
            // live-but-disconnected Chrome can never be left orphaned.
            const previous = this.browser;
            const previousDir = this.userDataDir;
            this.browser = false;
            if (previous) {
                try {
                    previous.removeListener('disconnected', onDisconnected);
                } catch (e) {
                    // ignore
                }
                reap(previous, previousDir);
            }

            const userDataDir = path.join(
                os.tmpdir(),
                `enketo-chromium-${process.pid}-${crypto.randomBytes(4).toString('hex')}`
            );
            this.userDataDir = userDataDir;

            try {
                const browser = await puppeteer.launch({
                    headless: 'new',
                    devtools: false,
                    args,
                    userDataDir,
                });
                browser.on('disconnected', onDisconnected);
                this.browser = browser;
            } catch (err) {
                // Launch failed (e.g. the 30s connect timeout). Clean up the
                // orphaned profile dir and retry after a short backoff, instead of
                // leaving an unhandled rejection that wedges this worker forever.
                // eslint-disable-next-line no-console
                console.error(
                    `[headless-browser] launch failed, retrying in 2s: ${
                        err && err.message
                    }`
                );
                fs.rm(userDataDir, { recursive: true, force: true }, () => {});
                launching = false;
                setTimeout(launchBrowser, 2000);
                return;
            }

            launching = false;
        };

        launchBrowser();
    }
}

const getBrowser = (handler) =>
    new Promise((resolve) => {
        const browserCheck = setInterval(() => {
            if (handler.browser !== false) {
                clearInterval(browserCheck);
                resolve(handler.browser);
            }
        }, 100);
    });

module.exports = { BrowserHandler, getBrowser };
