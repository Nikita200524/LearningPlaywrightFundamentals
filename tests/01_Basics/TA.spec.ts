import {test, expect} from '@playwright/test';

test('Navigating to TTA website using page fixture', async ({page}) => {

    await page.goto('https://app.thetestingacademy.com/playwright/multiple_element_filter');
});

test('Navigating to TTA website using browser fixture and multiple context', async({browser}) => {
    const admincontext = await browser.newContext();
    const usercontext = await browser.newContext();
    const guestcontext = await browser.newContext();


    const adminPage = await admincontext.newPage();
    await adminPage.goto("https://app.thetestingacademy.com/playwright/multiple_element_filter");

    const userPage = await usercontext.newPage();
    await userPage.goto("https://sdet.live");    

    const guestPage = await guestcontext.newPage();
    await guestPage.goto("https://scrolltest.com");

    //close pages
    await adminPage.close();
    await userPage.close();
    await guestPage.close();

    //close contexts
    await admincontext.close();
    await usercontext.close();
    await guestcontext.close();

    //close browser
    await browser.close();  
});