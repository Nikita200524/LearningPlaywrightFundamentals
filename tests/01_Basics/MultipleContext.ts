import {chromium} from 'playwright';

async function multiUserTest() {
let browser = await chromium.launch({ headless: false });

// Create two separate browser contexts for two users
//Admin Context
let adminContext = await browser.newContext();
let adminPage = await adminContext.newPage();
await adminPage.goto('https://example.com/admin');
await adminPage.fill('#username', 'adminUser');
await adminPage.fill('#password', 'adminPass');
await adminPage.click('#loginButton');
await adminPage.close();
await adminContext.close();
await browser.close();

//User Context
let userContext = await browser.newContext();
let userPage = await userContext.newPage();
await userPage.goto('https://example.com/user');
await userPage.fill('#username', 'regularUser');
await userPage.fill('#password', 'userPass');
await userPage.click('#loginButton');
await userPage.close();
await userContext.close();
await browser.close();
}

multiUserTest();
