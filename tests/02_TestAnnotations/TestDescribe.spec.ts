import { test, expect } from '@playwright/test';

test.describe('Login Functionality', () => {

    test('Invalid Credentials', async ({ page }) => {
        await page.goto('https://app.thetestingacademy.com/playwright/multiple_element_filter');
        await page.getByRole('textbox', { name: 'Email Address' }).click();
        await page.getByRole('textbox', { name: 'Email Address' }).fill('abc');
        await page.getByRole('textbox', { name: 'Password' }).click();
        await page.getByRole('textbox', { name: 'Password' }).fill('xyz');
        await page.getByTestId('login-button').click();
    });

    test('Valid Credentials', async ({ page }) => {
        await page.goto('https://app.thetestingacademy.com/playwright/multiple_element_filter');
        await page.getByRole('textbox', { name: 'Email Address' }).click();
        await page.getByRole('textbox', { name: 'Email Address' }).fill('def');
        await page.getByRole('textbox', { name: 'Password' }).click();
        await page.getByRole('textbox', { name: 'Password' }).fill('uvw');
        await page.getByTestId('login-button').click();
    });

});

//to run this test use the command : npx playwright test tests/02_TestAnnotations/TestDescribe.spec.ts