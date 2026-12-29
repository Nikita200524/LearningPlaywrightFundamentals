import {chromium} from 'playwright';
import dotenv from 'dotenv';

dotenv.config();

const VWO_USERNAME = process.env.VWO_USERNAME;
const VWO_PASSWORD = process.env.VWO_PASSWORD;

async function saveSession() {
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

    await page.goto("https://app.wingify.com/#/login");
    await page.pause();
    await page.getByRole('button', { name: 'Log-in' }).click();
    await page.getByText('Wingify Login').click();            ')

    await page.fill('#login-username', VWO_USERNAME);
    await page.fill('#login-password', VWO_PASSWORD);
    await page.click('#js-login-button');

    await page.waitForURL('/#\(dashboard|home)/, { timeout: 10000 });');

    await context.storageState({ path: './user-session.json' });
    console.log('Session saved successfully to ./user-session.json!');

    await browser.close();

};

saveSession();