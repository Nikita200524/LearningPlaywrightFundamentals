import {test,expect} from '@playwright/test';

test('login verification for cura health', async({page}) =>
{
    await page.goto("https://katalon-demo-cura.herokuapp.com/profile.php#login", {waitUntil: 'domcontentloaded'});

    let demoUserNNamefield = page.locator('#txt-username');
    let demoPasswordField = page.locator('#txt-password');

    let loginButton = page.locator('#btn-login');

    await demoUserNNamefield.fill('John Doe');
    await demoPasswordField.fill('ThisIsNotAPassword');
    await loginButton.click();

    await page.waitForTimeout(4000); // Wait for 2 seconds to allow the error message to appear

    let urlOfPage = page.url();
    expect(urlOfPage).toContain("https://katalon-demo-cura.herokuapp.com/#appointment");    

    let appointmentHeader = page.locator('h2');
    expect(await appointmentHeader.textContent()).toContain("Make Appointment");
});