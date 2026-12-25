import { test, expect } from '@playwright/test';

test('test context with options', async ({ browser }) => {

    const context = await browser.newContext({
        viewport: { width: 1280, height: 720 },
        locale: 'en-US',
        geolocation: { latitude: 37.7749, longitude: -122.4194 },
        permissions: ['geolocation'],
    });

    const page = await context.newPage();
    await page.goto('https://app.thetestingacademy.com/playwright/multiple_element_filter');
    await context.close();
});


test('test mobile Context', async ({ browser }) => {

    const mobileContext = await browser.newContext(
        {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
            deviceScaleFactor: 3,
            userAgent : "Mozilla/5.0 (iPhone)"
        }
    )
    const page = await mobileContext.newPage();
    await page.goto("https://app.vwo.com/#login");
    await mobileContext.close();

});