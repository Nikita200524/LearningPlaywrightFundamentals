import {test, expect} from '@playwright/test';

test.use(
    { 
        storageState: './user-session.json' 
    });

    test('Go directly to the dashboard page1 - no login required', async ({ page }) => {
        await page.goto('https://www.wingify.com/#/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);
        console.log('Successfully navigated to the dashboard page without login!');
        await page.waitForTimeout (5000); // Wait for 5 seconds to observe the dashboard page
    });

     test('Go directly to the dashboard page2 - no login required', async ({ page }) => {
        await page.goto('https://www.wingify.com/#/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);
        console.log('Successfully navigated to the dashboard page without login!');

        await page.waitForTimeout (5000); // Wait for 5 seconds to observe the dashboard page
    });


     test('Go directly to the dashboard page3 - no login required', async ({ page }) => {
        await page.goto('https://www.wingify.com/#/dashboard');
        await expect(page).toHaveURL(/.*dashboard/);
        console.log('Successfully navigated to the dashboard page without login!');

        await page.waitForTimeout (5000); // Wait for 5 seconds to observe the dashboard page
    });
