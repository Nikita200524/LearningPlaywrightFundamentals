import {test, expect}  from '@playwright/test';

test('Verify the getByRole for wingify free trial ', async ({page}) => {
    await page.goto('https://www.wingify.com/free-trial');
    let emailInput = page.getByRole('textbox', { name: 'email' }); //confusing locator 
    await emailInput.fill('abc');

    await page.close();

});

test('Verify the getByRole for curaHealth site ', async ({page}) => {
    await page.goto('http://katalon-demo-cura.herokuapp.com/');

    let makeAppointmentButton = page.getByRole('link', { name: 'Make Appointment' }); //confusing locator 
    await makeAppointmentButton.click();

});


