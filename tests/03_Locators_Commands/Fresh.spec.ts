import {test,expect} from '@playwright/test';

test('Verify that vwo.com page is loaded', async ({page}) => {

    await page.goto("https://app.vwo.com/#login", {waitUntil: 'domcontentloaded',
        referer: 'https://app.thetestingacademy.com/',
        timeout: 60000
    });


    //locators does not return promise so need to use await only for actions like fill, click, etc
    let userNamefield = page.locator('#login-username');
    let passwordfield = page.locator('#login-password');
    let loginButton = page.locator('#js-login-btn');

    //actions on locators are async so need to use await for actions like fill, click, etc
    await userNamefield.fill('abc@gmail.com');
    await passwordfield.fill('xyz123');
    await loginButton.click();

    await page.waitForTimeout(4000); // Wait for 2 seconds to allow the error message to appear

    let errorMessage = page.locator('#js-notification-box-msg');
    expect(await errorMessage.textContent()).toContain("Your email, password, IP address or location did not match");
    await page.pause(); //21209 ms
    //await page.screenshot({path: 'screenshot.png', fullPage: true});
})