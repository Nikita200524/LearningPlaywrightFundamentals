import { expect } from '@playwright/test';
import { chromium, Browser, BrowserContext, Page } from 'playwright';

async function runTest() {
    // Launch a new browser instance
    const browser: Browser = await chromium.launch({ headless: false });
    // Create a new browser context
    const context: BrowserContext = await browser.newContext();
    // Create a new page in the context
    const page: Page = await context.newPage();


    await page.goto('https://playwright.dev/');

    // Expect a title "to contain" a substring.
    await expect(page).toHaveTitle(/Playwright/);

    // Click the get started link.
    await page.getByRole('link', { name: 'Get started' }).click();

    //cleanup reverse order of creation

    //close the page
    await page.close();
    //close the context
    await context.close();
    //close the browser
    await browser.close();

}

runTest().catch((error) => {
    console.error('Error occurred during the test execution:', error);
    //
});

//To run this code use below cmd as  pw will not able to run this file directly as it is not a test file and does not have the test runner context. You can use tsx to run this TypeScript file directly.
 //npx tsx D:\Project\LearningPlaywrightFundamentals\tests\BCP.spec.ts