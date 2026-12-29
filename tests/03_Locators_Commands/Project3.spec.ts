import {test, expect} from '@playwright/test';

test('Verify the error message at wingify free trial ', async ({page}) => {
    await page.goto('https://www.wingify.com/free-trial');

    let businessEmail = page.locator("//input[@id='free-trial-step1-email']");
    await businessEmail.fill('abc');

    await page.locator("#free-trial-step1-gdpr-consent-checkboxcu-marketing-consent-checkbox").click();
    await page.locator("#free-trial-step1-gdpr-consent-checkboxcu-gdpr-consent-checkbox").click();

    await page.locator("//button[@data-qa='page-su-submit']").first().click();

    await page.waitForTimeout(4000); // Wait for 2 seconds to allow the error message to appear


    let errorMessage = page.locator("//div[contains(@class,'invalid-reason')]").first();
   // await expect(errorMessage).toHaveText('The email address you entered is incorrect.');

   let errorMessageText = await errorMessage.textContent();
   console.log("Error Message is : " + errorMessageText);

   await expect(errorMessageText).toBe('The email address you entered is incorrect.');

});
