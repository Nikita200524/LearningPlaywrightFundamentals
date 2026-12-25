import {test, expect} from '@playwright/test';

test('Set referer for entire context ', async ({browser}) => {
    let context = await browser.newContext({
        extraHTTPHeaders: {
        "Referer": "https://app.thetestingacademy.com/"
        }
    });

    let page = await context.newPage();
    await page.goto("https://app.thetestingacademy.com/playwright/multiple_element_filter");
    console.log("Partener referal included with same site navigation");

    await page.goto("https://app.vwo.com/#login");
    console.log("Partener referal included with cross site navigation");
}); 